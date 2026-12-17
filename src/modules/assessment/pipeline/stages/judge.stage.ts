import { singleton } from 'tsyringe'
import { LLMEvaluator } from '../../adapters/evaluator/llm-evaluator.service'
import type { Evaluation, SpeechAnalysis } from '../../analysis/evaluation.types'
import type { Judgement, JudgementCriterion } from '../../analysis/attempt-analysis.model'
import { computeFluencyMetrics } from '../../analysis/fluency-metrics.util'
import { EVALUATOR_INFO, STAGE } from '../../assessment.constants'
import { EvaluatorValidationError } from '../classify-failure.util'
import { IStage, PipelineState } from '../pipeline-state'

const toCriterion = (criterion: Evaluation['fluency'] | Evaluation['lexical']): JudgementCriterion | null => {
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

export const toJudgement = (evaluation: Evaluation, warnings: string[]): Judgement => ({
  source: 'LLM',
  overall: evaluation.overall ?? null,
  confidence: evaluation.confidence,
  alignmentConfidence: evaluation.alignmentConfidence,
  warnings,
  fluency: toCriterion(evaluation.fluency),
  pronunciation: toCriterion(evaluation.pronunciation),
  lexical: toCriterion(evaluation.lexical),
  grammar: toCriterion(evaluation.grammar)
})

@singleton()
export class JudgeStage implements IStage {
  readonly name = STAGE.JUDGE

  constructor(private readonly llmEvaluator: LLMEvaluator) {}

  public async run(state: PipelineState): Promise<void> {
    const asr = state.asr
    if (!asr) throw new Error('The ASR output is missing for the JUDGE stage')

    const scores = state.pronunciation[0]?.scores ?? {}
    const speechAnalysis: SpeechAnalysis = {
      fluencyMetrics: computeFluencyMetrics(state.words, state.pauses, state.audioDurationSec),
      pronunciationCandidates: {
        scores: {
          pronScore: scores.pron,
          accuracyScore: scores.accuracy,
          completenessScore: scores.completeness,
          fluencyScore: scores.fluency,
          prosodyScore: scores.prosody
        }
      }
    }

    const { evaluation, warnings, isValid } = await this.llmEvaluator.evaluate({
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
      part: state.input.part
    })

    state.judgements = [toJudgement(evaluation, warnings)]
    state.versions.judge = {
      provider: EVALUATOR_INFO.name,
      model: EVALUATOR_INFO.model,
      promptVersion: EVALUATOR_INFO.promptVersion
    }

    if (!isValid) throw new EvaluatorValidationError()
  }
}
