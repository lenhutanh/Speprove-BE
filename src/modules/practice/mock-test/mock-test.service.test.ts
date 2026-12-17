import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PART_KIND } from '~/modules/content/public'
import { INSTRUCTION_SCRIPTS, MOCK_TEST_STATUS } from './mock-test.constants'
import { MockTestService } from './mock-test.service'

const USER_ID = 'user-1'
const VOICE_ID = 'voice-1'

type Deps = Partial<{
  mockTestRepository: unknown
  forecastService: unknown
  voiceService: unknown
}>

const build = ({ mockTestRepository, forecastService, voiceService }: Deps) =>
  new MockTestService(
    (mockTestRepository ?? {}) as never,
    {} as never,
    {} as never,
    (forecastService ?? {}) as never,
    (voiceService ?? {}) as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never
  )

const item = (order: number, part: number, topicId: string | null, content: string) => ({
  order,
  part,
  questionId: `q-${order}`,
  question: { content, part, topicId, bulletPoints: [] }
})

const mockTest = (overrides: Record<string, unknown> = {}) => ({
  id: 'mock-1',
  userId: USER_ID,
  voiceId: VOICE_ID,
  type: 'full_test',
  status: MOCK_TEST_STATUS.IN_PROGRESS,
  currentQuestionIndex: 0,
  items: [
    item(0, PART_KIND.ONE, 'topic-1', 'Do you like reading?'),
    item(1, PART_KIND.ONE, 'topic-1', 'What do you read?'),
    item(2, PART_KIND.ONE, 'topic-2', 'Do you cook?'),
    item(3, PART_KIND.TWO, null, 'Describe a place')
  ],
  ...overrides
})

const audio = (name: string) => ({ fileId: name, audioUrl: `https://cdn/${name}.mp3` })

describe('MockTestService.getCurrentQuestion', () => {
  const repository = { findById: vi.fn() }
  const voiceService = { getAudios: vi.fn() }
  const service = build({ mockTestRepository: repository, voiceService })

  beforeEach(() => {
    vi.resetAllMocks()
    voiceService.getAudios.mockResolvedValue([audio('question'), audio('instruction')])
  })

  it('[AC6, AC10] reads the question from the stored item and fetches the intro and the audio in one batch', async () => {
    repository.findById.mockResolvedValue(mockTest())

    const result = await service.getCurrentQuestion(USER_ID, 'mock-1')

    expect(voiceService.getAudios).toHaveBeenCalledTimes(1)
    expect(voiceService.getAudios).toHaveBeenCalledWith(
      VOICE_ID,
      ['Do you like reading?', INSTRUCTION_SCRIPTS.part1Intro],
      { partial: true }
    )
    expect(result).toMatchObject({
      isFinished: false,
      instruction: audio('instruction').audioUrl,
      totalQuestions: 4,
      question: {
        id: 'q-0',
        part: PART_KIND.ONE,
        content: 'Do you like reading?',
        audioUrl: audio('question').audioUrl
      }
    })
  })

  it('[AC6] announces a new topic only when the topic of the previous item differs', async () => {
    repository.findById.mockResolvedValue(mockTest({ currentQuestionIndex: 1 }))
    await service.getCurrentQuestion(USER_ID, 'mock-1')
    expect(voiceService.getAudios).toHaveBeenLastCalledWith(VOICE_ID, ['What do you read?'], { partial: true })

    repository.findById.mockResolvedValue(mockTest({ currentQuestionIndex: 2 }))
    await service.getCurrentQuestion(USER_ID, 'mock-1')
    expect(voiceService.getAudios).toHaveBeenLastCalledWith(VOICE_ID, ['Do you cook?', INSTRUCTION_SCRIPTS.newTopic], {
      partial: true
    })
  })

  it('[AC6] introduces Part 2 when the part changes', async () => {
    repository.findById.mockResolvedValue(mockTest({ currentQuestionIndex: 3 }))

    await service.getCurrentQuestion(USER_ID, 'mock-1')

    expect(voiceService.getAudios).toHaveBeenLastCalledWith(
      VOICE_ID,
      ['Describe a place', INSTRUCTION_SCRIPTS.part2Intro],
      { partial: true }
    )
  })

  it('[AC10] ends with the closing line once every item is answered or the test is being scored', async () => {
    voiceService.getAudios.mockResolvedValue([audio('goodbye')])

    for (const overrides of [{ currentQuestionIndex: 4 }, { status: MOCK_TEST_STATUS.PROCESSING }]) {
      repository.findById.mockResolvedValue(mockTest(overrides))
      const result = await service.getCurrentQuestion(USER_ID, 'mock-1')
      expect(result).toEqual({ isFinished: true, instruction: audio('goodbye').audioUrl, question: null })
    }
    expect(voiceService.getAudios).toHaveBeenCalledWith(VOICE_ID, [INSTRUCTION_SCRIPTS.wellDone], { partial: true })
  })

  it('[AC10] keeps the test going with null audio when TTS fails', async () => {
    repository.findById.mockResolvedValue(mockTest())
    voiceService.getAudios.mockResolvedValue([null, null])

    const result = await service.getCurrentQuestion(USER_ID, 'mock-1')

    expect(result).toMatchObject({ isFinished: false, instruction: null, question: { audioUrl: null } })
  })

  it('refuses another user', async () => {
    repository.findById.mockResolvedValue(mockTest({ userId: 'someone-else' }))

    await expect(service.getCurrentQuestion(USER_ID, 'mock-1')).rejects.toMatchObject({ statusCode: 403 })
  })
})

describe('MockTestService.create voice', () => {
  const forecastService = { getCurrentActiveForecast: vi.fn() }
  const voiceService = { resolveVoice: vi.fn(), getRandomVoice: vi.fn(), findActiveById: vi.fn() }
  const repository = { findMany: vi.fn() }
  const service = build({ mockTestRepository: repository, forecastService, voiceService })
  const stop = new Error('stop after the voice is chosen')

  beforeEach(() => {
    vi.resetAllMocks()
    forecastService.getCurrentActiveForecast.mockRejectedValue(stop)
    repository.findMany.mockResolvedValue([])
  })

  it('[AC18] resolves a given voice id, so an off voice falls back to the default instead of failing', async () => {
    voiceService.resolveVoice.mockResolvedValue({ id: 'default-voice' })

    await expect(service.create(USER_ID, { type: 'mock_p1', voiceId: VOICE_ID } as never)).rejects.toBe(stop)

    expect(voiceService.resolveVoice).toHaveBeenCalledWith(VOICE_ID)
    expect(voiceService.findActiveById).not.toHaveBeenCalled()
  })

  it('[AC18] picks a random active voice when no voice id is given', async () => {
    voiceService.getRandomVoice.mockResolvedValue({ id: 'random-voice' })

    await expect(service.create(USER_ID, { type: 'mock_p1' } as never)).rejects.toBe(stop)

    expect(voiceService.getRandomVoice).toHaveBeenCalledTimes(1)
    expect(voiceService.resolveVoice).not.toHaveBeenCalled()
  })
})
