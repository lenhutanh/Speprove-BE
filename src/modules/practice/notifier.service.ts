import { singleton } from 'tsyringe'
import { SocketService } from '~/core/realtime/socket.service'
import { NotificationService } from '../notification/public'
import type { StageView } from '../assessment/public'
import { isLevelTest, LEVEL_TEST_TYPE, type LevelTestKind, type MockTestKind } from './mock-test/mock-test.constants'
import { SOCKET_EVENTS } from './practice.constants'

type AttemptEvent = {
  id: string
  userId: string
  questionId: string
  mockTestId?: string | null
  status: string
}

type TestOwner = { id: string; userId: string }

const completedKindOf = (type: MockTestKind | LevelTestKind) => {
  if (type === LEVEL_TEST_TYPE.MINI) return 'stage'
  return isLevelTest(type) ? 'level' : 'mock'
}

@singleton()
export class Notifier {
  constructor(
    private readonly socketService: SocketService,
    private readonly notificationService: NotificationService
  ) {}

  public attempt(attempt: AttemptEvent, stages?: StageView[]): void {
    this.socketService.emit(attempt.userId, SOCKET_EVENTS.ATTEMPT_UPDATED, {
      attemptId: attempt.id,
      questionId: attempt.questionId,
      mockTestId: attempt.mockTestId ?? undefined,
      status: attempt.status,
      ...(stages ? { stages } : {})
    })
  }

  public mockTest(test: TestOwner & { status: string }): void {
    this.socketService.emit(test.userId, SOCKET_EVENTS.MOCK_TEST_UPDATED, {
      mockTestId: test.id,
      status: test.status
    })
  }

  public async mockTestCompleted(test: TestOwner & { type: MockTestKind | LevelTestKind }): Promise<void> {
    await this.notificationService.notifyMockTestCompleted({
      userId: test.userId,
      mockTestId: test.id,
      kind: completedKindOf(test.type)
    })
  }

  public async levelTestFailed(test: TestOwner): Promise<void> {
    await this.notificationService.notifyLevelTestFailed({ userId: test.userId, mockTestId: test.id })
  }

  public async refunded(refType: 'attempt' | 'mock_test', refId: string, userId: string): Promise<void> {
    await this.notificationService.notifyAssessmentRefunded({ userId, refType, refId })
  }
}
