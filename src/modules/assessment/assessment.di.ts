import { container } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { FileAudioUrlProvider } from './adapters/audio-url/file-audio-url.provider'
import { GroqLLMProvider } from './adapters/llm/groq-llm.provider'
import { GroqSTTProvider } from './adapters/stt/groq-stt.provider'
import { AttemptAnalysisRepository } from './analysis/attempt-analysis.repository'
import { AttemptEvidenceRepository } from './analysis/attempt-evidence.repository'

export const registerAssessmentModule = () => {
  container.registerSingleton(TOKENS.ISTTProvider, GroqSTTProvider)
  container.registerSingleton(TOKENS.ILLMProvider, GroqLLMProvider)
  container.registerSingleton(TOKENS.IAudioUrlProvider, FileAudioUrlProvider)
  container.registerSingleton(TOKENS.IAttemptAnalysisRepository, AttemptAnalysisRepository)
  container.registerSingleton(TOKENS.IAttemptEvidenceRepository, AttemptEvidenceRepository)
}
