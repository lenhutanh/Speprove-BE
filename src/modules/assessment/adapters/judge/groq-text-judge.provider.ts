import { inject, singleton } from 'tsyringe'
import { ASSESSMENT_TOKENS, EVALUATOR_INFO, JUDGE_PROVIDER } from '../../assessment.constants'
import type { ILLMProvider } from '../llm/llm.provider.interface'
import type { IJudgeProvider, JudgeRawResult, JudgeRequest } from './judge.provider.interface'

@singleton()
export class GroqTextJudgeProvider implements IJudgeProvider {
  public readonly providerName = JUDGE_PROVIDER.GROQ
  public readonly model = EVALUATOR_INFO.model
  public readonly supportsAudio = false

  constructor(@inject(ASSESSMENT_TOKENS.ILLMProvider) private readonly llmProvider: ILLMProvider) {}

  public async evaluate(request: JudgeRequest): Promise<JudgeRawResult> {
    const rawText = await this.llmProvider.complete(request.prompt)
    return {
      rawText,
      provider: this.providerName,
      model: this.model
    }
  }
}
