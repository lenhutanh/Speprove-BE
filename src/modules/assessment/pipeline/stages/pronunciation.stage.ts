import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import type { IPronunciationAssessmentProvider } from '../../adapters/speech-assessment/pronunciation-assessment.provider.interface'
import { extractPauses } from '../../features/fluency-metrics.util'
import { ASSESSMENT_TOKENS, PRONUNCIATION_INFO, STAGE } from '../../assessment.constants'
import { SpeechMapper } from '../../speech.mapper'
import { normalizeForAssessment } from '../../assessment-text.util'
import type { IAudioUrlProvider } from '../../ports/audio-url.provider.interface'
import { IStage, PipelineState } from '../pipeline-state'

@singleton()
export class PronunciationStage implements IStage {
  readonly name = STAGE.PRONUNCIATION

  constructor(
    @inject(ASSESSMENT_TOKENS.IPronunciationAssessmentProvider)
    private readonly assessmentProvider: IPronunciationAssessmentProvider,
    private readonly speechMapper: SpeechMapper,
    @inject(TOKENS.IAudioUrlProvider) private readonly audioUrlProvider: IAudioUrlProvider
  ) {}

  public async run(state: PipelineState): Promise<void> {
    const asr = state.asr
    if (!asr) throw new Error('The ASR output is missing for the PRONUNCIATION stage')

    const audioUrl = await this.audioUrlProvider.getUrl(state.input.audioFileId)
    const result = await this.assessmentProvider.assess(audioUrl, normalizeForAssessment(asr.rawText), {
      fileId: state.input.audioFileId
    })
    const display = this.speechMapper.buildDisplayTranscript(result.words, asr.rawText ?? result.transcript)
    const cleanText = display.transcript || asr.rawText.trim() || result.transcript
    const scoringText = this.speechMapper.buildScoringTranscript(display.words) || cleanText

    state.asr = { ...asr, cleanText, scoringText }
    state.words = this.speechMapper.toEvidenceWords(display.words)
    state.pauses = extractPauses(state.words)
    state.pronunciation = [this.speechMapper.toEvidencePronunciation(result)]
    state.audioDurationSec = result.audioDuration
    state.versions.pronunciation = result.version ?? {
      provider: PRONUNCIATION_INFO.name,
      model: PRONUNCIATION_INFO.model,
      config: PRONUNCIATION_INFO.config
    }
  }
}
