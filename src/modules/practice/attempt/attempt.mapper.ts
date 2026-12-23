import { singleton } from 'tsyringe'
import { BaseMapper } from '~/core/persistence/base.mapper'
import { asPopulated, Entity } from '~/core/persistence/entity.util'
import { buildPublicFileUrl } from '~/modules/file/public'
import type { AssessmentResultDto } from '../../assessment/public'
import type {
  AttemptDetailResponseDto,
  AttemptLeaderboardDto,
  AttemptResponseDto,
  QuestionSnapshotDto
} from './attempt.dto'
import { ATTEMPT_STATUS } from './attempt.constants'
import type { AttemptType, QuestionSnapshot } from './attempt.model'

const optional = <T>(value: T | null | undefined): T | undefined => value ?? undefined

export const toQuestionDto = (question: Entity<AttemptType>['question'] | QuestionSnapshot): QuestionSnapshotDto => {
  const snapshot = question as unknown as Record<string, unknown>
  return {
    content: question.content,
    part: question.part,
    topicId: optional(snapshot.topicId as string | null | undefined),
    topicName: optional(question.topicName),
    category: optional(question.category),
    bulletPoints: question.bulletPoints ?? [],
    parentId: optional(snapshot.parentId as string | null | undefined),
    parentContent: optional(question.parentContent)
  }
}

@singleton()
export class AttemptMapper extends BaseMapper<Entity<AttemptType>, AttemptResponseDto> {
  toResponse(entity: Entity<AttemptType>, audioUrl?: string): AttemptResponseDto {
    return {
      id: entity.id,
      mockTestId: optional(entity.mockTestId),
      forecastId: optional(entity.forecastId),
      questionId: entity.questionId,
      audioFileId: entity.audioFileId,
      audioUrl,
      duration: optional(entity.duration),
      part: entity.part,
      order: entity.order,
      status: entity.status,
      isPublic: entity.isPublic,
      refundedAt: optional(entity.refundedAt),
      question: toQuestionDto(entity.question),
      summary: entity.summary ?? undefined,
      failure: entity.failure ?? undefined,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt
    }
  }

  toDetailResponse(
    entity: Entity<AttemptType>,
    result: AssessmentResultDto | null,
    audioUrl?: string
  ): AttemptDetailResponseDto {
    return {
      ...this.toResponse(entity, audioUrl),
      stages: result?.stages,
      ...(entity.status === ATTEMPT_STATUS.DONE
        ? {
            transcript: result?.transcript,
            evaluation: result?.evaluation,
            fluencyMetrics: result?.fluencyMetrics,
            pronunciationScores: result?.pronunciationScores,
            wordAssessments: result?.wordAssessments
          }
        : {})
    }
  }

  toLeaderboardResponse(entity: Entity<AttemptType>, audioUrl?: string): AttemptLeaderboardDto {
    const user = asPopulated<{ id: string; fullName?: string; avatarId?: unknown }>(entity.userId)
    const avatar = asPopulated<{ storageKey: string }>(user?.avatarId)

    return {
      id: entity.id,
      audioUrl,
      duration: optional(entity.duration),
      transcript: entity.summary?.transcriptPreview,
      scores: {
        overall: entity.summary?.overall ?? null,
        fluency: entity.summary?.fluency ?? null,
        pronunciation: entity.summary?.pronunciation ?? null,
        lexical: entity.summary?.lexical ?? null,
        grammar: entity.summary?.grammar ?? null
      },
      user: user
        ? {
            id: user.id,
            fullName: user.fullName || 'Anonymous',
            avatar: avatar ? buildPublicFileUrl(avatar.storageKey) : undefined
          }
        : null,
      createdAt: entity.createdAt
    }
  }
}
