import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { ISTTProvider } from '../../adapters/stt/stt.provider.interface'
import { IAudioUrlProvider } from '../../ports/audio-url.provider.interface'
import { STAGE } from '../../assessment.constants'
import { IStage, PipelineState } from '../pipeline-state'

@singleton()
export class AsrStage implements IStage {
  readonly name = STAGE.ASR

  constructor(
    @inject(TOKENS.ISTTProvider) private readonly sttProvider: ISTTProvider,
    @inject(TOKENS.IAudioUrlProvider) private readonly audioUrlProvider: IAudioUrlProvider
  ) {}

  public async run(state: PipelineState): Promise<void> {
    const audioUrl = await this.audioUrlProvider.getUrl(state.input.audioFileId)
    const result = await this.sttProvider.transcribe(audioUrl, state.input.questionContent)
    const clean = result.transcript.trim()
    const provider = result.provider ?? { name: 'unknown', model: 'unknown' }

    state.asr = {
      rawText: result.transcript,
      cleanText: clean,
      scoringText: clean,
      provider: provider.name,
      model: provider.model,
      confidence: result.confidence,
      durationSec: result.duration
    }
    state.versions.asr = { provider: provider.name, model: provider.model }
  }
}
