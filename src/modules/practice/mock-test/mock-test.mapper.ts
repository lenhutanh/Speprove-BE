import { singleton } from 'tsyringe'
import { BaseMapper } from '~/core/persistence/base.mapper'
import { Entity } from '~/core/persistence/entity.util'
import type { AttemptResponseDto } from '../attempt/attempt.dto'
import { toQuestionDto } from '../attempt/attempt.mapper'
import { MockTestResponseDto } from './mock-test.dto'
import type { MockTestType } from './mock-test.model'
import { expiresAt } from './mock-test.util'

@singleton()
export class MockTestMapper extends BaseMapper<Entity<MockTestType>, MockTestResponseDto> {
  toResponse(
    entity: Entity<MockTestType>,
    options: { attempts?: AttemptResponseDto[]; withItems?: boolean } = {}
  ): MockTestResponseDto {
    return {
      id: entity.id,
      userId: entity.userId,
      forecastId: entity.forecastId,
      voiceId: entity.voiceId,
      type: entity.type,
      status: entity.status,
      currentQuestionIndex: entity.currentQuestionIndex,
      totalQuestions: entity.items.length,
      items: options.withItems
        ? entity.items.map((item) => ({
            order: item.order,
            part: item.part,
            questionId: item.questionId,
            question: toQuestionDto(item.question),
            note: item.note || undefined
          }))
        : undefined,
      result: entity.result ?? undefined,
      failures: entity.failures ?? [],
      startedAt: entity.startedAt,
      finishedAt: entity.finishedAt ?? undefined,
      refundedAt: entity.refundedAt ?? undefined,
      expiresAt: expiresAt(entity) ?? undefined,
      attempts: options.attempts
    }
  }
}
