import { singleton } from 'tsyringe'
import { ResilienceClient, ResilienceClientOptions } from './resilience.client'

export type ResiliencePolicyConfig = Omit<ResilienceClientOptions, 'serviceName'>

@singleton()
export class ResilienceRegistry {
  private readonly clients = new Map<string, ResilienceClient>()

  public getOrCreate(serviceName: string, options: ResiliencePolicyConfig): ResilienceClient {
    const existing = this.clients.get(serviceName)
    if (existing) return existing

    const client = new ResilienceClient({ serviceName, ...options })
    this.clients.set(serviceName, client)
    return client
  }
}
