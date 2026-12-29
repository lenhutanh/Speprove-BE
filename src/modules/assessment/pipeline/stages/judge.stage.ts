import { inject, singleton } from 'tsyringe'
import { logger } from '~/core/logging/logger'
import { LLMEvaluator } from '../../adapters/evaluator/llm-evaluator.service'
import { formatTranscriptWithPauses } from '../../adapters/evaluator/pause-transcript.util'
import { reconcilePronunciationEvidence } from '../../adapters/evaluator/scoring-guardrail.util'
import { selectSpontaneousPronunciationEvidence } from '../../adapters/evaluator/spontaneous-pronunciation.util'
import { downloadBoundedAudio } from '../../adapters/judge/audio-download.util'
import type { Judgement, JudgementCriterion } from '../../analysis/attempt-analysis.model'
import type { Evaluation, SpeechAnalysis } from '../../analysis/evaluation.types'
import { ASSESSMENT_TOKENS, EVALUATOR_INFO, STAGE, type JudgeProviderName } from '../../assessment.constants'
import { computeFluencyMetrics } from '../../features/fluency-metrics.util'
import type { IAudioUrlProvider } from '../../ports/audio-url.provider.interface'
import { EvaluatorValidationError } from '../classify-failure.util'
import { IStage, PipelineState } from '../pipeline-state'

const toCriterion = (
  criterion: Evaluation['fluency'] | Evaluation['pronunciation'] | Evaluation['lexical']
): JudgementCriterion | null => {
  if (!criterion) return null
  const issues = 'issues' in criterion ? criterion.issues : undefined
  return {
    band: criterion.band,
    confidence: criterion.confidence,
    strengths: criterion.strengths ?? [],
    limitations: criterion.limitations ?? [],
    ...(issues ? { issues } : {})
  }
}

export const toJudgement = (evaluation: Evaluation, warnings: string[], provider?: JudgeProviderName): Judgement => ({
  source: 'LLM',
  ...(provider ? { provider } : {}),
  overall: evaluation.overall ?? null,
  confidence: evaluation.confidence,
  alignmentConfidence: evaluation.alignmentConfidence,
  ...(evaluation.estimated ? { estimated: true } : {}),
  warnings,
  ...(evaluation.deliveryScores ? { deliveryScores: evaluation.deliveryScores } : {}),
  ...(evaluation.pronunciationVerifications
    ? { pronunciationVerifications: evaluation.pronunciationVerifications }
    : {}),
  ...(evaluation.tokenUsage ? { tokenUsage: evaluation.tokenUsage } : {}),
  fluency: toCriterion(evaluation.fluency),
  pronunciation: toCriterion(evaluation.pronunciation),
  lexical: toCriterion(evaluation.lexical),
  grammar: toCriterion(evaluation.grammar)
})

@singleton()
export class JudgeStage implements IStage {
  readonly name = STAGE.JUDGE

  constructor(
    private readonly llmEvaluator: LLMEvaluator,
    @inject(ASSESSMENT_TOKENS.IAudioUrlProvider) private readonly audioUrlProvider: IAudioUrlProvider
  ) {}

  public async run(state: PipelineState): Promise<void> {
    const asr = state.asr
    if (!asr) throw new Error('The ASR output is missing for the JUDGE stage')

    const rawPronunciation = state.pronunciation[0]
    const scores = rawPronunciation?.scores ?? {}
    const speechAnalysis: SpeechAnalysis = {
      fluencyMetrics: computeFluencyMetrics(state.words, state.pauses),
      pronunciationCandidates: {
        scores: {
          pronScore: rawPronunciation?.rawScores?.pron ?? scores.pron,
          accuracyScore: rawPronunciation?.rawScores?.accuracy ?? scores.accuracy,
          completenessScore: scores.completeness,
          fluencyScore: scores.fluency,
          prosodyScore: scores.prosody
        }
      }
    }

    const spontaneousPronunciation = selectSpontaneousPronunciationEvidence(
      state.words,
      rawPronunciation,
      state.input.part
    )
    const pauseAnnotatedTranscript = formatTranscriptWithPauses(state.words, state.pauses)

    let audio = undefined
    if (this.llmEvaluator.supportsAudio) {
      const audioUrl = await this.audioUrlProvider.getUrl(state.input.audioFileId)
      audio = await downloadBoundedAudio(audioUrl)
    }

    const result = await this.llmEvaluator.evaluate({
      question: state.input.questionContent,
      speechAnalysis,
      assessmentWords: state.words.map((word) => ({
        wordIndex: word.index,
        word: word.text,
        punctuationAfter: word.punctuationAfter,
        offset: word.startTime,
        duration: word.endTime - word.startTime
      })),
      transcript: asr.scoringText,
      part: state.input.part,
      features: state.features,
      pauseAnnotatedTranscript,
      spontaneousPronunciation,
      audio
    })
    audio = undefined

    const { evaluation, warnings, isValid, provider, model, promptVersion, tokenUsage } = result

    state.judgements = [toJudgement(evaluation, warnings, provider)]
    if (this.llmEvaluator.supportsAudio && rawPronunciation) {
      state.pronunciation = [
        reconcilePronunciationEvidence(rawPronunciation, evaluation, spontaneousPronunciation.contentWordsAccuracy),
        ...state.pronunciation.slice(1)
      ]
    }
    state.versions.judge = {
      provider: provider ?? EVALUATOR_INFO.name,
      model: model ?? EVALUATOR_INFO.model,
      promptVersion: promptVersion ?? EVALUATOR_INFO.promptVersion
    }

    if (tokenUsage) {
      logger.info(`[scoring] judge usage attempt=${state.input.attemptId}`, {
        provider: state.versions.judge.provider,
        model: state.versions.judge.model,
        audioCount: tokenUsage.audioTokens,
        textCount: tokenUsage.textTokens,
        cachedCount: tokenUsage.cachedTokens,
        outputCount: tokenUsage.outputTokens,
        thoughtCount: tokenUsage.thoughtsTokens
      })
    }

    if (!isValid) throw new EvaluatorValidationError()
  }
}
