import { inject, singleton } from 'tsyringe'
import { logger } from '~/core/logging/logger'
import { AnalysisStore } from './analysis/analysis.store'
import type { Judgement, JudgementCriterion } from './analysis/attempt-analysis.model'
import type { IAttemptAnalysisRepository } from './analysis/attempt-analysis.repository.interface'
import type { IAttemptEvidenceRepository } from './analysis/attempt-evidence.repository.interface'
import type { AssessmentIssue, Evaluation } from './analysis/evaluation.types'
import { computeFluencyMetrics } from './features/fluency-metrics.util'
import type { SpeechFeaturesRecord, TemporalFluencyMetrics } from './features/speech-features.type'
import type {
  AnswerLimitations,
  AssessmentListener,
  AssessmentResultDto,
  AssessmentSubmitInput,
  WordResultDto
} from './assessment.dto'
import { STAGE_STATUS } from './assessment.constants'
import { ScoringJobData } from './jobs/scoring-job.type'
import { ScoringProducer } from './jobs/scoring.producer'
import { classifyFailure, failureMessage, StageRetryError } from './pipeline/classify-failure.util'
import { StageRunner } from './pipeline/stage-runner'
import { ASSESSMENT_TOKENS } from '~/modules/assessment/assessment.constants'

const severityOf = (value: unknown): 'minor' | 'major' => (value === 'minor' || value === 'low' ? 'minor' : 'major')

const toEvaluationCriterion = (criterion: JudgementCriterion | null | undefined) => {
  if (!criterion) return null
  return {
    band: criterion.band,
    confidence: criterion.confidence,
    strengths: criterion.strengths ?? [],
    limitations: criterion.limitations ?? [],
    ...(criterion.issues
      ? {
          issues: criterion.issues.map((issue): AssessmentIssue => ({
            ...issue,
            severity: severityOf((issue as { severity?: unknown }).severity)
          }))
        }
      : {})
  }
}

const toEvaluation = (judgement: Judgement | undefined): Evaluation | undefined => {
  if (!judgement) return undefined
  return {
    fluency: toEvaluationCriterion(judgement.fluency),
    pronunciation: toEvaluationCriterion(judgement.pronunciation),
    lexical: toEvaluationCriterion(judgement.lexical) as Evaluation['lexical'],
    grammar: toEvaluationCriterion(judgement.grammar) as Evaluation['grammar'],
    overall: judgement.overall,
    confidence: judgement.confidence,
    alignmentConfidence: judgement.alignmentConfidence
  }
}

@singleton()
export class AssessmentService {
  private listener: AssessmentListener | null = null

  constructor(
    private readonly store: AnalysisStore,
    private readonly runner: StageRunner,
    private readonly producer: ScoringProducer,
    @inject(ASSESSMENT_TOKENS.IAttemptAnalysisRepository)
    private readonly analysisRepository: IAttemptAnalysisRepository,
    @inject(ASSESSMENT_TOKENS.IAttemptEvidenceRepository)
    private readonly evidenceRepository: IAttemptEvidenceRepository
  ) {}

  public setListener(listener: AssessmentListener): void {
    this.listener = listener
  }

  public async submit(input: AssessmentSubmitInput): Promise<void> {
    const runs = await this.store.startRun(input.attemptId)
    await this.producer.score({ ...input, runs })
  }

  /** Clears the result of an answer that is recorded again. Call it in the transaction that saves the new recording. */
  public async restart(attemptId: string): Promise<void> {
    await this.store.restart(attemptId)
  }

  public async process(data: ScoringJobData): Promise<void> {
    if (!this.listener) throw new Error('No assessment listener is registered')
    const { runs, ...input } = data
    if (!(await this.store.isCurrentRun(input.attemptId, runs))) {
      logger.info(`[scoring] run ${runs} of attempt ${input.attemptId} is out of date and is skipped`)
      return
    }
    try {
      await this.runner.run(input, this.listener)
    } catch (error) {
      if (error instanceof StageRetryError) throw error
      logger.error(`[scoring] attempt ${input.attemptId} stopped by an unexpected error`, error)
      await this.listener.onFailed({
        attemptId: input.attemptId,
        failure: {
          stage: 'SUBMIT',
          code: classifyFailure(error, 'SUBMIT'),
          message: failureMessage(error),
          at: new Date()
        }
      })
    }
  }

