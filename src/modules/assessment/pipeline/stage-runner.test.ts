import { BrokenCircuitError } from '~/core/resilience/resilience.client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { STAGE, STAGE_STATUS } from '../assessment.constants'
import type { AssessmentListener } from '../assessment.dto'
import { StageRetryError } from './classify-failure.util'
import type { PipelineState } from './pipeline-state'
import { StageRunner } from './stage-runner'

const input = { attemptId: 'a-1', audioFileId: 'f-1', questionContent: 'Q?', part: 1 }

const makeState = (overrides: Partial<PipelineState> = {}): PipelineState => ({
  input,
  stages: [],
  asr: null,
  words: [],
  pronunciation: [],
  pauses: [],
  features: null,
  judgements: [],
  versions: {},
  ...overrides
})

const unavailable = () => Object.assign(new Error('Service unavailable'), { status: 503 })

const setup = (state: PipelineState, transcript = 'hello there') => {
  const calls = { asr: vi.fn(), pronunciation: vi.fn(), features: vi.fn(), judge: vi.fn() }
  const asr = {
    name: STAGE.ASR,
    run: async (current: PipelineState) => {
      await calls.asr()
      current.asr = { rawText: transcript, cleanText: transcript, scoringText: transcript, durationSec: 3 } as never
    }
  }
  const pronunciation = { name: STAGE.PRONUNCIATION, run: async () => void (await calls.pronunciation()) }
  const features = { name: STAGE.FEATURES, run: async () => void (await calls.features()) }
  const judge = {
    name: STAGE.JUDGE,
    run: async (current: PipelineState) => {
      await calls.judge()
      current.judgements = [{ overall: 6.5, fluency: { band: 6 }, confidence: 0.8 } as never]
    }
  }
  const store = { load: vi.fn(async () => state), save: vi.fn(async () => undefined) }
  const runner = new StageRunner(
    asr as never,
    pronunciation as never,
    features as never,
    judge as never,
    store as never
  )
  const listener: AssessmentListener = {
    isActive: vi.fn(async () => true),
    onStageChanged: vi.fn(async () => undefined),
    onCompleted: vi.fn(async () => undefined),
    onFailed: vi.fn(async () => undefined)
  }
  return { runner, calls, listener, store }
}

