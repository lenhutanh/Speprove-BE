import { registerSessionModule } from './session/session.di'
import { registerAccountProviderModule } from './social-identity/account-provider.di'

export const registerAuthModule = () => {
  registerSessionModule()
  registerAccountProviderModule()
}
