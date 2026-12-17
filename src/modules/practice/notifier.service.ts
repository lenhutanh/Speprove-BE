import { singleton } from 'tsyringe'
import { SocketService } from '~/core/realtime/socket.service'
import { NotificationService } from '../notification/public'
import type { StageView } from '../assessment/public'
import { SOCKET_EVENTS } from './practice.constants'

type AttemptEvent = {
  id: string
  userId: string
  questionId: string
  mockTestId?: string | null
  status: string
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

  public mockTest(test: { id: string; userId: string; status: string }): void {
    this.socketService.emit(test.userId, SOCKET_EVENTS.MOCK_TEST_UPDATED, {
      mockTestId: test.id,
      status: test.status
    })
  }

  public async mockTestCompleted(test: { id: string; userId: string }): Promise<void> {
    await this.notificationService.notifyMockTestCompleted({ userId: test.userId, mockTestId: test.id })
  }

  public async refunded(refType: 'attempt' | 'mock_test', refId: string, userId: string): Promise<void> {
    await this.notificationService.notifyAssessmentRefunded({ userId, refType, refId })
  }
}
