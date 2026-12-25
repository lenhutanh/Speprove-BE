import { inject, singleton } from 'tsyringe'
import { SCORING_VERSION, STAGE, STAGE_STATUS } from '../assessment.constants'
import type { AssessmentSubmitInput } from '../assessment.dto'
import type { PipelineState } from '../pipeline/pipeline-state'
import type { StageRecord } from './attempt-analysis.model'
import type { IAttemptAnalysisRepository } from './attempt-analysis.repository.interface'
import type { IAttemptEvidenceRepository } from './attempt-evidence.repository.interface'
import { ASSESSMENT_TOKENS } from '~/modules/assessment/assessment.constants'

const freshStages = (): StageRecord[] =>
  Object.values(STAGE).map((name) => ({ name, status: STAGE_STATUS.PENDING, tries: 0 }))

@singleton()
export class AnalysisStore {
  constructor(
    @inject(ASSESSMENT_TOKENS.IAttemptAnalysisRepository)
    private readonly analysisRepository: IAttemptAnalysisRepository,
    @inject(ASSESSMENT_TOKENS.IAttemptEvidenceRepository)
    private readonly evidenceRepository: IAttemptEvidenceRepository
  ) {}

  public async load(input: AssessmentSubmitInput): Promise<PipelineState> {
    const [analysis, evidence] = await Promise.all([
      this.analysisRepository.findOne({ attemptId: input.attemptId }),
      this.evidenceRepository.findOne({ attemptId: input.attemptId })
    ])

    return {
      input,
      stages: analysis?.stages?.length ? analysis.stages : freshStages(),
      asr: analysis?.asr ?? null,
      words: evidence?.words ?? [],
      pronunciation: evidence?.pronunciation ?? [],
      pauses: evidence?.pauses ?? [],
      audioDurationSec: evidence?.audioDurationSec,
      features:
        analysis?.features && 'featureVersion' in analysis.features
          ? (analysis.features as PipelineState['features'])
          : null,
      judgements: analysis?.judgements ?? [],
      versions: { pipeline: SCORING_VERSION, ...(analysis?.versions ?? {}) }
    }
  }

  public async save(state: PipelineState): Promise<void> {
    const { attemptId } = state.input
    await Promise.all([
      this.analysisRepository.updateOne(
        { attemptId },
        {
          $set: {
            attemptId,
            stages: state.stages,
            asr: state.asr,
            features: state.features ?? {},
            judgements: state.judgements,
            versions: state.versions
          },
          $setOnInsert: { runs: 0 }
        },
        { upsert: true }
      ),
      state.words.length || state.pronunciation.length
        ? this.evidenceRepository.updateOne(
            { attemptId },
            {
              $set: {
                attemptId,
                words: state.words,
                pronunciation: state.pronunciation,
                pauses: state.pauses,
                audioDurationSec: state.audioDurationSec
              }
            },
            { upsert: true }
          )
        : Promise.resolve(null)
    ])
  }

  /** Forgets everything about an answer that is recorded again. The next run has a new number, so it gets its own job. */
  public async restart(attemptId: string): Promise<void> {
    await this.analysisRepository.updateOne(
      { attemptId },
      {
        $set: { attemptId, stages: freshStages(), asr: null, features: {}, judgements: [], versions: {} },
        $inc: { runs: 1 }
      },
      { upsert: true }
    )
    await this.evidenceRepository.hardDeleteMany({ attemptId })
  }

  /** False for a job of an answer that was recorded again after the job was queued. */
  public async isCurrentRun(attemptId: string, runs: number): Promise<boolean> {
    const analysis = await this.analysisRepository.findOne({ attemptId })
    return !analysis || analysis.runs === runs
  }

  public async startRun(attemptId: string): Promise<number> {
    const analysis = await this.analysisRepository.findOne({ attemptId })
    if (!analysis) {
      await this.analysisRepository.updateOne(
        { attemptId },
        { $setOnInsert: { attemptId, runs: 0, stages: freshStages() } },
        { upsert: true }
      )
      return 0
    }

    const failed = analysis.stages.some((stage) => stage.status === STAGE_STATUS.FAILED)
    if (!failed) return analysis.runs

    const stages = analysis.stages.map((stage) =>
      stage.status === STAGE_STATUS.FAILED ? { ...stage, status: STAGE_STATUS.PENDING, errorCode: undefined } : stage
    )
    const updated = await this.analysisRepository.updateOne({ attemptId }, { $set: { stages }, $inc: { runs: 1 } })
    return updated?.runs ?? analysis.runs + 1
  }
}
