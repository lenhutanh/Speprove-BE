import type { VocabularyCefr, VocabularyLevel, VocabularyStatus, VocabularyType } from './vocabulary.constants'

export type PublicVocabularyDto = {
  id: string
  questionId: string
  text: string
  type: VocabularyType
  ipaUs?: string
  ipaUk?: string
  meaning: string
  example: string
  level: VocabularyLevel
  cefr?: VocabularyCefr
}

export type VocabularyResponseDto = Omit<PublicVocabularyDto, 'questionId'> & {
  status: VocabularyStatus
  questionIds: string[]
  createdAt?: Date
  updatedAt?: Date
}

export type VocabularyCountDto = {
  questionId: string
  count: number
}

export type LinkVocabularyReportDto = {
  linked: number
  skipped: number
}

export type ImportVocabularyReportDto = LinkVocabularyReportDto & {
  created: number
}
