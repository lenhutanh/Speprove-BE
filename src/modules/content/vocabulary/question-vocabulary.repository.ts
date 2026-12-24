import { PipelineStage, Types } from 'mongoose'
import { BaseRepository } from '~/core/persistence/base.repository'
import { QuestionVocabulary, QuestionVocabularyType } from './question-vocabulary.model'
import { IQuestionVocabularyRepository, QuestionVocabularyLink } from './question-vocabulary.repository.interface'
import { VOCABULARY_STATUS } from './vocabulary.constants'

export class QuestionVocabularyRepository
  extends BaseRepository<QuestionVocabularyType>
  implements IQuestionVocabularyRepository
{
  constructor() {
    super(QuestionVocabulary)
  }

  public async findVocabularyIds(questionId: string): Promise<string[]> {
    const ids = await this.model.distinct('vocabularyId', { questionId })
    return ids.map(String)
  }

  public async findQuestionIds(vocabularyIds: string[]): Promise<Map<string, string[]>> {
    const links = await this.model
      .find({ vocabularyId: { $in: vocabularyIds } })
      .select('vocabularyId questionId')
      .lean()

    const byWord = new Map<string, string[]>()
    for (const link of links) {
      const wordId = String(link.vocabularyId)
      byWord.set(wordId, [...(byWord.get(wordId) ?? []), String(link.questionId)])
    }
    return byWord
  }

  public async countByQuestionIds(questionIds: string[]): Promise<Map<string, number>> {
    return await this.countLinks(questionIds)
  }

  public async countActiveByQuestionIds(questionIds: string[]): Promise<Map<string, number>> {
    return await this.countLinks(questionIds, [
      {
        $lookup: {
          from: 'vocabularies',
          localField: 'vocabularyId',
          foreignField: '_id',
          pipeline: [{ $match: { status: VOCABULARY_STATUS.ACTIVE } }, { $project: { _id: 1 } }],
          as: 'active'
        }
      },
      { $match: { active: { $ne: [] } } }
    ])
  }

  private async countLinks(questionIds: string[], where: PipelineStage[] = []): Promise<Map<string, number>> {
    const rows = await this.model.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: { questionId: { $in: questionIds.map((id) => new Types.ObjectId(id)) } } },
      ...where,
      { $group: { _id: '$questionId', count: { $sum: 1 } } }
    ])
    return new Map(rows.map((row) => [String(row._id), row.count]))
  }

  public async addLinks(links: QuestionVocabularyLink[]): Promise<number> {
    const existing = await this.model
      .find({
        vocabularyId: { $in: links.map((link) => link.vocabularyId) },
        questionId: { $in: links.map((link) => link.questionId) }
      })
      .select('vocabularyId questionId')
      .lean()
    const taken = new Set(existing.map((link) => `${link.vocabularyId}:${link.questionId}`))
    const missing = links.filter((link) => !taken.has(`${link.vocabularyId}:${link.questionId}`))
    if (missing.length) {
      await this.bulkWrite(missing.map((link) => ({ insertOne: { document: link as never } })))
    }
    return missing.length
  }

  public async removeLink(link: QuestionVocabularyLink): Promise<boolean> {
    return (await this.hardDeleteMany(link)) > 0
  }

  public async replace(vocabularyId: string, questionIds: string[]): Promise<void> {
    await this.hardDeleteMany({ vocabularyId })
    if (!questionIds.length) return
    await this.bulkWrite(
      questionIds.map((questionId) => ({ insertOne: { document: { vocabularyId, questionId } as never } }))
    )
  }
}
