export const cleanVocabularyText = (text: string): string => text.trim().replace(/\s+/g, ' ')

export const normalizeVocabularyText = (text: string): string =>
  cleanVocabularyText(text)
    .toLowerCase()
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2010\u2011]/g, '-')
