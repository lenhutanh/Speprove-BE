import { env } from '~/config/env.config'

export function buildPublicFileUrl(storageKey: string): string {
  return `${env.STORAGE.PUBLIC_BASE_URL}/${storageKey}`
}
