import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { TOKENS } from '~/core/di/di.constants'
import { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { Account } from '~/modules/account/account.model'
import { IAccountRepository } from '~/modules/account/account.repository.interface'
import { createAccount } from './billing.fixtures'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { ACCOUNT_TOKENS } from '~/modules/account/account.constants'

describe('account balance', () => {
  beforeAll(async () => {
    setupTestContainer()
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(resetMongo)

  it('[AC8] never lets parallel deductions drive the balance below zero', async () => {
    const account = await createAccount(10)
    const repository = container.resolve<IAccountRepository>(ACCOUNT_TOKENS.IAccountRepository)
    const transactionRunner = container.resolve<ITransactionRunner>(TOKENS.ITransactionRunner)

    const results = await Promise.all(
      Array.from({ length: 5 }, () => transactionRunner.run(() => repository.adjustBalance(account._id.toString(), -3)))
    )

    expect(results.filter(Boolean)).toHaveLength(3)
    expect((await Account.findById(account._id))?.balance).toBe(1)
  })
})
