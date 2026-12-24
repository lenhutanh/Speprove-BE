import { inject, singleton } from 'tsyringe'
import type { JudgeTokenUsage } from '../../analysis/attempt-analysis.model'
import type { AssessmentWord, Evaluation, SpeechAnalysis } from '../../analysis/evaluation.types'
import {
  ASSESSMENT_TOKENS,
  EVALUATOR_INFO,
  GEMINI_JUDGE_LIMITS,
  type JudgeProviderName
} from '../../assessment.constants'
import type { SpeechFeaturesRecord } from '../../features/speech-features.type'
import type { IJudgeProvider, JudgeAudioPayload } from '../judge/judge.provider.interface'
import { EvaluatorPromptBuilder } from './evaluator-prompt.builder'
import { EvaluatorResponseParser } from './evaluator-response.parser'
import type { SpontaneousPronunciationEvidence } from './spontaneous-pronunciation.util'

export type EvaluateMode = 'audio-native' | 'text-only'

export type EvaluateInput = {
  transcript: string
  question: string
  part: number
  speechAnalysis: SpeechAnalysis
  assessmentWords?: AssessmentWord[]
  features?: SpeechFeaturesRecord | null
  pauseAnnotatedTranscript?: string
  spontaneousPronunciation?: SpontaneousPronunciationEvidence
  mode?: EvaluateMode
  audio?: JudgeAudioPayload
}

export type EvaluatorOutput = {
  evaluation: Evaluation
  warnings: string[]
  isValid: boolean
  provider?: JudgeProviderName
  model?: string
  promptVersion?: string
  tokenUsage?: JudgeTokenUsage
}

@singleton()
export class LLMEvaluator {
  constructor(
    @inject(ASSESSMENT_TOKENS.IJudgeProvider) private readonly judgeProvider: IJudgeProvider,
    private readonly promptBuilder: EvaluatorPromptBuilder,
    private readonly responseParser: EvaluatorResponseParser
  ) {}

  public get supportsAudio(): boolean {
    return this.judgeProvider.supportsAudio
  }

  public async evaluate(input: EvaluateInput): Promise<EvaluatorOutput> {
    const mode: EvaluateMode =
      input.mode ?? (this.judgeProvider.supportsAudio && input.audio ? 'audio-native' : 'text-only')
    const enrichedInput: EvaluateInput = { ...input, mode }
    const prompt = this.promptBuilder.build(enrichedInput)
    const rawResult = await this.judgeProvider.evaluate({
      prompt,
      ...(mode === 'audio-native' && input.audio ? { audio: input.audio } : {})
    })
    const parsed = this.responseParser.parse(rawResult.rawText, enrichedInput)
    if (rawResult.tokenUsage) {
      parsed.evaluation.tokenUsage = rawResult.tokenUsage
    }
    return {
      ...parsed,
      provider: rawResult.provider,
      model: rawResult.model,
      promptVersion: mode === 'audio-native' ? GEMINI_JUDGE_LIMITS.PROMPT_VERSION : EVALUATOR_INFO.promptVersion,
      tokenUsage: rawResult.tokenUsage
    }
  }
}
