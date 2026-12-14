import type { VocabularyLevel, VocabularyStatus, VocabularyType } from './vocabulary.constants'

export type PublicVocabularyDto = {
  id: string
  questionId: string
  text: string
  type: VocabularyType
  ipa?: string
  meaning: string
  example: string
  level: VocabularyLevel
}

export type VocabularyResponseDto = Omit<PublicVocabularyDto, 'questionId'> & {
  status: VocabularyStatus
  questionIds: string[]
  createdAt?: Date
  updatedAt?: Date
}
