import Groq from 'groq-sdk'
import { singleton } from 'tsyringe'
import { env } from '~/config/env.config'
import { ResilienceClient } from '~/core/resilience/resilience.client'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'
import { ASSESSMENT_RESILIENCE } from '../../assessment.constants'
import { ILLMProvider } from './llm.provider.interface'

@singleton()
export class GroqLLMProvider implements ILLMProvider {
  private readonly client: Groq
  private readonly resilience: ResilienceClient
  private readonly model = 'openai/gpt-oss-120b'

  constructor(resilienceRegistry: ResilienceRegistry) {
    this.client = new Groq({ apiKey: env.GROQ_API_KEY, timeout: env.AI_TIMEOUT_MS, maxRetries: 0 })
    this.resilience = resilienceRegistry.getOrCreate(ASSESSMENT_RESILIENCE.LLM, { timeoutMs: env.AI_TIMEOUT_MS })
  }

  async complete(prompt: string): Promise<string> {
    const completion = await this.resilience.execute(({ signal }) =>
      this.client.chat.completions.create(
        {
          model: this.model,
          temperature: 0.1,
          max_tokens: 2500,
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: prompt }]
        },
        { signal }
      )
    )
    return completion.choices[0]?.message?.content ?? '{}'
  }
}
