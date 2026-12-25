import { registerForecastQuestionModule } from './forecast-question/forecast-question.di'
import { registerForecastTopicModule } from './forecast-topic/forecast-topic.di'
import { registerForecastModule } from './forecast/forecast.di'
import { registerQuestionModule } from './question/question.di'
import { registerThemeModule } from './theme/theme.di'
import { registerTopicModule } from './topic/topic.di'
import { registerVocabularyModule } from './vocabulary/vocabulary.di'
import { registerVoiceModule } from './voice/voice.di'

export const registerContentModule = () => {
  registerVoiceModule()
  registerQuestionModule()
  registerForecastModule()
  registerThemeModule()
  registerTopicModule()
  registerForecastTopicModule()
  registerForecastQuestionModule()
  registerVocabularyModule()
}