describe('StageRunner', () => {
  let state: PipelineState
  beforeEach(() => {
    state = makeState()
  })

  it('[AC10] runs the stages in order and completes with the judge result', async () => {
    const { runner, calls, listener } = setup(state)

    await runner.run(input, listener)

    expect([calls.asr, calls.pronunciation, calls.features, calls.judge].map((call) => call.mock.calls.length)).toEqual(
      [1, 1, 1, 1]
    )
    expect(state.stages.map((stage) => [stage.name, stage.status, stage.tries])).toEqual([
      [STAGE.ASR, STAGE_STATUS.DONE, 1],
      [STAGE.PRONUNCIATION, STAGE_STATUS.DONE, 1],
      [STAGE.FEATURES, STAGE_STATUS.DONE, 1],
      [STAGE.JUDGE, STAGE_STATUS.DONE, 1]
    ])
    expect(listener.onCompleted).toHaveBeenCalledWith({
      attemptId: 'a-1',
      result: expect.objectContaining({ overall: 6.5, fluency: 6, estimated: false, durationSec: 3 })
    })
    expect(listener.onFailed).not.toHaveBeenCalled()
  })

  it('[AC17] skips a stage that is already DONE when it resumes', async () => {
    state = makeState({
      stages: [{ name: STAGE.ASR, status: STAGE_STATUS.DONE, tries: 1 }],
      asr: { rawText: 'hi there', cleanText: 'hi there', scoringText: 'hi there', durationSec: 2 } as never
    })
    const { runner, calls, listener } = setup(state)

    await runner.run(input, listener)

    expect(calls.asr).not.toHaveBeenCalled()
    expect(calls.pronunciation).toHaveBeenCalledTimes(1)
    expect(calls.features).toHaveBeenCalledTimes(1)
    expect(listener.onCompleted).toHaveBeenCalled()
  })

  it('[AC15] hands a transient error back to the queue while attempts remain', async () => {
    const { runner, calls, listener } = setup(state)
    calls.asr.mockRejectedValueOnce(unavailable())

    await expect(runner.run(input, listener)).rejects.toBeInstanceOf(StageRetryError)

    expect(listener.onFailed).not.toHaveBeenCalled()
    expect(state.stages[0]).toMatchObject({ status: STAGE_STATUS.RUNNING, tries: 1, errorCode: 'PROVIDER_UNAVAILABLE' })

    await runner.run(input, listener)

    expect(calls.asr).toHaveBeenCalledTimes(2)
    expect(state.stages[0]).toMatchObject({ status: STAGE_STATUS.DONE, tries: 2 })
    expect(listener.onCompleted).toHaveBeenCalled()
  })

  it('[AC15] stops the run when a stage fails its second try, and reports the stage and code', async () => {
    const { runner, calls, listener } = setup(state)
    calls.pronunciation.mockRejectedValue(unavailable())

    await expect(runner.run(input, listener)).rejects.toBeInstanceOf(StageRetryError)
    await runner.run(input, listener)

    expect(calls.asr).toHaveBeenCalledTimes(1)
    expect(calls.pronunciation).toHaveBeenCalledTimes(2)
    expect(calls.features).not.toHaveBeenCalled()
    expect(calls.judge).not.toHaveBeenCalled()
    expect(state.stages.map((stage) => stage.status)).toEqual([STAGE_STATUS.DONE, STAGE_STATUS.FAILED])
    expect(listener.onFailed).toHaveBeenCalledWith({
      attemptId: 'a-1',
      failure: expect.objectContaining({ stage: STAGE.PRONUNCIATION, code: 'PROVIDER_UNAVAILABLE' })
    })
  })

  it('retries transient FEATURES error once then fails closed before JUDGE', async () => {
    const { runner, calls, listener } = setup(state)
    calls.features.mockRejectedValue(unavailable())

    await expect(runner.run(input, listener)).rejects.toBeInstanceOf(StageRetryError)
    await runner.run(input, listener)

    expect(calls.asr).toHaveBeenCalledTimes(1)
    expect(calls.pronunciation).toHaveBeenCalledTimes(1)
    expect(calls.features).toHaveBeenCalledTimes(2)
    expect(calls.judge).not.toHaveBeenCalled()
    expect(listener.onFailed).toHaveBeenCalledWith({
      attemptId: 'a-1',
      failure: expect.objectContaining({ stage: STAGE.FEATURES, code: 'PROVIDER_UNAVAILABLE' })
    })
  })

  it('fails closed immediately at FEATURES on non-retryable 422 without calling JUDGE', async () => {
    const { runner, calls, listener } = setup(state)
    calls.features.mockRejectedValue(Object.assign(new Error('Unreadable audio'), { status: 422 }))

    await runner.run(input, listener)

    expect(calls.features).toHaveBeenCalledTimes(1)
    expect(calls.judge).not.toHaveBeenCalled()
    expect(listener.onFailed).toHaveBeenCalledWith({
      attemptId: 'a-1',
      failure: expect.objectContaining({ stage: STAGE.FEATURES, code: 'PROVIDER_REJECTED' })
    })
  })

  it('[AC15] gives every stage its own second try', async () => {
    const { runner, calls, listener } = setup(state)
    calls.asr.mockRejectedValueOnce(unavailable())
    calls.pronunciation.mockRejectedValueOnce(unavailable())
    calls.features.mockRejectedValueOnce(unavailable())
    calls.judge.mockRejectedValueOnce(unavailable())

    for (let run = 0; run < 4; run++) {
      await expect(runner.run(input, listener)).rejects.toBeInstanceOf(StageRetryError)
    }
    await runner.run(input, listener)

    expect(state.stages.map((stage) => stage.tries)).toEqual([2, 2, 2, 2])
    expect(listener.onCompleted).toHaveBeenCalled()
    expect(listener.onFailed).not.toHaveBeenCalled()
  })

  it('[AC19] stops before the next stage when the attempt is no longer active', async () => {
    const { runner, calls, listener } = setup(state)
    vi.mocked(listener.isActive).mockResolvedValueOnce(true).mockResolvedValue(false)

    await runner.run(input, listener)

    expect(calls.asr).toHaveBeenCalledTimes(1)
    expect(calls.pronunciation).not.toHaveBeenCalled()
    expect(listener.onCompleted).not.toHaveBeenCalled()
    expect(listener.onFailed).not.toHaveBeenCalled()
  })

  it('[AC15] does not retry a code that cannot succeed on a second try', async () => {
    const { runner, calls, listener } = setup(state)
    calls.asr.mockRejectedValue(Object.assign(new Error('Invalid key'), { status: 401 }))

    await runner.run(input, listener)

    expect(calls.asr).toHaveBeenCalledTimes(1)
    expect(listener.onFailed).toHaveBeenCalledWith({
      attemptId: 'a-1',
      failure: expect.objectContaining({ stage: STAGE.ASR, code: 'PROVIDER_AUTH_OR_QUOTA' })
    })
  })

  it('[AC15] does not retry when the circuit breaker is open', async () => {
    const { runner, calls, listener } = setup(state)
    calls.asr.mockRejectedValue(new BrokenCircuitError())

    await runner.run(input, listener)

    expect(calls.asr).toHaveBeenCalledTimes(1)
    expect(listener.onFailed).toHaveBeenCalledWith({
      attemptId: 'a-1',
      failure: expect.objectContaining({ stage: STAGE.ASR, code: 'PROVIDER_UNAVAILABLE' })
    })
  })

  it('[AC16a] skips AZURE, FEATURES, and JUDGE when the transcript has no words, and scores every band 1', async () => {
    const { runner, calls, listener } = setup(state, ' ')

    await runner.run(input, listener)

    expect(calls.pronunciation).not.toHaveBeenCalled()
    expect(calls.features).not.toHaveBeenCalled()
    expect(calls.judge).not.toHaveBeenCalled()
    expect(state.stages.map((stage) => stage.status)).toEqual([
      STAGE_STATUS.DONE,
      STAGE_STATUS.SKIPPED,
      STAGE_STATUS.SKIPPED,
      STAGE_STATUS.SKIPPED
    ])
    expect(listener.onCompleted).toHaveBeenCalledWith({
      attemptId: 'a-1',
      result: expect.objectContaining({ overall: 1, fluency: 1, pronunciation: 1, estimated: true, confidence: 0 })
    })
  })

  it('[AC22] keeps scoring when the listener throws on a stage change', async () => {
    const { runner, listener } = setup(state)
    vi.mocked(listener.onStageChanged).mockRejectedValue(new Error('socket down'))

    await runner.run(input, listener)

    expect(listener.onCompleted).toHaveBeenCalled()
  })
})
