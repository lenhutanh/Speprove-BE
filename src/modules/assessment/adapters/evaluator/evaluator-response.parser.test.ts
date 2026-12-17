import { describe, expect, it } from 'vitest'
import { EvaluatorResponseParser } from './evaluator-response.parser'
import { RuleBasedScorer } from './rule-based-scorer.service'
import type { EvaluateInput } from './llm-evaluator.service'

const parser = new EvaluatorResponseParser(new RuleBasedScorer())

const word = (wordIndex: number, text: string) => ({ wordIndex, word: text, offset: wordIndex, duration: 0.5 })

const input = {
  transcript: 'I am agree with you',
  question: 'Do you like music?',
  part: 1,
  speechAnalysis: { pronunciationCandidates: { scores: { accuracyScore: 85, pronScore: 80, prosodyScore: 70 } } },
  assessmentWords: [word(0, 'I'), word(1, 'am'), word(2, 'agree'), word(3, 'with'), word(4, 'you')]
} as unknown as EvaluateInput

const validRaw = JSON.stringify({
  fluency: { band: 6, confidence: 0.8, strengths: ['Nói ổn định'], limitations: [] },
  lexical: {
    band: 7,
    confidence: 0.7,
    strengths: [],
    limitations: ['Lặp từ'],
    issues: [{ spanText: 'agree with', suggestion: 'agree with', reason: 'Giải thích', severity: 'minor' }]
  },
  grammar: {
    band: 5,
    confidence: 0.6,
    strengths: [],
    limitations: [],
    issues: [{ spanText: 'am agree', suggestion: 'agree', reason: 'Lỗi động từ', severity: 'major' }]
  }
})

describe('EvaluatorResponseParser.parse', () => {
  it('[AC12] builds the four criteria, the overall band and the average confidence from a valid answer', () => {
    const { evaluation, isValid, warnings } = parser.parse(validRaw, input)

    expect(isValid).toBe(true)
    expect(warnings).toEqual([])
    expect(evaluation.fluency).toMatchObject({ band: 6, confidence: 0.8, strengths: ['Nói ổn định'], limitations: [] })
    expect(evaluation.pronunciation).toEqual({ band: 7, confidence: 0.89 })
    expect(evaluation.lexical?.band).toBe(7)
    expect(evaluation.grammar?.band).toBe(5)
    expect(evaluation.overall).toBe(6.5)
    expect(evaluation.confidence).toBe(0.75)
  })

  it('[AC12] aligns an issue to the word indexes of the exact span with confidence 0.95', () => {
    const { evaluation } = parser.parse(validRaw, input)

    expect(evaluation.grammar?.issues?.[0]).toMatchObject({
      spanText: 'am agree',
      startWordIndex: 1,
      endWordIndex: 2,
      alignmentStatus: 'aligned',
      alignmentConfidence: 0.95
    })
    expect(evaluation.lexical?.issues?.[0]).toMatchObject({ startWordIndex: 2, endWordIndex: 3 })
    expect(evaluation.alignmentConfidence).toBe(0.95)
  })

  it('[AC12] accepts the JSON wrapped in a markdown fence and in surrounding text', () => {
    const fenced = parser.parse('```json\n' + validRaw + '\n```', input)
    const surrounded = parser.parse('Here is the result: ' + validRaw + ' Thanks.', input)

    expect(fenced.isValid).toBe(true)
    expect(surrounded.isValid).toBe(true)
    expect(fenced.evaluation.overall).toBe(6.5)
  })

  it('[AC12] marks the output invalid and lists a warning per missing band when the text is not JSON', () => {
    const { evaluation, isValid, warnings } = parser.parse('not json', input)

    expect(isValid).toBe(false)
    expect(warnings).toEqual([
      'LLM_EVALUATOR_INVALID_JSON',
      'LLM_EVALUATOR_MISSING_FLUENCY_BAND',
      'LLM_EVALUATOR_MISSING_LEXICAL_BAND',
      'LLM_EVALUATOR_MISSING_GRAMMAR_BAND'
    ])
    expect(evaluation.pronunciation?.band).toBe(7)
    expect(evaluation.overall).toBeNull()
  })

  it('[AC12] rounds a criterion band to an integer between 1 and 9', () => {
    const raw = JSON.stringify({
      fluency: { band: 6.6, confidence: 0.5 },
      lexical: { band: 12, confidence: 0.5 },
      grammar: { band: 0, confidence: 0.5 }
    })

    const { evaluation } = parser.parse(raw, input)

    expect([evaluation.fluency?.band, evaluation.lexical?.band, evaluation.grammar?.band]).toEqual([7, 9, 1])
  })

  it('[AC12] keeps at most 4 lexical issues and drops an issue without a reason', () => {
    const issue = (reason?: string) => ({ spanText: 'you', suggestion: 'you', reason, severity: 'minor' })
    const raw = JSON.stringify({
      fluency: { band: 6, confidence: 0.5 },
      lexical: {
        band: 6,
        confidence: 0.5,
        issues: [issue('a'), issue(), issue('b'), issue('c'), issue('d'), issue('e')]
      },
      grammar: { band: 6, confidence: 0.5 }
    })

    const { evaluation } = parser.parse(raw, input)

    expect(evaluation.lexical?.issues?.map((item) => item.reason)).toEqual(['a', 'b', 'c'])
  })

  it('[AC12] treats a severity that is not minor or major as major', () => {
    const raw = JSON.stringify({
      fluency: { band: 6, confidence: 0.5 },
      lexical: { band: 6, confidence: 0.5 },
      grammar: {
        band: 6,
        confidence: 0.5,
        issues: [{ spanText: 'you', suggestion: 'you', reason: 'x', severity: 'medium' }]
      }
    })

    const { evaluation } = parser.parse(raw, input)

    expect(evaluation.grammar?.issues?.[0].severity).toBe('major')
  })
})
