import { container } from 'tsyringe'
import { TOPIC_TOKENS } from './topic.constants'
import { TopicRepository } from './topic.repository'

export const registerTopicModule = () => {
  container.registerSingleton(TOPIC_TOKENS.ITopicRepository, TopicRepository)
}
