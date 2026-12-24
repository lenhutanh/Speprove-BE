import { describe, expect, it, vi } from 'vitest'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { AUDIO_GATE_DECISION, AUDIO_GATE_REJECT_REASON } from '../../assessment/public'
import { FILE_PURPOSE } from '../../file/public'
import { MOCK_TEST_STATUS } from '../mock-test/mock-test.constants'
import { ATTEMPT_STATUS } from './attempt.constants'
import { AttemptService } from './attempt.service'

const buildFixture = () => {
  const attemptRepository = {
    findOne: vi.fn().mockResolvedValue(null),
    create: vi.fn().mockResolvedValue({
      id: 'attempt-1',
      audioFileId: 'file-1',
      part: 1,
      question: { content: 'Describe your hometown', part: 1 },
      status: ATTEMPT_STATUS.PENDING
    })
  }
  const mockTestRepository = {
    findById: vi.fn().mockResolvedValue({
      id: 'mock-1',
      userId: 'user-1',
      status: MOCK_TEST_STATUS.IN_PROGRESS,
      currentQuestionIndex: 0,
      items: [{ questionId: 'q-1', question: { content: 'Q1', part: 1 } }]
    }),
    transition: vi.fn().mockResolvedValue({ id: 'mock-1' })
  }
  const questionService = {
    getSummaries: vi.fn().mockResolvedValue([
      {
        id: 'q-1',
        content: 'Describe your hometown',
        part: 1,
        bulletPoints: []
      }
    ])
  }
  const fileService = {
    getAudioForOwner: vi.fn().mockResolvedValue({
      fileId: 'file-1',
      url: 'https://r2.example/file-1.wav',
      mimeType: 'audio/wav'
    }),
    claimFiles: vi.fn().mockResolvedValue([{ fileId: 'file-1', purpose: FILE_PURPOSE.SPEAKING_AUDIO }]),
    markDeleted: vi.fn().mockResolvedValue(1)
  }
  const assessmentService = {
    submit: vi.fn().mockResolvedValue(undefined)
  }
  const audioQualityGateService = {
    check: vi.fn().mockResolvedValue({
      decision: AUDIO_GATE_DECISION.PASS,
      bypassed: false,
      speechSeconds: 3.2,
      totalSeconds: 5.0,
      durationMs: 30
    })
  }
  const walletService = {
    charge: vi.fn().mockResolvedValue(undefined)
  }
  const voiceService = {}
  const attemptMapper = {
    toResponse: vi.fn((attempt) => attempt)
  }
  const transactionRunner = {
    run: vi.fn(async (fn: () => Promise<unknown>) => await fn())
  }

  const service = new AttemptService(
    attemptRepository as never,
    mockTestRepository as never,
    questionService as never,
    fileService as never,
    assessmentService as never,
    audioQualityGateService as never,
    walletService as never,
    voiceService as never,
    attemptMapper as never,
    transactionRunner as never
  )

  return {
    service,
    attemptRepository,
    mockTestRepository,
    fileService,
    assessmentService,
    audioQualityGateService,
    walletService,
    transactionRunner
  }
}

