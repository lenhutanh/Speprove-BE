import { singleton } from 'tsyringe'
import { logger } from '~/core/logging/logger'
import { BrokenCircuitError } from '~/core/resilience/resilience.client'
import { AnalysisStore } from '../analysis/analysis.store'
import type { StageRecord } from '../analysis/attempt-analysis.model'
import {
  FailureStage,
  NO_WORDS_BAND,
  NO_WORDS_CONFIDENCE,
  RETRYABLE_FAILURES,
  SCORING_VERSION,
  STAGE_MAX_TRIES,
  STAGE,
  STAGE_STATUS
} from '../assessment.constants'
import type {
  AssessmentListener,
  AssessmentSubmitInput,
  AttemptResultSummary,
  ScoringFailure,
  StageView
} from '../assessment.dto'
import { classifyFailure, failureMessage, StageRetryError } from './classify-failure.util'
import { IStage, PipelineState } from './pipeline-state'
import { AsrStage } from './stages/asr.stage'
import { PronunciationStage } from './stages/pronunciation.stage'
import { FeaturesStage } from './stages/features.stage'
import { JudgeStage } from './stages/judge.stage'

const hasWords = (text: string | undefined) => /[\p{L}\p{N}]/u.test(text ?? '')

@singleton()
export class StageRunner {
  private readonly stages: IStage[]

  constructor(
    asrStage: AsrStage,
    pronunciationStage: PronunciationStage,
    featuresStage: FeaturesStage,
    judgeStage: JudgeStage,
    private readonly store: AnalysisStore
  ) {
    this.stages = [asrStage, pronunciationStage, featuresStage, judgeStage]
  }

  public async run(input: AssessmentSubmitInput, listener: AssessmentListener): Promise<void> {
    const state = await this.store.load(input)

    for (const stage of this.stages) {
      const record = this.recordOf(state, stage.name)
      if (record.status === STAGE_STATUS.DONE || record.status === STAGE_STATUS.SKIPPED) continue

      if (!(await listener.isActive(input.attemptId))) {
        logger.info(
          `[scoring] attempt ${input.attemptId} is no longer active; the run stops before stage ${stage.name}`
        )
        return
      }

      if (stage.name !== STAGE.ASR && state.asr && !hasWords(state.asr.cleanText)) {
        record.status = STAGE_STATUS.SKIPPED
        await this.store.save(state)
        continue
      }

      const outcome = await this.runStage(stage, record, state, listener)
      if (outcome) {
        if (outcome.retry) throw new StageRetryError(outcome.failure)
        await listener.onFailed({ attemptId: input.attemptId, failure: outcome.failure })
        return
      }
    }

    await listener.onCompleted({ attemptId: input.attemptId, result: this.summarize(state) })
  }

  private async runStage(
    stage: IStage,
    record: StageRecord,
    state: PipelineState,
    listener: AssessmentListener
  ): Promise<{ failure: ScoringFailure; retry: boolean } | null> {
    const startedAt = new Date()
    record.status = STAGE_STATUS.RUNNING
    record.startedAt = startedAt
    record.errorCode = undefined
    record.tries++
    await this.store.save(state)
    await this.notify(listener, state)

    try {
      logger.info(`[scoring] attempt ${state.input.attemptId} stage ${stage.name} try ${record.tries}`)
      await stage.run(state)
      record.status = STAGE_STATUS.DONE
      record.finishedAt = new Date()
      record.durationMs = record.finishedAt.getTime() - startedAt.getTime()
      logger.info(`[scoring] attempt ${state.input.attemptId} stage ${stage.name} done in ${record.durationMs}ms`)
      await this.store.save(state)
      await this.notify(listener, state)
      return null
    } catch (error) {
      const code = classifyFailure(error, stage.name as FailureStage)
      const failure = { stage: stage.name, code, message: failureMessage(error), at: new Date() }
      record.errorCode = code

      if (
        record.tries < STAGE_MAX_TRIES &&
        !(error instanceof BrokenCircuitError) &&
        RETRYABLE_FAILURES.includes(code)
      ) {
        logger.warn(
          `[scoring] attempt ${state.input.attemptId} stage ${stage.name} try ${record.tries} failed with ${code}; the queue will retry`
        )
        await this.store.save(state)
        return { failure, retry: true }
      }

      record.status = STAGE_STATUS.FAILED
      record.finishedAt = new Date()
      record.durationMs = record.finishedAt.getTime() - startedAt.getTime()
      logger.warn(
        `[scoring] attempt ${state.input.attemptId} stage ${stage.name} failed with ${code} after ${record.tries} tries: ${failure.message}`
      )
      await this.store.save(state)
      await this.notify(listener, state)
      return { failure, retry: false }
    }
  }

  private recordOf(state: PipelineState, name: StageRecord['name']): StageRecord {
    let record = state.stages.find((item) => item.name === name)
    if (!record) {
      record = { name, status: STAGE_STATUS.PENDING, tries: 0 }
      state.stages.push(record)
    }
    return record
  }

  private async notify(listener: AssessmentListener, state: PipelineState): Promise<void> {
    const stages: StageView[] = state.stages.map(({ name, status }) => ({ name, status }))
    try {
      await listener.onStageChanged({ attemptId: state.input.attemptId, stages })
    } catch (error) {
      logger.warn(`[scoring] listener failed for attempt ${state.input.attemptId}`, error)
    }
  }

  private summarize(state: PipelineState): AttemptResultSummary {
    const transcriptPreview = state.asr?.cleanText ?? ''
    const durationSec = state.asr?.durationSec ?? null
    const judgement = state.judgements[0]

    if (!judgement) {
      return {
        overall: NO_WORDS_BAND,
        fluency: NO_WORDS_BAND,
        pronunciation: NO_WORDS_BAND,
        lexical: NO_WORDS_BAND,
        grammar: NO_WORDS_BAND,
        confidence: NO_WORDS_CONFIDENCE,
        estimated: true,
        scoringVersion: SCORING_VERSION,
        transcriptPreview,
        durationSec
      }
    }

    return {
      overall: judgement.overall ?? null,
      fluency: judgement.fluency?.band ?? null,
      pronunciation: judgement.pronunciation?.band ?? null,
      lexical: judgement.lexical?.band ?? null,
      grammar: judgement.grammar?.band ?? null,
      confidence: judgement.confidence ?? null,
      estimated: Boolean(judgement.estimated),
      scoringVersion: SCORING_VERSION,
      transcriptPreview,
      durationSec
    }
  }
}
