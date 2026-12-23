import { inject, singleton } from 'tsyringe'
import { STAGE } from '../../assessment.constants'
import { FEATURE_VERSION } from '../../features/speech-features.constants'
import { SpeechFeaturesService } from '../../features/speech-features.service'
import { IAudioUrlProvider } from '../../ports/audio-url.provider.interface'
import { IStage, PipelineState } from '../pipeline-state'
import { ASSESSMENT_TOKENS } from '~/modules/assessment/assessment.constants'

@singleton()
export class FeaturesStage implements IStage {
  readonly name = STAGE.FEATURES

  constructor(
    private readonly speechFeaturesService: SpeechFeaturesService,
    @inject(ASSESSMENT_TOKENS.IAudioUrlProvider) private readonly audioUrlProvider: IAudioUrlProvider
  ) {}

  public async run(state: PipelineState): Promise<void> {
    const asr = state.asr
    if (!asr) throw new Error('The ASR output is missing for the FEATURES stage')

    const audioUrl = await this.audioUrlProvider.getUrl(state.input.audioFileId)
    state.features = await this.speechFeaturesService.extract({
      attemptId: state.input.attemptId,
      audioUrl,
      fileId: state.input.audioFileId,
      asr,
      words: state.words,
      pauses: state.pauses
    })
    state.versions.features = {
      provider: 'speprove-analyzer',
      config: FEATURE_VERSION
    }
  }
}
