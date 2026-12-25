import type { CatalogDto, CatalogUnitDto, ContentDifficulty, PartKind } from '~/modules/content/public'
import type { ScoredAnswerDto } from '~/modules/practice/public'
import type {
  PathPrices,
  PathSession,
  PathState,
  PathStep,
  PathTask,
  Schedule,
  WeekState
} from '~/modules/learning-path/learning-path.type'
import type { SessionKind } from '~/modules/learning-path/learning-path.constants'
import { ContentChoice } from '~/modules/learning-path/rules/content-choice.util'
import { newPath } from '~/modules/learning-path/rules/goal.util'

export const TODAY = '2026-12-21' // a Monday
export const NOW = new Date('2026-12-21T09:00:00+07:00')
export const MON_WED_FRI: Schedule = { studyDays: [1, 3, 5], pace: 'NORMAL' }
export const PRICES: PathPrices = { practice: { 1: 5, 2: 20, 3: 10 }, mock: { 1: 40, 2: 20, 3: 50 }, fullTest: 100 }

let counter = 0
export const id = (): string => (++counter).toString(16).padStart(24, '0')

export const unit = (
  part: 1 | 2,
  options: { difficulty?: ContentDifficulty; themeId?: string; questions?: number; words?: number } = {}
): CatalogUnitDto => {
  const { difficulty = 'MEDIUM', themeId = null, questions = 3, words = 4 } = options
  const unitId = id()
  const question = (questionPart: PartKind, questionId = id()) => ({
    questionId,
    linkId: id(),
    part: questionPart,
    content: `Question ${questionId}?`,
    wordCount: words
  })
  const children = Array.from({ length: questions }, () => question(part === 1 ? 1 : 3))
  return {
    id: unitId,
    part,
    name: `Unit ${unitId}`,
    difficulty,
    themeId,
    questions: part === 1 ? children : [question(2, unitId), ...children]
  }
}

export const catalogOf = (...units: CatalogUnitDto[]): CatalogDto => ({
  forecastId: id(),
  forecastSlug: 'q3-2026',
  themes: [],
  units
})

export const fullCatalog = () =>
  catalogOf(...Array.from({ length: 12 }, () => unit(1)), ...Array.from({ length: 24 }, () => unit(2)))

type ChoiceOptions = Partial<ConstructorParameters<typeof ContentChoice>[0]>

export const choiceOf = (catalog: CatalogDto, options: ChoiceOptions = {}) =>
  new ContentChoice({
    catalog,
    practiced: new Map(),
    usedQuestionIds: [],
    themeIds: [],
    stageStartedAt: NOW,
    level: 5.5,
    isExamMonth: false,
    random: () => 0.5,
    ...options
  })

type Bands = Partial<ScoredAnswerDto['summary']>
export const answer = (part: number, bands: number | Bands, overrides: Partial<ScoredAnswerDto> = {}) => {
  const base = typeof bands === 'number' ? bands : 6
  return {
    id: id(),
    questionId: id(),
    part,
    mockTestId: null,
    summary: {
      overall: base,
      fluency: base,
      pronunciation: base,
      lexical: base,
      grammar: base,
      ...(typeof bands === 'number' ? {} : bands)
    },
    isWordless: false,
    submittedAt: NOW,
    ...overrides
  } satisfies ScoredAnswerDto
}

export const task = (overrides: Partial<PathTask> = {}): PathTask => ({
  id: id(),
  type: 'ANSWER',
  part: 1,
  unitId: id(),
  questionId: id(),
  forecastQuestionId: id(),
  forecastSlug: 'q3-2026',
  content: 'Question?',
  wordCount: 0,
  mockType: null,
  attemptId: null,
  mockTestId: null,
  before: null,
  result: null,
  doneAt: null,
  ...overrides
})

export const session = (date: string, tasks: PathTask[], overrides: Partial<PathSession> = {}): PathSession => ({
  id: id(),
  kind: 'PART_1',
  stepId: null,
  number: 1,
  order: 1,
  date,
  minutes: 30,
  builtAt: NOW,
  doneAt: null,
  tasks,
  ...overrides
})

export const week = (sessions: PathSession[], overrides: Partial<WeekState> = {}): WeekState => ({
  kind: 'PATH',
  startDate: TODAY,
  band: 5.5,
  focus: null,
  sessions,
  ...overrides
})

export const pathOf = (overrides: Partial<PathState> = {}): PathState => ({
  ...newPath(MON_WED_FRI, { targetBand: 6.5, examDate: null }, TODAY),
  ...overrides
})

export const stepOf = (plan: SessionKind[], overrides: Partial<PathStep> = {}): PathStep => ({
  id: id(),
  number: 1,
  plan,
  sessionsPlanned: plan.length,
  sessionsDone: 0,
  themes: [],
  focus: { part: null, criterion: null },
  startedAt: NOW,
  scoresFrom: NOW,
  missed: 0,
  sessionsRewarded: false,
  testRewardId: id(),
  miniTestId: null,
  testDoneBy: null,
  ...overrides
})
