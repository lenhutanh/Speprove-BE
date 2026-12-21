import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { CREDIT_PACKAGE_MESSAGES, CREDIT_PACKAGE_STATUS } from './credit-package.constants'
import { CreditPackageMapper } from './credit-package.mapper'
import { ICreditPackageRepository } from './credit-package.repository.interface'
import { CreditPackageService } from './credit-package.service'

const DUPLICATE_KEY = Object.assign(new Error('E11000 duplicate key'), { code: 11000 })

describe('CreditPackageService', () => {
  const repository = {
    findOne: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    updateById: vi.fn()
  }
  const service = new CreditPackageService(repository as unknown as ICreditPackageRepository, new CreditPackageMapper())
  const body = { amount: 30000, bonusPercent: 10 }

  beforeEach(() => {
    vi.resetAllMocks()
    repository.findOne.mockResolvedValue(null)
  })

  it('creates a draft with the credit computed from the price and the bonus', async () => {
    repository.create.mockResolvedValue({ id: 'p1', ...body, points: 330, status: 'DRAFT', updatedAt: new Date() })

    await service.create(body)

    expect(repository.create).toHaveBeenCalledWith({ ...body, points: 330, status: CREDIT_PACKAGE_STATUS.DRAFT })
  })

  it('answers DUPLICATE_ENTRY when the unique index refuses a price that was free at the check', async () => {
    repository.create.mockRejectedValue(DUPLICATE_KEY)

    await expect(service.create(body)).rejects.toMatchObject({
      code: ERROR_CODES.DUPLICATE_ENTRY.code,
      message: CREDIT_PACKAGE_MESSAGES.PRICE_TAKEN
    })
  })

  it('does not hide another database error as a duplicate price', async () => {
    const failure = new Error('connection lost')
    repository.create.mockRejectedValue(failure)

    await expect(service.create(body)).rejects.toBe(failure)
  })

  it('answers DUPLICATE_ENTRY on update when the unique index refuses the new price', async () => {
    repository.findById.mockResolvedValue({ id: 'p1', amount: 50000, bonusPercent: 0, points: 500, status: 'ACTIVE' })
    repository.updateById.mockRejectedValue(DUPLICATE_KEY)

    const error = await service.update('p1', body).catch((e) => e)

    expect(error).toBeInstanceOf(AppError)
    expect(error.code).toBe(ERROR_CODES.DUPLICATE_ENTRY.code)
  })
})
