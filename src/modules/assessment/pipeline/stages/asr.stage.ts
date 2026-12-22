import { StatusCodes } from 'http-status-codes'
import { inject, singleton } from 'tsyringe'
import { ISTTProvider } from '../../adapters/stt/stt.provider.interface'
import { STAGE } from '../../assessment.constants'
import { SPEECH_FEATURE_LIMITS } from '../../features/speech-features.constants'
import { IAudioUrlProvider } from '../../ports/audio-url.provider.interface'
import { IStage, PipelineState } from '../pipeline-state'
import { ASSESSMENT_TOKENS } from '~/modules/assessment/assessment.constants'

@singleton()
export class AsrStage implements IStage {
  readonly name = STAGE.ASR

  constructor(
    @inject(ASSESSMENT_TOKENS.ISTTProvider) private readonly sttProvider: ISTTProvider,
    @inject(ASSESSMENT_TOKENS.IAudioUrlProvider) private readonly audioUrlProvider: IAudioUrlProvider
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
      avgLogprob: result.avgLogprob,
      maxCompressionRatio: result.maxCompressionRatio,
      durationSec: result.duration
    }
    state.versions.asr = { provider: provider.name, model: provider.model }

    if (
      typeof result.maxCompressionRatio === 'number' &&
      result.maxCompressionRatio > SPEECH_FEATURE_LIMITS.MAX_ASR_COMPRESSION_RATIO
    ) {
      throw Object.assign(new Error('ASR output rejected due to high compression ratio'), {
        status: StatusCodes.UNPROCESSABLE_ENTITY
      })
    }
  }
}