  /** Answers whose speech could not be measured are left out. */
  public async getFluencyMetrics(attemptIds: string[]): Promise<Map<string, TemporalFluencyMetrics>> {
    if (attemptIds.length === 0) return new Map()
    const analyses = await this.analysisRepository.findMany(
      { attemptId: { $in: attemptIds } },
      { select: 'attemptId features.fluency', limit: attemptIds.length }
    )
    return new Map(
      analyses.flatMap(({ attemptId, features }) => {
        const { fluency } = features as Partial<SpeechFeaturesRecord>
        return fluency ? [[attemptId, fluency] as const] : []
      })
    )
  }

  /** The first thing to improve that the judge wrote for each criterion of an answer. */
  public async findLimitations(attemptIds: string[]): Promise<Map<string, AnswerLimitations>> {
    if (attemptIds.length === 0) return new Map()
    const analyses = await this.analysisRepository.findMany(
      { attemptId: { $in: attemptIds } },
      { select: 'attemptId judgements', limit: attemptIds.length }
    )
    const firstOf = (criterion?: JudgementCriterion | null) => criterion?.limitations?.[0] ?? null
    return new Map(
      analyses.map(({ attemptId, judgements }) => {
        const [judgement] = judgements ?? []
        return [
          attemptId,
          {
            fluency: firstOf(judgement?.fluency),
            pronunciation: firstOf(judgement?.pronunciation),
            lexical: firstOf(judgement?.lexical),
            grammar: firstOf(judgement?.grammar)
          }
        ]
      })
    )
  }

  public async getResult(attemptId: string): Promise<AssessmentResultDto | null> {
    const [analysis, evidence] = await Promise.all([
      this.analysisRepository.findOne({ attemptId }),
      this.evidenceRepository.findOne({ attemptId })
    ])
    if (!analysis) return null

    const words = evidence?.words ?? []
    const pronunciation = evidence?.pronunciation?.[0]
    const detailByIndex = new Map((pronunciation?.words ?? []).map((word) => [word.wordIndex, word]))
    const hasWords = words.length > 0

    const wordAssessments: WordResultDto[] | undefined = hasWords
      ? words.map((word) => {
          const detail = detailByIndex.get(word.index)
          const phonemes = (detail?.phonemes ?? []).map((phoneme) => ({
            phoneme: phoneme.symbol,
            expectedIpa: phoneme.expectedIpa,
            spokenIpa: phoneme.spokenIpa,
            accuracyScore: phoneme.score
          }))
          return {
            wordIndex: word.index,
            word: word.text,
            accuracyScore: detail?.score,
            errorType: detail?.errorType,
            startTime: word.startTime,
            endTime: word.endTime,
            punctuationAfter: word.punctuationAfter,
            expectedIpa: detail?.expectedIpa,
            spokenIpa: detail?.spokenIpa,
            phonemes: phonemes.length ? phonemes : undefined
          }
        })
      : undefined

    const scores = pronunciation?.scores
    return {
      transcript: analysis.asr?.scoringText || analysis.asr?.cleanText || undefined,
      evaluation: toEvaluation(analysis.judgements[0]),
      fluencyMetrics: hasWords ? computeFluencyMetrics(words, evidence?.pauses ?? []) : undefined,
      pronunciationScores: scores
        ? {
            pronScore: scores.pron,
            accuracyScore: scores.accuracy,
            fluencyScore: scores.fluency,
            completenessScore: scores.completeness,
            prosodyScore: scores.prosody
          }
        : undefined,
      wordAssessments,
      stages: analysis.stages.map(({ name, status }) => ({ name, status: status ?? STAGE_STATUS.PENDING }))
    }
  }
}
