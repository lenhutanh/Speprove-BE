import { inject, singleton } from 'tsyringe'
import { getRequestId } from '~/core/context/request-context'
import { logger } from '~/core/logging/logger'
import type { AsrOutput } from '../analysis/attempt-analysis.model'
import type { EvidencePause, EvidenceWord } from '../analysis/attempt-evidence.model'
import { ASSESSMENT_TOKENS } from '../assessment.constants'
import {
  AudioUnreadableError,
  type AudioFeaturesMeasure,
  type IAudioAnalysisProvider
} from '../ports/audio-analysis.provider.interface'
import { computeTemporalFluency } from './fluency-metrics.util'
import { FEATURE_VERSION, SPEECH_FEATURE_LIMITS, SPEECH_QUALITY_FLAG } from './speech-features.constants'
import type { SpeechFeaturesRecord, SpeechQualityFlag } from './speech-features.type'

export interface ExtractSpeechFeaturesInput {
  attemptId: string
  audioUrl: string
  fileId: string
  asr: AsrOutput
  words: EvidenceWord[]
  pauses: EvidencePause[]
  requestId?: string
}

const deriveQualityFlags = (measured: AudioFeaturesMeasure, asr: AsrOutput): SpeechQualityFlag[] => {
  const flags: SpeechQualityFlag[] = []
  if (measured.snrDb !== null && measured.snrDb < SPEECH_FEATURE_LIMITS.MIN_SNR_DB) {
    flags.push(SPEECH_QUALITY_FLAG.LOW_SNR)
  }
  if (measured.clippingRatio > SPEECH_FEATURE_LIMITS.MAX_CLIPPING_RATIO) {
    flags.push(SPEECH_QUALITY_FLAG.CLIPPED)
  }
  if (measured.speechSeconds < SPEECH_FEATURE_LIMITS.MIN_SPEECH_SECONDS_FLAG) {
    flags.push(SPEECH_QUALITY_FLAG.SHORT_SPEECH)
  }
  if (typeof asr.avgLogprob === 'number' && asr.avgLogprob < SPEECH_FEATURE_LIMITS.MIN_ASR_AVG_LOGPROB) {
    flags.push(SPEECH_QUALITY_FLAG.LOW_ASR_CONFIDENCE)
  }
  return flags
}

@singleton()
export class SpeechFeaturesService {
  constructor(
    @inject(ASSESSMENT_TOKENS.IAudioAnalysisProvider) private readonly audioAnalysisProvider: IAudioAnalysisProvider
  ) {}

  public async extract(input: ExtractSpeechFeaturesInput): Promise<SpeechFeaturesRecord> {
    const measured = await this.audioAnalysisProvider.extractAudioFeatures({
      audioUrl: input.audioUrl,
      fileId: input.fileId,
      requestId: input.requestId ?? getRequestId()
    })

    if (measured.speechSeconds <= 0) {
      throw new AudioUnreadableError('No speech detected during acoustic feature extraction')
    }

    const fluency = computeTemporalFluency(input.words, input.pauses)
    const qualityFlags = deriveQualityFlags(measured, input.asr)

    const record: SpeechFeaturesRecord = {
      featureVersion: FEATURE_VERSION,
      audio: {
        speechSeconds: measured.speechSeconds,
        totalSeconds: measured.totalSeconds,
        speechRatio: measured.speechRatio,
        snrDb: measured.snrDb,
        clippingRatio: measured.clippingRatio
      },
      prosody: {
        voicedRatio: measured.voicedRatio,
        f0MeanHz: measured.f0MeanHz,
        f0SdSemitones: measured.f0SdSemitones,
        f0RangeSemitones: measured.f0RangeSemitones,
        intensitySdDb: measured.intensitySdDb,
        intensityRangeDb: measured.intensityRangeDb
      },
      asrQuality: {
        avgLogprob: typeof input.asr.avgLogprob === 'number' ? input.asr.avgLogprob : null,
        confidence: typeof input.asr.confidence === 'number' ? input.asr.confidence : null,
        maxCompressionRatio: typeof input.asr.maxCompressionRatio === 'number' ? input.asr.maxCompressionRatio : null
      },
      fluency,
      qualityFlags
    }

    logger.info('[speech-features] extracted', {
      attemptId: input.attemptId,
      fileId: input.fileId,
      speechSeconds: measured.speechSeconds,
      snrDb: measured.snrDb,
      clippingRatio: measured.clippingRatio,
      voicedRatio: measured.voicedRatio,
      syllableSpeechRate: fluency.syllableSpeechRate,
      pauseRatePerMin: fluency.pauseRatePerMin,
      qualityFlags,
      durationMs: measured.durationMs
    })

    return record
  }
}
