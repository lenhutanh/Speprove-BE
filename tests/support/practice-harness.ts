import mongoose from 'mongoose'
import { container } from 'tsyringe'
import { SocketService } from '~/core/realtime/socket.service'
import { AzurePronunciationAssessmentProvider } from '~/modules/assessment/adapters/speech-assessment/azure-pronunciation-assessment.provider'
import type { PronunciationAssessmentResult } from '~/modules/assessment/adapters/speech-assessment/pronunciation-assessment.provider.interface'
import { ScoringProducer } from '~/modules/assessment/jobs/scoring.producer'
import { StageRetryError } from '~/modules/assessment/pipeline/classify-failure.util'
import { ASSESSMENT_TOKENS, SCORING_JOB_ATTEMPTS } from '~/modules/assessment/assessment.constants'
import { AssessmentService } from '~/modules/assessment/public'
import { ForecastService } from '~/modules/content/forecast/forecast.service'
import { ForecastQuestionService } from '~/modules/content/forecast-question/forecast-question.service'
import { ForecastTopicService } from '~/modules/content/forecast-topic/forecast-topic.service'
import { CatalogUnitDto, ContentUnitService, QuestionService } from '~/modules/content/public'
import { VoiceService } from '~/modules/content/voice/voice.service'
import { FileService } from '~/modules/file/public'
import { NotificationService } from '~/modules/notification/public'
import { PracticeProducer } from '~/modules/practice/jobs/practice.producer'
import { PracticeListener } from '~/modules/practice/practice-listener.service'
import { setupTestContainer } from './test-container'

export const oid = () => new mongoose.Types.ObjectId()

const word = (wordIndex: number, text: string, offset: number, duration: number, accuracyScore = 90) => ({
  wordIndex,
  word: text,
  accuracyScore,
  errorType: 'None',
  offset,
  duration,
  syllables: [],
  phonemes: []
})

export const AZURE_RESULT: PronunciationAssessmentResult = {
  transcript: 'I think that it is good',
  audioDuration: 4,
  speechDuration: 3.5,
  pronunciationScore: 82,
  accuracyScore: 85,
  completenessScore: 100,
  fluencyScore: 78,
  prosody: { score: 70, rhythm: 0, stress: 0, intonation: 0 },
  words: [
    word(0, 'I', 0, 0.3, 95),
    word(1, 'think', 0.4, 0.4, 60),
    word(2, 'that', 0.8, 0.2),
    word(3, 'it', 2.2, 0.2),
    word(4, 'is', 2.5, 0.1),
    word(5, 'good', 3, 0.5)
  ]
}

export const VALID_JUDGE_ANSWER = JSON.stringify({
  fluency: { band: 6, confidence: 0.8, strengths: ['Nói ổn định'], limitations: [] },
  lexical: { band: 7, confidence: 0.7, strengths: [], limitations: [], issues: [] },
  grammar: {
    band: 5,
    confidence: 0.6,
    strengths: [],
    limitations: [],
    issues: [{ spanText: 'think that', suggestion: 'think', reason: 'Giải thích', severity: 'minor' }]
  }
})

export const TOPIC_ID = String(oid())
export const CARD_ID = String(oid())
export const FORECAST_ID = String(oid())

export const summaryOf = (id: string, part = 1) => ({
  id,
  content: `Question ${id}?`,
  part,
  category: part === 2 ? 'PLACE' : null,
  bulletPoints: part === 2 ? ['where it is'] : [],
  topicId: part === 1 ? TOPIC_ID : null,
  topicName: part === 1 ? 'Music' : null,
  parentId: part === 3 ? CARD_ID : null,
  parentContent: part === 3 ? 'Describe a place' : null
})

type Catalog = Map<string, ReturnType<typeof summaryOf>>

export const AUDIO_FEATURES_RESULT = {
  speechSeconds: 3.5,
  totalSeconds: 4.0,
  speechRatio: 0.875,
  snrDb: 18.5,
  clippingRatio: 0,
  voicedRatio: 0.65,
  f0MeanHz: 180.2,
  f0SdSemitones: 2.4,
  f0RangeSemitones: 8.1,
  intensitySdDb: 4.8,
  intensityRangeDb: 15.2,
  durationMs: 45
}

