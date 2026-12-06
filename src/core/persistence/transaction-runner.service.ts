import { AsyncLocalStorage } from 'node:async_hooks'
import mongoose from 'mongoose'
import { singleton } from 'tsyringe'
import { ITransactionRunner } from './transaction-runner.service.interface'

@singleton()
export class TransactionRunner implements ITransactionRunner {
  private readonly insideTransaction = new AsyncLocalStorage<true>()

  public async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.insideTransaction.getStore()) {
      return work()
    }

    if (!mongoose.get('transactionAsyncLocalStorage')) {
      throw new Error(
        'Enable transactionAsyncLocalStorage before connecting, or queries will run outside the transaction'
      )
    }

    return mongoose.connection.transaction(() => this.insideTransaction.run(true, work))
  }
}
