import { AsyncLocalStorage } from 'node:async_hooks'

interface RequestContext {
  requestId: string
  actorId?: string
}

const storage = new AsyncLocalStorage<RequestContext>()

export const runWithRequestId = <T>(requestId: string, fn: () => T): T => storage.run({ requestId }, fn)

export const runOutsideRequest = <T>(fn: () => T): T => storage.exit(fn)

export const getRequestId = (): string | undefined => storage.getStore()?.requestId

export const setActorId = (actorId: string): void => {
  const context = storage.getStore()
  if (context) context.actorId = actorId
}

export const getActorId = (): string | null => storage.getStore()?.actorId ?? null