export const harness = {
  calls: { stt: 0, pronunciation: 0, features: 0, llm: 0, urls: 0 },
  behavior: {
    stt: null as null | (() => Error | null),
    transcript: 'I think that, it is good.',
    pronunciationError: null as null | (() => Error | null),
    pronunciationResult: null as null | PronunciationAssessmentResult,
    featuresError: null as null | (() => Error | null),
    llmRaw: VALID_JUDGE_ANSWER,
    llmError: null as null | (() => Error | null),
    judgeOverride: null as null | {
      providerName: 'groq' | 'gemini'
      model: string
      supportsAudio: boolean
      evaluate: (request: unknown) => Promise<unknown>
    },
    enqueueError: null as null | Error
  },
  jobs: { score: [] as Record<string, unknown>[], aggregate: [] as Record<string, unknown>[] },
  emits: [] as { userId: string; event: string; data: Record<string, unknown> }[],
  notifications: { completed: [] as unknown[], levelTestFailed: [] as unknown[], refunded: [] as unknown[] },
  catalog: new Map() as Catalog,
  themes: [] as { id: string; name: string }[],
  units: [] as CatalogUnitDto[],
  removedLinks: [] as string[],
  selection: {
    topics: [] as { id: string }[],
    part1: {} as Record<string, { questionId: string }[]>,
    part2: null as null | { questionId: string },
    part3: [] as { questionId: string }[]
  },
  reset() {
    this.calls = { stt: 0, pronunciation: 0, features: 0, llm: 0, urls: 0 }
    this.behavior.stt = null
    this.behavior.transcript = 'I think that, it is good.'
    this.behavior.pronunciationError = null
    this.behavior.pronunciationResult = null
    this.behavior.featuresError = null
    this.behavior.llmRaw = VALID_JUDGE_ANSWER
    this.behavior.llmError = null
    this.behavior.judgeOverride = null
    this.behavior.enqueueError = null
    this.jobs = { score: [], aggregate: [] }
    this.emits = []
    this.notifications = { completed: [], levelTestFailed: [], refunded: [] }
    this.catalog = new Map()
    this.themes = []
    this.units = []
    this.removedLinks = []
    this.selection = { topics: [], part1: {}, part2: null, part3: [] }
  },
  addQuestion(part: number, id = String(oid())) {
    this.catalog.set(id, summaryOf(id, part))
    return id
  },
  // A unit of the active forecast: a topic with Part 1 questions, or a cue card with Part 3 questions
  addUnit(
    part: 1 | 2,
    options: {
      questions?: number
      difficulty?: CatalogUnitDto['difficulty']
      words?: number
      themeId?: string
    } = {}
  ) {
    const { questions = 3, difficulty = 'MEDIUM', words = 2, themeId = null } = options
    const id = part === 2 ? this.addQuestion(2) : String(oid())
    const childPart = part === 2 ? 3 : 1
    const children = Array.from({ length: questions }, () => {
      const questionId = this.addQuestion(childPart)
      const summary = this.catalog.get(questionId)!
      if (part === 2) summary.parentId = id
      else summary.topicId = id
      return { questionId, part: childPart }
    })
    const unit = {
      id,
      part,
      name: `Unit ${id}`,
      difficulty,
      themeId,
      questions: [...(part === 2 ? [{ questionId: id, part: 2 }] : []), ...children].map((question) => ({
        ...question,
        linkId: String(oid()),
        content: `Question ${question.questionId}?`,
        wordCount: words
      }))
    } as CatalogUnitDto
    this.units.push(unit)
    return unit
  }
}