describe('AttemptService.submit audio quality gate integration', () => {
  it('charges, creates attempt and enqueues when gate passes', async () => {
    const f = buildFixture()

    const result = await f.service.submit('user-1', { questionId: 'q-1', audioFileId: 'file-1' })

    expect(result.created).toBe(true)
    expect(f.audioQualityGateService.check).toHaveBeenCalledWith({
      audioUrl: 'https://r2.example/file-1.wav',
      fileId: 'file-1'
    })
    expect(f.transactionRunner.run).toHaveBeenCalledTimes(1)
    expect(f.fileService.claimFiles).toHaveBeenCalledWith('user-1', FILE_PURPOSE.SPEAKING_AUDIO, ['file-1'])
    expect(f.fileService.markDeleted).not.toHaveBeenCalled()
    expect(f.walletService.charge).toHaveBeenCalledTimes(1)
    expect(f.assessmentService.submit).toHaveBeenCalledTimes(1)
  })

  it('rejects with BUS_004 before charging or creating attempt when gate reports NO_SPEECH', async () => {
    const f = buildFixture()
    f.audioQualityGateService.check.mockResolvedValue({
      decision: AUDIO_GATE_DECISION.REJECT,
      reason: AUDIO_GATE_REJECT_REASON.NO_SPEECH,
      bypassed: false
    })

    await expect(f.service.submit('user-1', { questionId: 'q-1', audioFileId: 'file-1' })).rejects.toMatchObject({
      code: ERROR_CODES.NO_SPEECH_DETECTED.code,
      statusCode: 400
    })
    expect(f.fileService.markDeleted).toHaveBeenCalledWith(['file-1'])
    expect(f.fileService.claimFiles).not.toHaveBeenCalled()
    expect(f.transactionRunner.run).not.toHaveBeenCalled()
    expect(f.walletService.charge).not.toHaveBeenCalled()
    expect(f.assessmentService.submit).not.toHaveBeenCalled()
  })

  it('still rejects with BUS_004 even if markDeleted fails after gate rejection', async () => {
    const f = buildFixture()
    f.audioQualityGateService.check.mockResolvedValue({
      decision: AUDIO_GATE_DECISION.REJECT,
      reason: AUDIO_GATE_REJECT_REASON.NO_SPEECH,
      bypassed: false
    })
    f.fileService.markDeleted.mockRejectedValue(new Error('db transient error'))

    await expect(f.service.submit('user-1', { questionId: 'q-1', audioFileId: 'file-1' })).rejects.toMatchObject({
      code: ERROR_CODES.NO_SPEECH_DETECTED.code,
      statusCode: 400
    })
    expect(f.fileService.claimFiles).not.toHaveBeenCalled()
    expect(f.transactionRunner.run).not.toHaveBeenCalled()
  })

  it('rejects with BUS_005 before charging when gate reports UNREADABLE_AUDIO', async () => {
    const f = buildFixture()
    f.audioQualityGateService.check.mockResolvedValue({
      decision: AUDIO_GATE_DECISION.REJECT,
      reason: AUDIO_GATE_REJECT_REASON.UNREADABLE_AUDIO,
      bypassed: false
    })

    try {
      await f.service.submit('user-1', { questionId: 'q-1', audioFileId: 'file-1' })
      expect.fail('Expected AppError')
    } catch (error) {
      expect(error).toBeInstanceOf(AppError)
      expect((error as AppError).code).toBe('BUS_005')
      expect((error as AppError).statusCode).toBe(400)
    }
    expect(f.transactionRunner.run).not.toHaveBeenCalled()
    expect(f.walletService.charge).not.toHaveBeenCalled()
  })

  it('does not advance mock test when gate rejects a mock test answer', async () => {
    const f = buildFixture()
    f.audioQualityGateService.check.mockResolvedValue({
      decision: AUDIO_GATE_DECISION.REJECT,
      reason: AUDIO_GATE_REJECT_REASON.NO_SPEECH,
      bypassed: false
    })

    await expect(
      f.service.submit('user-1', { questionId: 'q-1', audioFileId: 'file-1', mockTestId: 'mock-1' })
    ).rejects.toMatchObject({ code: 'BUS_004' })

    expect(f.mockTestRepository.transition).not.toHaveBeenCalled()
    expect(f.transactionRunner.run).not.toHaveBeenCalled()
    expect(f.walletService.charge).not.toHaveBeenCalled()
  })

  it('returns existing attempt for repeated Idempotency-Key without calling the gate', async () => {
    const f = buildFixture()
    f.attemptRepository.findOne.mockResolvedValue({ id: 'existing-1' })

    const result = await f.service.submit('user-1', { questionId: 'q-1', audioFileId: 'file-1' }, 'idem-1')

    expect(result.created).toBe(false)
    expect(f.audioQualityGateService.check).not.toHaveBeenCalled()
    expect(f.fileService.getAudioForOwner).not.toHaveBeenCalled()
    expect(f.fileService.claimFiles).not.toHaveBeenCalled()
    expect(f.fileService.markDeleted).not.toHaveBeenCalled()
  })
})
