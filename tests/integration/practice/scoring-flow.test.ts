import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AttemptAnalysis } from '~/modules/assessment/analysis/attempt-analysis.model'
import { AttemptEvidence } from '~/modules/assessment/analysis/attempt-evidence.model'
import { AssessmentService } from '~/modules/assessment/public'
import { Attempt } from '~/modules/practice/attempt/attempt.model'
import { AttemptService } from '~/modules/practice/attempt/attempt.service'
import { CreditLog } from '~/modules/billing/wallet/credit-log.model'
import { createAccount } from '../billing/billing.fixtures'
import {
  AZURE_RESULT,
  bindListener,
  harness,
  oid,
  registerPracticeFakes,
  runLastJob
} from '../../support/practice-harness'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { seedPricing } from '../../support/pricing'

const submitPractice = async (userId: unknown, part = 1) => {
  const questionId = harness.addQuestion(part)
  const { attempt } = await container
    .resolve(AttemptService)
    .submit(String(userId), { questionId, audioFileId: String(oid()) } as never)
  return { attemptId: attempt.id, questionId }
}

const statusOf = async (attemptId: string) => Attempt.findById(attemptId).lean()
const analysisOf = (attemptId: string) => AttemptAnalysis.findOne({ attemptId }).lean()

describe('scoring flow', () => {
  beforeAll(async () => {
    registerPracticeFakes()
    await startMongo()
    bindListener()
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    await resetMongo()
    await seedPricing()
    harness.reset()
  })

  it('[AC2, AC4, AC13] submit stores the question snapshot, charges once and queues one job', async () => {
    const account = await createAccount(100)
    const { attemptId, questionId } = await submitPractice(account._id)

    const stored = await statusOf(attemptId)
    expect(stored).toMatchObject({
      status: 'PENDING',
      part: 1,
      mockTestId: null,
      question: { content: `Question ${questionId}?`, part: 1, topicName: 'Music' }
    })
    expect(await CreditLog.countDocuments({ userId: account._id, type: 'minus', refId: attemptId })).toBe(1)
    expect(harness.jobs.score).toHaveLength(1)
    expect(harness.jobs.score[0]).toMatchObject({ attemptId, part: 1, runs: 0 })
    expect(harness.jobs.score[0]).not.toHaveProperty('audioUrl')
  })

  it('[AC10, AC12] a practice answer runs the three stages and ends DONE with the pinned bands', async () => {
    const account = await createAccount(100)
    const { attemptId } = await submitPractice(account._id)

    await runLastJob()

    const stored = await statusOf(attemptId)
    expect(stored?.status).toBe('DONE')
    expect(stored?.summary).toMatchObject({
      overall: 6.5,
      fluency: 6,
      pronunciation: 7,
      lexical: 7,
      grammar: 5,
      estimated: false,
      scoringVersion: 'v1',
      transcriptPreview: 'I think that, it is good.'
    })
    expect(stored?.duration).toBe(4)
    expect(stored?.failure ?? null).toBeNull()
    expect([harness.calls.stt, harness.calls.pronunciation, harness.calls.features, harness.calls.llm]).toEqual([
      1, 1, 1, 1
    ])
  })

  it('[AC10, AC11] records each stage, features, and normalized evidence without a raw payload', async () => {
    const account = await createAccount(100)
    const { attemptId } = await submitPractice(account._id)

    await runLastJob()

    const analysis = await analysisOf(attemptId)
    expect(analysis?.stages.map((stage) => [stage.name, stage.status, stage.tries])).toEqual([
      ['ASR', 'DONE', 1],
      ['PRONUNCIATION', 'DONE', 1],
      ['FEATURES', 'DONE', 1],
      ['JUDGE', 'DONE', 1]
    ])
    expect(analysis?.stages.every((stage) => typeof stage.durationMs === 'number')).toBe(true)
    expect(analysis?.asr).toMatchObject({
      rawText: 'I think that, it is good.',
      cleanText: 'I think that, it is good.',
      scoringText: 'I think that, it is good.',
      provider: 'groq'
    })
    expect(analysis?.features).toMatchObject({
      featureVersion: 'v1',
      audio: { speechSeconds: 3.5, totalSeconds: 4, snrDb: 18.5 },
      prosody: { voicedRatio: 0.65, f0SdSemitones: 2.4, f0RangeSemitones: 8.1 },
      fluency: { wordCount: 6, pauseCount: 2, longPauseCount: 1 },
      qualityFlags: ['SHORT_SPEECH']
    })
    expect(analysis?.versions).toMatchObject({
      pipeline: 'v1',
      asr: { provider: 'groq', model: 'whisper-large-v3' },
      pronunciation: { provider: 'azure' },
      features: { provider: 'speprove-analyzer', config: 'v1' },
      judge: { provider: 'groq', promptVersion: 'speaking-evaluation-v3' }
    })
    expect(analysis?.judgements[0].grammar?.issues?.[0]).toMatchObject({ startWordIndex: 1, endWordIndex: 2 })

    const evidence = await AttemptEvidence.findOne({ attemptId }).lean()
    expect(evidence?.words).toHaveLength(6)
    expect(evidence?.pauses).toHaveLength(2)
    expect(evidence?.audioDurationSec).toBe(4)
    expect(evidence?.pronunciation[0].scores).toEqual({
      pron: 82,
      accuracy: 85,
      fluency: 78,
      completeness: 100,
      prosody: 70
    })
    expect(JSON.stringify(evidence)).not.toContain('"raw"')
  })

  it('[AC14a] asks for a fresh audio URL before each provider call', async () => {
    const account = await createAccount(100)
    await submitPractice(account._id)

    await runLastJob()

    expect(harness.calls.urls).toBe(3)
  })

  it('[AC10, AC22] emits the ordered stage list to the owner only, for a practice answer', async () => {
    const account = await createAccount(100)
    const { attemptId } = await submitPractice(account._id)

    await runLastJob()

    expect(harness.emits.every((emit) => emit.userId === String(account._id))).toBe(true)
    const updates = harness.emits.filter((emit) => emit.event === 'attempt:updated').map((emit) => emit.data)
    expect(updates.every((update) => update.attemptId === attemptId)).toBe(true)
    const lastStages = (updates.at(-2)?.stages as { name: string; status: string }[]).map((stage) => stage.name)
    expect(lastStages).toEqual(['ASR', 'PRONUNCIATION', 'FEATURES', 'JUDGE'])
    expect(updates[0]).toMatchObject({
      stages: [{ name: 'ASR', status: 'RUNNING' }, expect.anything(), expect.anything(), expect.anything()]
    })
    expect(updates.at(-1)).toMatchObject({ status: 'DONE' })
    expect(harness.notifications.completed).toEqual([])
  })

  it('[AC16a] an answer without words skips PRONUNCIATION, FEATURES and JUDGE, gets band 1 and ends DONE', async () => {
    const account = await createAccount(100)
    const { attemptId } = await submitPractice(account._id)
    harness.behavior.transcript = '   '

    await runLastJob()

    const stored = await statusOf(attemptId)
    expect(stored?.status).toBe('DONE')
    expect(stored?.summary).toMatchObject({
      overall: 1,
      fluency: 1,
      pronunciation: 1,
      lexical: 1,
      grammar: 1,
      estimated: true,
      confidence: 0
    })
    expect((await analysisOf(attemptId))?.stages.map((stage) => stage.status)).toEqual([
      'DONE',
      'SKIPPED',
      'SKIPPED',
      'SKIPPED'
    ])
    expect([harness.calls.pronunciation, harness.calls.features, harness.calls.llm]).toEqual([0, 0, 0])
  })

  it('[AC15] retries a transient provider error once and then succeeds', async () => {
    const account = await createAccount(100)
    const { attemptId } = await submitPractice(account._id)
    let first = true
    harness.behavior.stt = () => {
      const failing = first
      first = false
      return failing ? Object.assign(new Error('Service unavailable'), { status: 503 }) : null
    }

    await runLastJob()

    expect((await statusOf(attemptId))?.status).toBe('DONE')
    expect(harness.calls.stt).toBe(2)
    expect((await analysisOf(attemptId))?.stages[0]).toMatchObject({ status: 'DONE', tries: 2 })
  })

  it('[AC15, AC16] does not retry a rejected credential, records stage and code and refunds at once', async () => {
    const account = await createAccount(100)
    const { attemptId } = await submitPractice(account._id)
    harness.behavior.stt = () => Object.assign(new Error('Invalid API key'), { status: 401 })

    await runLastJob()

    const stored = await statusOf(attemptId)
    expect(stored?.status).toBe('FAILED')
    expect(stored?.failure).toMatchObject({ stage: 'ASR', code: 'PROVIDER_AUTH_OR_QUOTA', message: 'Invalid API key' })
    expect(harness.calls.stt).toBe(1)
    expect((await analysisOf(attemptId))?.stages[0]).toMatchObject({
      status: 'FAILED',
      errorCode: 'PROVIDER_AUTH_OR_QUOTA'
    })
    expect(stored?.refundedAt).toBeTruthy()
    expect(await CreditLog.countDocuments({ userId: account._id, type: 'plus' })).toBe(1)
  })

  it('[AC15, AC16] a judge answer that fails validation is retried by the queue and then fails as OUTPUT_INVALID', async () => {
    const account = await createAccount(100)
    const { attemptId } = await submitPractice(account._id)
    harness.behavior.llmRaw = 'not json'

    await runLastJob()

    const stored = await statusOf(attemptId)
    expect(stored?.failure).toMatchObject({ stage: 'JUDGE', code: 'OUTPUT_INVALID' })
    expect(harness.calls.llm).toBe(2)
    expect((await analysisOf(attemptId))?.stages.map((stage) => stage.status)).toEqual([
      'DONE',
      'DONE',
      'DONE',
      'FAILED'
    ])
  })

  it('[AC16] an unexpected error is recorded as INTERNAL', async () => {
    const account = await createAccount(100)
    const { attemptId } = await submitPractice(account._id)
    harness.behavior.pronunciationError = () => new Error('boom')

    await runLastJob()

    expect((await statusOf(attemptId))?.failure).toMatchObject({ stage: 'PRONUNCIATION', code: 'INTERNAL' })
    expect(harness.calls.pronunciation).toBe(1)
  })

  it('retries transient FEATURES failure once then fails closed before JUDGE and refunds credit', async () => {
    const account = await createAccount(100)
    const { attemptId } = await submitPractice(account._id)
    harness.behavior.featuresError = () => Object.assign(new Error('Analyzer overloaded'), { status: 503 })

    await runLastJob()

    const stored = await statusOf(attemptId)
    expect(stored?.status).toBe('FAILED')
    expect(stored?.failure).toMatchObject({ stage: 'FEATURES', code: 'PROVIDER_UNAVAILABLE' })
    expect(stored?.refundedAt).toBeTruthy()
    expect(harness.calls.features).toBe(2)
    expect(harness.calls.llm).toBe(0)
    expect(await CreditLog.countDocuments({ userId: account._id, type: 'plus' })).toBe(1)
  })

  it('fails closed immediately at FEATURES on non-retryable 422 without calling JUDGE and refunds credit', async () => {
    const account = await createAccount(100)
    const { attemptId } = await submitPractice(account._id)
    harness.behavior.featuresError = () => Object.assign(new Error('Unreadable audio'), { status: 422 })

    await runLastJob()

    const stored = await statusOf(attemptId)
    expect(stored?.status).toBe('FAILED')
    expect(stored?.failure).toMatchObject({ stage: 'FEATURES', code: 'PROVIDER_REJECTED' })
    expect(stored?.refundedAt).toBeTruthy()
    expect(harness.calls.features).toBe(1)
    expect(harness.calls.llm).toBe(0)
    expect(await CreditLog.countDocuments({ userId: account._id, type: 'plus' })).toBe(1)
  })

  it('retries transient PRONUNCIATION failure once then fails closed before FEATURES and JUDGE and refunds credit', async () => {
    const account = await createAccount(100)
    const { attemptId } = await submitPractice(account._id)
    harness.behavior.pronunciationError = () => Object.assign(new Error('Pronunciation overloaded'), { status: 503 })

    await runLastJob()

    const stored = await statusOf(attemptId)
    expect(stored?.status).toBe('FAILED')
    expect(stored?.failure).toMatchObject({ stage: 'PRONUNCIATION', code: 'PROVIDER_UNAVAILABLE' })
    expect(stored?.refundedAt).toBeTruthy()
    expect(harness.calls.pronunciation).toBe(2)
    expect(harness.calls.features).toBe(0)
    expect(harness.calls.llm).toBe(0)
    expect(await CreditLog.countDocuments({ userId: account._id, type: 'plus' })).toBe(1)
  })

  it('persists GOP pronunciation evidence and completes scoring cleanly', async () => {
    const account = await createAccount(100)
    const { attemptId } = await submitPractice(account._id)
    harness.behavior.pronunciationResult = {
      ...AZURE_RESULT,
      source: 'GOP',
      accentMatched: 'EN_GB',
      npviVowel: 58.1,
      gopMean: -1.1,
      fluencyScore: undefined,
      prosody: { rhythm: 58.1 },
      version: { provider: 'gop', model: 'wav2vec2-xlsr53-espeak-int8-v1', config: 'ctc-gop-sf-v1' }
    }

    await runLastJob()

    const stored = await statusOf(attemptId)
    expect(stored?.status).toBe('DONE')
    const analysis = await analysisOf(attemptId)
    expect(analysis?.versions.pronunciation).toEqual({
      provider: 'gop',
      model: 'wav2vec2-xlsr53-espeak-int8-v1',
      config: 'ctc-gop-sf-v1'
    })
    const evidence = await AttemptEvidence.findOne({ attemptId }).lean()
    expect(evidence?.pronunciation[0]).toMatchObject({
      source: 'GOP',
      accentMatched: 'EN_GB',
      npviVowel: 58.1,
      gopMean: -1.1
    })
  })

  it('runs audio-native Gemini judge end-to-end, reconciles delivery scores and word errors, and records tokenUsage', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response(Buffer.from('webm-audio'), { status: 200, headers: { 'content-type': 'audio/webm' } })
      )

    const geminiFake = {
      providerName: 'gemini' as const,
      model: 'gemini-3.5-flash-lite',
      supportsAudio: true,
      evaluate: vi.fn().mockResolvedValue({
        rawText: JSON.stringify({
          scores: { accuracy: 84, fluency: 87, prosody: 81 },
          fluency: { band: 7, confidence: 0.88, strengths: ['Mạch nói ổn định'], limitations: [] },
          pronunciation: {
            band: 7,
            confidence: 0.86,
            strengths: ['Ngữ điệu tự nhiên'],
            limitations: ['Thỉnh thoảng nuốt âm cuối']
          },
          lexical: { band: 7, confidence: 0.85, strengths: ['Từ vựng tự nhiên'], limitations: [], issues: [] },
          grammar: { band: 7, confidence: 0.84, strengths: ['Cấu trúc rõ ràng'], limitations: [], issues: [] },
          verifiedPronunciationErrors: [
            {
              wordIndex: 1,
              word: 'think',
              status: 'confirmed',
              errorCategory: 'phone_substitution',
              expectedIpa: 'θɪŋk',
              heardDetail: 'tink',
              reasonVi: 'Âm đầu /θ/ đọc thành /t/.'
            }
          ],
          additionalAudibleErrors: []
        }),
        provider: 'gemini' as const,
        model: 'gemini-3.5-flash-lite',
        tokenUsage: { audioTokens: 100, textTokens: 1850, cachedTokens: 0, outputTokens: 480, thoughtsTokens: 0 }
      })
    }

    try {
      harness.behavior.judgeOverride = geminiFake
      const account = await createAccount(100)
      const { attemptId } = await submitPractice(account._id)
      harness.behavior.transcript = 'I think that music is really helpful for relaxing after a busy working day.'
      harness.behavior.pronunciationResult = {
        ...AZURE_RESULT,
        source: 'GOP',
        accentMatched: 'EN_US',
        npviVowel: 52.4,
        gopMean: -1.4,
        fluencyScore: undefined,
        prosody: { rhythm: 52.4 },
        words: [
          'I',
          'think',
          'that',
          'music',
          'is',
          'really',
          'helpful',
          'for',
          'relaxing',
          'after',
          'a',
          'busy',
          'working',
          'day'
        ].map((text, idx) => ({
          wordIndex: idx,
          word: text,
          accuracyScore: idx === 1 ? 45 : idx === 2 ? 40 : 90,
          errorType: idx === 1 || idx === 2 ? 'Mispronunciation' : 'None',
          expectedIpa: idx === 1 ? 'θɪŋk' : text,
          offset: idx * 0.3,
          duration: 0.25,
          syllables: [],
          phonemes: []
        }))
      }

      await runLastJob()

      const stored = await statusOf(attemptId)
      expect(stored?.status).toBe('DONE')
      expect(stored?.summary).toMatchObject({ overall: 7, fluency: 7, pronunciation: 7, lexical: 7, grammar: 7 })

      const analysis = await analysisOf(attemptId)
      expect(analysis?.versions.judge).toMatchObject({ provider: 'gemini', model: 'gemini-3.5-flash-lite' })
      expect(analysis?.judgements[0].tokenUsage).toEqual({
        audioTokens: 100,
        textTokens: 1850,
        cachedTokens: 0,
        outputTokens: 480,
        thoughtsTokens: 0
      })

      const result = await container.resolve(AssessmentService).getResult(attemptId)
      expect(result?.pronunciationScores).toMatchObject({
        accuracyScore: 84,
        fluencyScore: 87,
        prosodyScore: 81
      })
      expect(result?.evaluation?.pronunciation).toMatchObject({
        band: 7,
        strengths: ['Ngữ điệu tự nhiên'],
        limitations: ['Thỉnh thoảng nuốt âm cuối']
      })
      expect(result?.wordAssessments?.[1]).toMatchObject({ word: 'think', errorType: 'Mispronunciation' })
      expect(result?.wordAssessments?.[2]).toMatchObject({ word: 'that', errorType: 'None' })
      expect(result?.wordAssessments?.[2].accuracyScore).toBeGreaterThanOrEqual(80)
    } finally {
      harness.behavior.judgeOverride = null
      fetchSpy.mockRestore()
    }
  })
})