export function registerPracticeFakes() {
  setupTestContainer()
  const missing = (ids: string[]) => ids.find((id) => !harness.catalog.has(id))

  container.registerInstance(ASSESSMENT_TOKENS.ISTTProvider, {
    transcribe: async () => {
      harness.calls.stt++
      const error = harness.behavior.stt?.()
      if (error) throw error
      return {
        transcript: harness.behavior.transcript,
        duration: 4,
        confidence: 0.9,
        provider: { name: 'groq', model: 'whisper-large-v3' }
      }
    }
  } as never)
  const pronunciationFake = {
    assess: async () => {
      harness.calls.pronunciation++
      const error = harness.behavior.pronunciationError?.()
      if (error) throw error
      return harness.behavior.pronunciationResult ?? AZURE_RESULT
    }
  }
  container.registerInstance(AzurePronunciationAssessmentProvider, pronunciationFake as never)
  container.registerInstance(ASSESSMENT_TOKENS.IPronunciationAssessmentProvider, pronunciationFake as never)
  container.registerInstance(ASSESSMENT_TOKENS.IAudioAnalysisProvider, {
    measureSpeech: async () => ({ speechSeconds: 3.5, totalSeconds: 4.0, durationMs: 25 }),
    extractAudioFeatures: async () => {
      harness.calls.features++
      const error = harness.behavior.featuresError?.()
      if (error) throw error
      return AUDIO_FEATURES_RESULT
    }
  } as never)
  container.registerInstance(ASSESSMENT_TOKENS.ILLMProvider, {
    complete: async () => {
      harness.calls.llm++
      const error = harness.behavior.llmError?.()
      if (error) throw error
      return harness.behavior.llmRaw
    }
  } as never)
  container.registerInstance(ASSESSMENT_TOKENS.IJudgeProvider, {
    get providerName() {
      return harness.behavior.judgeOverride?.providerName ?? 'groq'
    },
    get model() {
      return harness.behavior.judgeOverride?.model ?? 'openai/gpt-oss-120b'
    },
    get supportsAudio() {
      return harness.behavior.judgeOverride?.supportsAudio ?? false
    },
    evaluate: async (request: unknown) => {
      if (harness.behavior.judgeOverride) {
        harness.calls.llm++
        return await harness.behavior.judgeOverride.evaluate(request)
      }
      harness.calls.llm++
      const error = harness.behavior.llmError?.()
      if (error) throw error
      return {
        rawText: harness.behavior.llmRaw,
        provider: 'groq',
        model: 'openai/gpt-oss-120b'
      }
    }
  } as never)
  container.registerInstance(ASSESSMENT_TOKENS.IAudioUrlProvider, {
    getUrl: async (id: string) => `https://files/${id}/${++harness.calls.urls}`
  } as never)
  container.registerInstance(FileService, {
    getAudioForOwner: async (fileId: string) => ({ fileId, url: `https://files/${fileId}`, mimeType: 'audio/wav' }),
    getDownloadUrl: async (fileId: string) => `https://files/${fileId}`,
    claimFiles: async (_ownerId: string, purpose: string, fileIds: string[]) =>
      fileIds.map((fileId) => ({ fileId, purpose })),
    markDeleted: async (fileIds: string[]) => fileIds.length
  } as never)
  container.registerInstance(QuestionService, {
    getSummaries: async (ids: string[]) => {
      const gone = missing(ids)
      if (gone) throw Object.assign(new Error('Question not found'), { statusCode: 404 })
      return ids.map((id) => harness.catalog.get(id))
    },
    findHiddenIds: async (ids: string[]) => ids.filter((id) => !harness.catalog.has(id)),
    getSummary: async (id: string) => {
      if (!harness.catalog.has(id)) throw Object.assign(new Error('Question not found'), { statusCode: 404 })
      return harness.catalog.get(id)
    }
  } as never)
  container.registerInstance(SocketService, {
    emit: (userId: string, event: string, data: Record<string, unknown>) => harness.emits.push({ userId, event, data })
  } as never)
  container.registerInstance(NotificationService, {
    notifyMockTestCompleted: async (input: unknown) => void harness.notifications.completed.push(input),
    notifyLevelTestFailed: async (input: unknown) => void harness.notifications.levelTestFailed.push(input),
    notifyAssessmentRefunded: async (input: unknown) => void harness.notifications.refunded.push(input)
  } as never)
  container.registerInstance(ScoringProducer, {
    score: async (data: Record<string, unknown>) => {
      if (harness.behavior.enqueueError) throw harness.behavior.enqueueError
      harness.jobs.score.push(data)
    }
  } as never)
  container.registerInstance(PracticeProducer, {
    aggregateMockTest: async (data: Record<string, unknown>) => void harness.jobs.aggregate.push(data),
    scheduleReconcile: async () => undefined
  } as never)
  container.registerInstance(VoiceService, {
    getDefault: async () => ({ id: String(oid()) }),
    getRandomVoice: async () => ({ id: String(oid()) }),
    resolveVoice: async () => ({ id: String(oid()) }),
    getAudios: async (_voice: string, texts: string[]) =>
      texts.map((_, index) => ({ audioUrl: `https://tts/${index}.mp3` }))
  } as never)
  container.registerInstance(ForecastService, {
    getCurrentActiveForecast: async () => ({ id: String(oid()) })
  } as never)
  container.registerInstance(ContentUnitService, {
    getCatalog: async () =>
      harness.units.length > 0
        ? { forecastId: FORECAST_ID, forecastSlug: 'q1-2026', themes: harness.themes, units: harness.units }
        : null,
    findNames: async (_part: number, ids: string[]) =>
      new Map(harness.units.filter(({ id }) => ids.includes(id)).map(({ id, name }) => [id, name])),
    findPracticeLinks: async (ids: string[]) =>
      new Map(
        harness.units.flatMap(({ questions }) =>
          questions
            .filter(({ questionId }) => ids.includes(questionId))
            .map(({ questionId, linkId }) => [questionId, { forecastSlug: 'q1-2026', forecastQuestionId: linkId }])
        )
      ),
    findRemovedLinkIds: async (ids: string[]) => ids.filter((id) => harness.removedLinks.includes(id))
  } as never)
  container.registerInstance(ForecastTopicService, {
    getRandomTopics: async () => harness.selection.topics
  } as never)
  container.registerInstance(ForecastQuestionService, {
    getRandomPart1Questions: async (topicLinkId: string) => harness.selection.part1[topicLinkId] ?? [],
    getRandomPart2Question: async () => harness.selection.part2,
    getRandomPart3Questions: async () => harness.selection.part3
  } as never)
}

export function bindListener() {
  const assessment = container.resolve(AssessmentService)
  assessment.setListener(container.resolve(PracticeListener))
  return assessment
}

export async function runJob(job: unknown, maxAttempts = SCORING_JOB_ATTEMPTS) {
  const assessment = container.resolve(AssessmentService)

  for (let made = 1; made <= maxAttempts; made++) {
    try {
      await assessment.process(job as never)
      return
    } catch (error) {
      if (!(error instanceof StageRetryError) || made === maxAttempts) throw error
    }
  }
}

export async function runLastJob() {
  const job = harness.jobs.score.at(-1)
  if (!job) throw new Error('No scoring job was queued')
  await runJob(job)
}
