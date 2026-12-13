import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PART_KIND } from '~/modules/content/question/question.constants'
import { INSTRUCTION_SCRIPTS, SESSION_STATUS } from './speaking-session.constants'
import { SpeakingSessionService } from './speaking-session.service'

const USER_ID = 'user-1'
const VOICE_ID = 'voice-1'

const session = (overrides: Record<string, unknown> = {}) => ({
  id: 'session-1',
  userId: USER_ID,
  voiceId: VOICE_ID,
  type: 'mock_p1',
  status: SESSION_STATUS.IN_PROGRESS,
  currentQuestionIndex: 0,
  questions: { part1: [{ forecastTopicId: 'topic-1', forecastQuestionIds: ['fq-1', 'fq-2'] }] },
  ...overrides
})

const audio = (name: string) => ({ fileId: name, audioUrl: `https://cdn/${name}.mp3` })

describe('SpeakingSessionService.getCurrentQuestion', () => {
  const repository = { findById: vi.fn() }
  const forecastQuestionService = { getDetails: vi.fn() }
  const voiceService = { getAudios: vi.fn() }
  const service = new SpeakingSessionService(
    repository as never,
    {} as never,
    {} as never,
    voiceService as never,
    {} as never,
    forecastQuestionService as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never
  )

  beforeEach(() => {
    vi.resetAllMocks()
    forecastQuestionService.getDetails.mockResolvedValue({ questionId: 'q-1', content: 'Do you like reading?' })
  })

  it('[AC10] fetches the part intro and the question audio in one batch', async () => {
    repository.findById.mockResolvedValue(session())
    voiceService.getAudios.mockResolvedValue([audio('question'), audio('intro')])

    const result = await service.getCurrentQuestion(USER_ID, 'session-1')

    expect(voiceService.getAudios).toHaveBeenCalledTimes(1)
    expect(voiceService.getAudios).toHaveBeenCalledWith(
      VOICE_ID,
      ['Do you like reading?', INSTRUCTION_SCRIPTS.part1Intro],
      { partial: true }
    )
    expect(result).toMatchObject({
      isFinished: false,
      instruction: audio('intro').audioUrl,
      question: { part: PART_KIND.ONE, audioUrl: audio('question').audioUrl }
    })
  })

  it('[AC10] asks only for the question audio when no instruction is due', async () => {
    repository.findById.mockResolvedValue(session({ currentQuestionIndex: 1 }))
    voiceService.getAudios.mockResolvedValue([audio('question')])

    const result = await service.getCurrentQuestion(USER_ID, 'session-1')

    expect(voiceService.getAudios).toHaveBeenCalledWith(VOICE_ID, ['Do you like reading?'], { partial: true })
    expect(result).toMatchObject({ instruction: null, question: { audioUrl: audio('question').audioUrl } })
  })

  it('[AC10] keeps the test going with null audio when TTS fails', async () => {
    repository.findById.mockResolvedValue(session())
    voiceService.getAudios.mockResolvedValue([null, null])

    const result = await service.getCurrentQuestion(USER_ID, 'session-1')

    expect(result).toMatchObject({
      isFinished: false,
      instruction: null,
      question: { content: 'Do you like reading?', audioUrl: null }
    })
  })

  it('ends with the closing line, or with no audio when TTS fails', async () => {
    repository.findById.mockResolvedValue(session({ status: SESSION_STATUS.COMPLETED }))
    voiceService.getAudios.mockResolvedValueOnce([audio('end')]).mockResolvedValueOnce([null])

    await expect(service.getCurrentQuestion(USER_ID, 'session-1')).resolves.toEqual({
      isFinished: true,
      instruction: audio('end').audioUrl,
      question: null
    })
    await expect(service.getCurrentQuestion(USER_ID, 'session-1')).resolves.toEqual({
      isFinished: true,
      instruction: null,
      question: null
    })
    expect(voiceService.getAudios).toHaveBeenCalledWith(VOICE_ID, [INSTRUCTION_SCRIPTS.wellDone], {
      partial: true
    })
  })
})

describe('SpeakingSessionService.createNew', () => {
  const forecastService = { getCurrentActiveForecast: vi.fn() }
  const voiceService = { resolveVoice: vi.fn(), getRandomVoice: vi.fn(), findActiveById: vi.fn() }
  const repository = { findMany: vi.fn() }
  const service = new SpeakingSessionService(
    repository as never,
    {} as never,
    forecastService as never,
    voiceService as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never
  )
  const stop = new Error('stop after the voice is chosen')

  beforeEach(() => {
    vi.resetAllMocks()
    forecastService.getCurrentActiveForecast.mockRejectedValue(stop)
    repository.findMany.mockResolvedValue([])
  })

  it('[AC18] resolves a given voice id, so an off voice falls back to the default instead of failing', async () => {
    voiceService.resolveVoice.mockResolvedValue({ id: 'default-voice' })

    await expect(service.createNew(USER_ID, { type: 'mock_p1', voiceId: VOICE_ID } as never)).rejects.toBe(stop)

    expect(voiceService.resolveVoice).toHaveBeenCalledWith(VOICE_ID)
    expect(voiceService.findActiveById).not.toHaveBeenCalled()
  })

  it('[AC18] picks a random active voice when no voice id is given', async () => {
    voiceService.getRandomVoice.mockResolvedValue({ id: 'random-voice' })

    await expect(service.createNew(USER_ID, { type: 'mock_p1' } as never)).rejects.toBe(stop)

    expect(voiceService.getRandomVoice).toHaveBeenCalledTimes(1)
    expect(voiceService.resolveVoice).not.toHaveBeenCalled()
  })
})
