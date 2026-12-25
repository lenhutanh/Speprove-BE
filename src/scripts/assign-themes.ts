import 'reflect-metadata'
import { readFile } from 'node:fs/promises'
import mongoose from 'mongoose'
import { z } from 'zod'
import { closeDB, connectDB } from '~/config/mongodb.config'
import { duplicateIndexes } from '~/core/utils/validators.util'
import { CONTENT_DIFFICULTY, ContentDifficulty } from '~/modules/content/content-difficulty.constants'
import { PART_KIND } from '~/modules/content/question/question.constants'
import { Part2Question } from '~/modules/content/question/question.model'
import { normalizeQuestionContent } from '~/modules/content/question/question.util'
import { generateSlug } from '~/modules/content/slugify.util'
import { Theme } from '~/modules/content/theme/theme.model'
import { Topic } from '~/modules/content/topic/topic.model'

const uniqueBy = <T>(keyOf: (item: T) => string) =>
  [
    (items: T[]) => duplicateIndexes(items.map(keyOf), (key) => key).length === 0,
    'The same item appears twice'
  ] as const

const assignment = { theme: z.string().min(1), difficulty: z.enum(CONTENT_DIFFICULTY) }

const fileSchema = z.object({
  topics: z
    .array(z.object({ name: z.string().min(1), ...assignment }))
    .refine(...uniqueBy<{ name: string }>((topic) => generateSlug(topic.name))),
  cueCards: z
    .array(z.object({ content: z.string().min(1), ...assignment }))
    .refine(...uniqueBy<{ content: string }>((card) => normalizeQuestionContent(card.content)))
})

type Target = { label: string; key: string; themeId: string; difficulty: ContentDifficulty }
type Stored = { _id: mongoose.Types.ObjectId; label: string; key: string; themeId?: unknown; difficulty?: string }
type Report = { changed: string[]; unchanged: number; missing: string[] }

const compare = (targets: Target[], stored: Stored[]) => {
  const storedByKey = new Map(stored.map((item) => [item.key, item]))
  const report: Report = { changed: [], unchanged: 0, missing: [] }
  const updates: { _id: mongoose.Types.ObjectId; themeId: mongoose.Types.ObjectId; difficulty: ContentDifficulty }[] =
    []
  for (const { key, label, themeId, difficulty } of targets) {
    const item = storedByKey.get(key)
    if (!item) report.missing.push(label)
    else if (String(item.themeId) === themeId && item.difficulty === difficulty) report.unchanged += 1
    else {
      report.changed.push(item.label)
      updates.push({ _id: item._id, themeId: new mongoose.Types.ObjectId(themeId), difficulty })
    }
  }
  return { report, updates }
}

const toWrites = (updates: ReturnType<typeof compare>['updates']) =>
  updates.map(({ _id, ...fields }) => ({ updateOne: { filter: { _id }, update: { $set: fields } } }))

/** Sets the theme and the difficulty of topics and cue cards that exist, from the file the owner reviewed. */
export const assignThemes = async (
  input: unknown,
  { apply }: { apply: boolean }
): Promise<{ topics: Report; cueCards: Report }> => {
  const { topics, cueCards } = fileSchema.parse(input)

  const themes = await Theme.find().lean<{ _id: unknown; slug: string }[]>()
  const themeIds = new Map(themes.map((theme) => [theme.slug, String(theme._id)]))
  const unknown = [...topics, ...cueCards].filter((item) => !themeIds.has(item.theme)).map((item) => item.theme)
  if (unknown.length > 0) throw new Error(`Unknown theme: ${[...new Set(unknown)].join(', ')}`)
  const themeIdOf = (slug: string) => themeIds.get(slug) as string

  const topicTargets = topics.map(({ name, theme, difficulty }) => ({
    label: name,
    key: generateSlug(name),
    themeId: themeIdOf(theme),
    difficulty
  }))
  const cardTargets = cueCards.map(({ content, theme, difficulty }) => ({
    label: content,
    key: normalizeQuestionContent(content),
    themeId: themeIdOf(theme),
    difficulty
  }))

  const [storedTopics, storedCards] = await Promise.all([
    Topic.find({ slug: { $in: topicTargets.map((target) => target.key) } }).lean(),
    Part2Question.find({
      part: PART_KIND.TWO,
      normalizedContent: { $in: cardTargets.map((target) => target.key) }
    }).lean()
  ])
  const topicChanges = compare(
    topicTargets,
    storedTopics.map((topic) => ({ ...topic, label: topic.name, key: topic.slug }))
  )
  const cardChanges = compare(
    cardTargets,
    storedCards.map((card) => ({ ...card, label: card.content, key: card.normalizedContent }))
  )

  if (apply) {
    if (topicChanges.updates.length > 0) await Topic.bulkWrite(toWrites(topicChanges.updates))
    if (cardChanges.updates.length > 0) await Part2Question.bulkWrite(toWrites(cardChanges.updates))
  }
  return { topics: topicChanges.report, cueCards: cardChanges.report }
}

const printReport = (kind: string, { changed, unchanged, missing }: Report, apply: boolean): void => {
  console.log(
    `[assign-themes] ${kind}: ${changed.length} ${apply ? 'changed' : 'to change'}, ` +
      `${unchanged} already right, ${missing.length} not found`
  )
  for (const label of missing) console.log(`[assign-themes]   not found: ${label}`)
}

const runCli = async (): Promise<void> => {
  const args = process.argv.slice(2)
  const apply = args.includes('--apply')
  const path = args.find((arg) => !arg.startsWith('--'))
  if (!path) throw new Error('Name the file: pnpm db:assign-themes <file> [--apply]')
  const input: unknown = JSON.parse(await readFile(path, 'utf8'))

  await connectDB()
  try {
    const report = await assignThemes(input, { apply })
    console.log(`[assign-themes] Database: ${mongoose.connection.name}`)
    printReport('Topics', report.topics, apply)
    printReport('Cue cards', report.cueCards, apply)
    if (!apply) console.log('[assign-themes] Nothing was written. Run again with --apply to write.')
  } finally {
    await closeDB()
  }
}

if (require.main === module) {
  runCli().catch((error: unknown) => {
    console.error('[assign-themes] Failed:', error)
    process.exit(1)
  })
}
