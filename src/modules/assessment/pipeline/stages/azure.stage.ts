import { singleton } from 'tsyringe'
import { AzurePronunciationAssessmentProvider } from '../../adapters/speech-assessment/azure-pronunciation-assessment.provider'
import { extractPauses } from '../../features/fluency-metrics.util'
import { PRONUNCIATION_INFO, STAGE } from '../../assessment.constants'
import { SpeechMapper } from '../../speech.mapper'
import { normalizeForAssessment } from '../../assessment-text.util'
import { IAudioUrlProvider } from '../../ports/audio-url.provider.interface'
import { inject } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { IStage, PipelineState } from '../pipeline-state'

@singleton()
export class AzureStage implements IStage {
  readonly name = STAGE.AZURE

  constructor(
    private readonly assessmentProvider: AzurePronunciationAssessmentProvider,
    private readonly speechMapper: SpeechMapper,
    @inject(TOKENS.IAudioUrlProvider) private readonly audioUrlProvider: IAudioUrlProvider
  ) {}

  public async run(state: PipelineState): Promise<void> {
    const asr = state.asr
    if (!asr) throw new Error('The ASR output is missing for the AZURE stage')

    const audioUrl = await this.audioUrlProvider.getUrl(state.input.audioFileId)
    const result = await this.assessmentProvider.assess(audioUrl, normalizeForAssessment(asr.rawText))
    const display = this.speechMapper.buildDisplayTranscript(result.words, asr.rawText ?? result.transcript)
    const cleanText = display.transcript || asr.rawText.trim() || result.transcript
    const scoringText = this.speechMapper.buildScoringTranscript(display.words) || cleanText

    state.asr = { ...asr, cleanText, scoringText }
    state.words = this.speechMapper.toEvidenceWords(display.words)
    state.pauses = extractPauses(state.words)
    state.pronunciation = [this.speechMapper.toEvidencePronunciation(result)]
    state.audioDurationSec = result.audioDuration
    state.versions.pronunciation = {
      provider: PRONUNCIATION_INFO.name,
      model: PRONUNCIATION_INFO.model,
      config: PRONUNCIATION_INFO.config
    }
  }
}
