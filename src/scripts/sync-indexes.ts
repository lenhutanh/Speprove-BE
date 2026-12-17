import 'reflect-metadata'
import mongoose from 'mongoose'
import { closeDB, connectDB } from '~/config/mongodb.config'

import '~/modules/account/account.model'
import '~/modules/account/group/group.model'
import '~/modules/account/permission-group/permission-group.model'
import '~/modules/account/permission/permission.model'
import '~/modules/assessment/analysis/attempt-analysis.model'
import '~/modules/assessment/analysis/attempt-evidence.model'
import '~/modules/auth/session/session.model'
import '~/modules/auth/social-identity/account-provider.model'
import '~/modules/billing/package/credit-package.model'
import '~/modules/billing/payment/payment.model'
import '~/modules/billing/wallet/credit-log.model'
import '~/modules/content/forecast/forecast.model'
import '~/modules/content/forecast-question/forecast-question.model'
import '~/modules/content/forecast-topic/forecast-topic.model'
import '~/modules/content/question/question.model'
import '~/modules/content/topic/topic.model'
import '~/modules/content/vocabulary/question-vocabulary.model'
import '~/modules/content/vocabulary/vocabulary.model'
import '~/modules/content/voice/voice.model'
import '~/modules/file/file.model'
import '~/modules/notification/device-token/device-token.model'
import '~/modules/notification/notification.model'
import '~/modules/practice/attempt/attempt.model'
import '~/modules/practice/mock-test/mock-test.model'
import '~/modules/tts/generated-audio.model'
import '~/modules/voice-room/voice-room.model'

const syncIndexes = async (): Promise<void> => {
  await connectDB()
  const models = Object.values(mongoose.models)
  let failed = 0

  for (const model of models) {
    try {
      const dropped = await model.syncIndexes()
      const note = dropped.length > 0 ? `dropped: ${dropped.join(', ')}` : 'in sync'
      console.log(`[db:sync-indexes] ${model.modelName}: ${note}`)
    } catch (error) {
      failed += 1
      console.error(`[db:sync-indexes] ${model.modelName}: failed`, error)
    }
  }

  await closeDB()
  if (failed > 0) process.exit(1)
}

void syncIndexes()
