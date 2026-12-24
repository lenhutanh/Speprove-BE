import { container } from 'tsyringe'
import { env } from '~/config/env.config'
import { AnalyzerAudioAnalysisProvider } from './adapters/audio-analysis/analyzer-audio-analysis.provider'
import { FileAudioUrlProvider } from './adapters/audio-url/file-audio-url.provider'
import { GeminiAudioJudgeProvider } from './adapters/judge/gemini-audio-judge.provider'
import { GroqTextJudgeProvider } from './adapters/judge/groq-text-judge.provider'
import { GroqLLMProvider } from './adapters/llm/groq-llm.provider'
import { AzurePronunciationAssessmentProvider } from './adapters/speech-assessment/azure-pronunciation-assessment.provider'
import { GopPronunciationAssessmentProvider } from './adapters/speech-assessment/gop-pronunciation-assessment.provider'
import { GroqSTTProvider } from './adapters/stt/groq-stt.provider'
import { AttemptAnalysisRepository } from './analysis/attempt-analysis.repository'
import { AttemptEvidenceRepository } from './analysis/attempt-evidence.repository'
import { ASSESSMENT_TOKENS, JUDGE_PROVIDER, PRONUNCIATION_PROVIDER } from './assessment.constants'

export const registerAssessmentModule = () => {
  container.registerSingleton(ASSESSMENT_TOKENS.ISTTProvider, GroqSTTProvider)
  container.registerSingleton(ASSESSMENT_TOKENS.ILLMProvider, GroqLLMProvider)
  if (env.SCORING.JUDGE_PROVIDER === JUDGE_PROVIDER.GEMINI) {
    container.registerSingleton(ASSESSMENT_TOKENS.IJudgeProvider, GeminiAudioJudgeProvider)
  } else {
    container.registerSingleton(ASSESSMENT_TOKENS.IJudgeProvider, GroqTextJudgeProvider)
  }
  container.registerSingleton(ASSESSMENT_TOKENS.IAudioUrlProvider, FileAudioUrlProvider)
  container.registerSingleton(ASSESSMENT_TOKENS.IAudioAnalysisProvider, AnalyzerAudioAnalysisProvider)
  if (env.SCORING.PRONUNCIATION_PROVIDER === PRONUNCIATION_PROVIDER.GOP) {
    container.registerSingleton(ASSESSMENT_TOKENS.IPronunciationAssessmentProvider, GopPronunciationAssessmentProvider)
  } else {
    container.registerSingleton(
      ASSESSMENT_TOKENS.IPronunciationAssessmentProvider,
      AzurePronunciationAssessmentProvider
    )
  }
  container.registerSingleton(ASSESSMENT_TOKENS.IAttemptAnalysisRepository, AttemptAnalysisRepository)
  container.registerSingleton(ASSESSMENT_TOKENS.IAttemptEvidenceRepository, AttemptEvidenceRepository)
}
