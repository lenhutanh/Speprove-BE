import { inject, singleton } from 'tsyringe'
import { ILLMProvider } from '../llm/llm.provider.interface'
import type { AssessmentWord, Evaluation, SpeechAnalysis } from '../../analysis/evaluation.types'

import { EvaluatorPromptBuilder } from './evaluator-prompt.builder'
import { EvaluatorResponseParser } from './evaluator-response.parser'
import { ASSESSMENT_TOKENS } from '~/modules/assessment/assessment.constants'
export type EvaluateInput = {
  transcript: string
  question: string
  part: number
  speechAnalysis: SpeechAnalysis
  assessmentWords?: AssessmentWord[]
}

export type EvaluatorOutput = {
  evaluation: Evaluation
  warnings: string[]
  isValid: boolean
}

@singleton()
export class LLMEvaluator {
  constructor(
    @inject(ASSESSMENT_TOKENS.ILLMProvider) private readonly llmProvider: ILLMProvider,
    private readonly promptBuilder: EvaluatorPromptBuilder,
    private readonly responseParser: EvaluatorResponseParser
  ) {}

  public async evaluate(input: EvaluateInput): Promise<EvaluatorOutput> {
    const prompt = this.promptBuilder.build(input)
    const raw = await this.llmProvider.complete(prompt)
    return this.responseParser.parse(raw, input)
  }
}
