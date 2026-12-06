import { Entity } from '~/core/persistence/entity.util'
import { BaseMapper } from '~/core/persistence/base.mapper'
import type { SpeakingSessionType } from './speaking-session.model'
import { SpeakingSessionResponseDto } from './speaking-session.dto'
import { singleton } from 'tsyringe'
import { AttemptResponseDto } from '../attempt/attempt.dto'

@singleton()
export class SpeakingSessionMapper extends BaseMapper<Entity<SpeakingSessionType>, SpeakingSessionResponseDto> {
  toResponse(entity: Entity<SpeakingSessionType>, attempts?: AttemptResponseDto[]): SpeakingSessionResponseDto {
    return {
      id: entity.id,
      userId: entity.userId.toString(),
      forecastId: entity.forecastId.toString(),
      voiceId: entity.voiceId?.toString(),
      type: entity.type,
      status: entity.status,
      result: entity.result
        ? {
            fluency: entity.result.fluency ?? null,
            lexical: entity.result.lexical ?? null,
            grammar: entity.result.grammar ?? null,
            pronunciation: entity.result.pronunciation ?? null,
            overall: entity.result.overall ?? null
          }
        : undefined,
      startedAt: entity.startedAt,
      finishedAt: entity.finishedAt ?? undefined,
      refundedAt: entity.refundedAt ?? undefined,
      scoringQueuedAt: entity.scoringQueuedAt ?? undefined,
      retryCount: entity.retryCount ?? undefined,
      attempts
    }
  }
}
