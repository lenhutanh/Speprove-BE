import { singleton } from 'tsyringe'
import { PronunciationAssessmentResult } from '~/modules/assessment/adapters/speech-assessment/pronunciation-assessment.provider.interface'
import { PRONUNCIATION_SOURCE } from './assessment.constants'
import type { EvidencePronunciation, EvidenceWord } from './analysis/attempt-evidence.model'

const cleanWord = (s: string) => s.toLowerCase().replace(/[.,?!]/g, '')

type DisplayTranscript = {
  words: PronunciationAssessmentResult['words']
  transcript: string
}

type PunctuatedToken = {
  normalizedText: string
  punctuationAfter: string
}

@singleton()
export class SpeechMapper {
  buildScoringTranscript(words: PronunciationAssessmentResult['words']): string {
    return this._renderDisplayTranscript(words)
  }

  buildDisplayTranscript(
    words: PronunciationAssessmentResult['words'],
    punctuationSourceTranscript: string
  ): DisplayTranscript {
    const punctuationByIndex = this._alignPunctuation(words, punctuationSourceTranscript)
    const displayWords = words.map((word) => ({
      ...word,
      punctuationAfter: punctuationByIndex.get(word.wordIndex) ?? ''
    }))

    return {
      words: displayWords,
      transcript: this._renderDisplayTranscript(displayWords)
    }
  }

  toEvidenceWords(words: PronunciationAssessmentResult['words']): EvidenceWord[] {
    return words.map((word) => ({
      index: word.wordIndex,
      text: word.word,
      startTime: word.offset,
      endTime: word.offset + word.duration,
      punctuationAfter: word.punctuationAfter ?? ''
    }))
  }

  toEvidencePronunciation(result: PronunciationAssessmentResult): EvidencePronunciation {
    return {
      source: result.source ?? PRONUNCIATION_SOURCE.AZURE,
      ...(result.accentMatched ? { accentMatched: result.accentMatched } : {}),
      ...(result.gopMean !== undefined ? { gopMean: result.gopMean } : {}),
      ...(result.npviVowel !== undefined ? { npviVowel: result.npviVowel } : {}),
      scores: {
        pron: result.pronunciationScore,
        accuracy: result.accuracyScore,
        ...(result.fluencyScore !== undefined ? { fluency: result.fluencyScore } : {}),
        completeness: result.completenessScore,
        ...(result.prosody?.score !== undefined ? { prosody: result.prosody.score } : {})
      },
      words: result.words.map((word) => ({
        wordIndex: word.wordIndex,
        score: word.accuracyScore,
        errorType: word.errorType,
        expectedIpa: word.expectedIpa,
        spokenIpa: word.spokenIpa,
        phonemes: (word.phonemes ?? []).map((phoneme) => ({
          symbol: phoneme.phoneme,
          expectedIpa: phoneme.expectedIpa,
          spokenIpa: phoneme.spokenIpa,
          score: phoneme.accuracyScore,
          ...(phoneme.gop !== undefined ? { gop: phoneme.gop } : {}),
          ...(phoneme.editOp ? { editOp: phoneme.editOp } : {}),
          startTime: phoneme.offset,
          endTime: phoneme.duration == null ? undefined : phoneme.offset + phoneme.duration
        }))
      }))
    }
  }

  private _alignPunctuation(
    words: PronunciationAssessmentResult['words'],
    punctuationSourceTranscript: string
  ): Map<number, string> {
    const sourceTokens = this._tokenizeWithPunctuation(punctuationSourceTranscript)
    const sourceWords = sourceTokens.map((token) => token.normalizedText)
    const assessmentWords = words.map((word) => cleanWord(word.word))
    const alignedSourceIndexes = this._alignTokenIndexes(assessmentWords, sourceWords)
    const punctuationByIndex = new Map<number, string>()

    words.forEach((word, index) => {
      const sourceIndex = alignedSourceIndexes[index]
      if (sourceIndex == null) return

      const punctuationAfter = sourceTokens[sourceIndex]?.punctuationAfter
      if (punctuationAfter) punctuationByIndex.set(word.wordIndex, punctuationAfter)
    })

    return punctuationByIndex
  }

  private _tokenizeWithPunctuation(text: string): PunctuatedToken[] {
    const tokens: PunctuatedToken[] = []
    const matches = text.matchAll(/[a-zA-Z0-9']+|[.,?!;:]+/g)

    for (const match of matches) {
      const value = match[0]

      if (/^[a-zA-Z0-9']+$/.test(value)) {
        tokens.push({
          normalizedText: cleanWord(value),
          punctuationAfter: ''
        })
        continue
      }

      if (tokens.length > 0) {
        const previous = tokens[tokens.length - 1]
        previous.punctuationAfter = `${previous.punctuationAfter}${value}`
      }
    }

    return tokens.filter((token) => token.normalizedText.length > 0)
  }

  private _alignTokenIndexes(assessmentWords: string[], sourceWords: string[]): Array<number | undefined> {
    const dp = Array.from({ length: assessmentWords.length + 1 }, () =>
      new Array<number>(sourceWords.length + 1).fill(0)
    )

    for (let i = assessmentWords.length; i >= 0; i--) dp[i][sourceWords.length] = assessmentWords.length - i
    for (let j = sourceWords.length; j >= 0; j--) dp[assessmentWords.length][j] = sourceWords.length - j

    for (let i = assessmentWords.length - 1; i >= 0; i--) {
      for (let j = sourceWords.length - 1; j >= 0; j--) {
        const substitutionCost = assessmentWords[i] === sourceWords[j] ? 0 : 1
        dp[i][j] = Math.min(substitutionCost + dp[i + 1][j + 1], 1 + dp[i + 1][j], 1 + dp[i][j + 1])
      }
    }

    const alignedSourceIndexes: Array<number | undefined> = []
    let i = 0
    let j = 0

    while (i < assessmentWords.length && j < sourceWords.length) {
      const substitutionCost = assessmentWords[i] === sourceWords[j] ? 0 : 1

      if (dp[i][j] === substitutionCost + dp[i + 1][j + 1]) {
        if (substitutionCost === 0) alignedSourceIndexes[i] = j
        i++
        j++
        continue
      }

      if (dp[i][j] === 1 + dp[i + 1][j]) {
        i++
        continue
      }

      j++
    }

    return alignedSourceIndexes
  }

  private _renderDisplayTranscript(words: PronunciationAssessmentResult['words']): string {
    return words
      .map((word) => `${word.word}${word.punctuationAfter ?? ''}`)
      .join(' ')
      .replace(/\s+([.,?!;:])/g, '$1')
      .replace(/\s+/g, ' ')
      .trim()
  }
}
