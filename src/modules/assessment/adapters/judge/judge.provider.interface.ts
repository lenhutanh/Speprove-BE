import type { JudgeTokenUsage } from '../../analysis/attempt-analysis.model'
import type { JudgeProviderName } from '../../assessment.constants'

export type JudgeAudioPayload = {
  buffer: Buffer
  mimeType: string
}

export type JudgeRequest = {
  prompt: string
  audio?: JudgeAudioPayload
}

export type JudgeRawResult = {
  rawText: string
  provider: JudgeProviderName
  model: string
  tokenUsage?: JudgeTokenUsage
}

export interface IJudgeProvider {
  readonly providerName: JudgeProviderName
  readonly model: string
  readonly supportsAudio: boolean
  evaluate(request: JudgeRequest): Promise<JudgeRawResult>
}
