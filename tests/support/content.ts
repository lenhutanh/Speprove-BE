import { Forecast } from '~/modules/content/forecast/forecast.model'
import { ForecastQuestion } from '~/modules/content/forecast-question/forecast-question.model'
import { ForecastTopic } from '~/modules/content/forecast-topic/forecast-topic.model'
import { PART_KIND, PartKind, QUESTION_STATUS } from '~/modules/content/question/question.constants'
import { Question } from '~/modules/content/question/question.model'
import { normalizeQuestionContent } from '~/modules/content/question/question.util'
import { THEME_STATUS } from '~/modules/content/theme/theme.constants'
import { Theme } from '~/modules/content/theme/theme.model'
import { TOPIC_STATUS } from '~/modules/content/topic/topic.constants'
import { Topic } from '~/modules/content/topic/topic.model'

type UnitOptions = {
  questions?: number
  hidden?: number
  status?: string
  difficulty?: string | null
  themeId?: string
}

let counter = 0

export const createForecast = async (options: { quarter?: number; year?: number; status?: string } = {}) => {
  const { quarter = 1, year = 2026, status = 'PUBLISHED' } = options
  const slug = `q${quarter}-${year}`
  const forecast = await Forecast.create({ name: slug.toUpperCase(), slug, quarter, year, status })
  return { id: String(forecast._id), slug }
}

const addQuestion = async (forecastId: string, part: PartKind, bank: object, link: object, order = 0) => {
  const content = `Question number ${++counter}?`
  const question = await Question.create({
    content,
    normalizedContent: normalizeQuestionContent(content),
    status: QUESTION_STATUS.ACTIVE,
    part,
    ...bank
  })
  const linked = await ForecastQuestion.create({ forecastId, questionId: question._id, part, order, ...link })
  return { questionId: String(question._id), linkId: String(linked._id), content }
}

const addQuestions = async (
  forecastId: string,
  part: PartKind,
  count: { shown: number; hidden: number },
  bank: object,
  link: object
) => {
  const added = []
  for (let order = 0; order < count.shown + count.hidden; order++) {
    const status = order < count.shown ? QUESTION_STATUS.ACTIVE : QUESTION_STATUS.INACTIVE
    added.push(await addQuestion(forecastId, part, { ...bank, status }, link, order))
  }
  return added.slice(0, count.shown)
}

export const addTopic = async (forecastId: string, options: UnitOptions = {}) => {
  const name = `Topic ${++counter}`
  const topic = await Topic.create({
    name,
    slug: `topic-${counter}`,
    status: options.status ?? TOPIC_STATUS.ACTIVE,
    difficulty: options.difficulty,
    themeId: options.themeId
  })
  if (options.difficulty === null) await Topic.collection.updateOne({ _id: topic._id }, { $unset: { difficulty: 1 } })
  const link = await ForecastTopic.create({ forecastId, topicId: topic._id })
  const questions = await addQuestions(
    forecastId,
    PART_KIND.ONE,
    { shown: options.questions ?? 3, hidden: options.hidden ?? 0 },
    { topicId: topic._id },
    { forecastTopicId: link._id }
  )
  return { id: String(topic._id), name, questions }
}

export const addCueCard = async (
  forecastId: string,
  options: Omit<UnitOptions, 'questions'> & { part3?: number } = {}
) => {
  const card = await addQuestion(
    forecastId,
    PART_KIND.TWO,
    {
      category: 'PLACE',
      status: options.status ?? QUESTION_STATUS.ACTIVE,
      difficulty: options.difficulty,
      themeId: options.themeId
    },
    {}
  )
  const questions = await addQuestions(
    forecastId,
    PART_KIND.THREE,
    { shown: options.part3 ?? 4, hidden: options.hidden ?? 0 },
    { parentId: card.questionId },
    { parentId: card.questionId }
  )
  return { id: card.questionId, linkId: card.linkId, name: card.content, questions }
}

export const addTheme = async (slug: string, options: { name?: string; order?: number; status?: string } = {}) => {
  const { name = slug, order = 1, status = THEME_STATUS.ACTIVE } = options
  const theme = await Theme.create({ name, slug, order, status })
  return { id: String(theme._id), name, slug }
}
