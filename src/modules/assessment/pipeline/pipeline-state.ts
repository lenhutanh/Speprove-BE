import type { AsrOutput, Judgement, ProviderVersion, StageRecord } from '../analysis/attempt-analysis.model'
import type { EvidencePause, EvidencePronunciation, EvidenceWord } from '../analysis/attempt-evidence.model'
import type { AssessmentSubmitInput } from '../assessment.dto'
import type { Stage } from '../assessment.constants'

export type PipelineState = {
  input: AssessmentSubmitInput
  stages: StageRecord[]
  asr: AsrOutput | null
  words: EvidenceWord[]
  pronunciation: EvidencePronunciation[]
  pauses: EvidencePause[]
  audioDurationSec?: number
  judgements: Judgement[]
  versions: {
    pipeline?: string
    asr?: ProviderVersion | null
    pronunciation?: ProviderVersion | null
    judge?: ProviderVersion | null
  }
}

export interface IStage {
  readonly name: Stage
  run(state: PipelineState): Promise<void>
}
