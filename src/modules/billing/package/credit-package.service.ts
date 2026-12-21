import { inject, singleton } from 'tsyringe'
import { getActorId } from '~/core/context/request-context'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { logger } from '~/core/logging/logger'
import { isDuplicateKeyError } from '~/core/persistence/database-error.util'
import { Entity } from '~/core/persistence/entity.util'
import { BILLING_TOKENS } from '../billing.constants'
import { CREDIT_PACKAGE_MESSAGES, CREDIT_PACKAGE_STATUS, CreditPackageStatus } from './credit-package.constants'
import { AdminCreditPackageResponseDto, PublicCreditPackageResponseDto } from './credit-package.dto'
import { CreditPackageMapper } from './credit-package.mapper'
import type { CreditPackageType } from './credit-package.model'
import { ICreditPackageRepository } from './credit-package.repository.interface'
import { CreateCreditPackageBodyType, UpdateCreditPackageBodyType } from './credit-package.type'
import { computePoints } from './credit-package.util'
import { assertCanChangeStatus } from './credit-package-status.util'
import { CREDIT_PACKAGE_LIST } from './credit-package.validation'

@singleton()
export class CreditPackageService {
  constructor(
    @inject(BILLING_TOKENS.ICreditPackageRepository)
    private readonly creditPackageRepository: ICreditPackageRepository,
    private readonly creditPackageMapper: CreditPackageMapper
  ) {}

  public async getList(): Promise<PublicCreditPackageResponseDto[]> {
    const packages = await this.creditPackageRepository.listAll(
      CREDIT_PACKAGE_LIST,
      {},
      { status: CREDIT_PACKAGE_STATUS.ACTIVE }
    )
    return this.creditPackageMapper.toPublicList(packages)
  }

  public async listAll(): Promise<AdminCreditPackageResponseDto[]> {
    const packages = await this.creditPackageRepository.listAll(CREDIT_PACKAGE_LIST)
    return packages.map((item) => this.creditPackageMapper.toAdmin(item))
  }

  public async create(data: CreateCreditPackageBodyType): Promise<AdminCreditPackageResponseDto> {
    await this.assertPriceFree(data.amount)
    const created = await this.writeUnique(() =>
      this.creditPackageRepository.create({
        amount: data.amount,
        bonusPercent: data.bonusPercent,
        points: computePoints(data.amount, data.bonusPercent),
        status: CREDIT_PACKAGE_STATUS.DRAFT
      })
    )
    logger.info('[CreditPackage] created', { actorId: getActorId(), id: created.id, amount: data.amount })
    return this.creditPackageMapper.toAdmin(created)
  }

  public async update(id: string, data: UpdateCreditPackageBodyType): Promise<AdminCreditPackageResponseDto> {
    const current = await this.findExisting(id)
    await this.assertPriceFree(data.amount, id)

    const updated = await this.writeUnique(() =>
      this.creditPackageRepository.updateById(id, {
        amount: data.amount,
        bonusPercent: data.bonusPercent,
        points: computePoints(data.amount, data.bonusPercent)
      })
    )
    if (!updated) throw new AppError(ERROR_CODES.NOT_FOUND, CREDIT_PACKAGE_MESSAGES.NOT_FOUND)

    logger.info('[CreditPackage] changed', {
      actorId: getActorId(),
      id,
      fields: (['amount', 'bonusPercent'] as const).filter((field) => current[field] !== data[field])
    })
    return this.creditPackageMapper.toAdmin(updated)
  }

  public async setStatus(id: string, status: CreditPackageStatus): Promise<AdminCreditPackageResponseDto> {
    const current = await this.findExisting(id)
    assertCanChangeStatus(current.status, status)
    if (current.status === status) return this.creditPackageMapper.toAdmin(current)

    const updated = await this.creditPackageRepository.updateOne({ _id: id, status: current.status }, { status })
    if (!updated) throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, CREDIT_PACKAGE_MESSAGES.STATUS_NOT_ALLOWED)

    logger.info('[CreditPackage] status changed', { actorId: getActorId(), id, from: current.status, to: status })
    return this.creditPackageMapper.toAdmin(updated)
  }

  public async deleteDraft(id: string): Promise<void> {
    const deleted = await this.creditPackageRepository.hardDeleteMany({ _id: id, status: CREDIT_PACKAGE_STATUS.DRAFT })
    if (deleted > 0) {
      logger.info('[CreditPackage] draft deleted', { actorId: getActorId(), id })
      return
    }
    await this.findExisting(id)
    throw new AppError(ERROR_CODES.CONFLICT, CREDIT_PACKAGE_MESSAGES.NOT_DRAFT)
  }

  public async getDetails(id: string): Promise<Entity<CreditPackageType>> {
    const creditPackage = await this.findExisting(id)
    if (creditPackage.status !== CREDIT_PACKAGE_STATUS.ACTIVE) {
      throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, CREDIT_PACKAGE_MESSAGES.NOT_ACTIVE)
    }
    return creditPackage
  }

  private async findExisting(id: string): Promise<Entity<CreditPackageType>> {
    const creditPackage = await this.creditPackageRepository.findById(id)
    if (!creditPackage) throw new AppError(ERROR_CODES.NOT_FOUND, CREDIT_PACKAGE_MESSAGES.NOT_FOUND)
    return creditPackage
  }

  private async assertPriceFree(amount: number, ownId?: string): Promise<void> {
    const holder = await this.creditPackageRepository.findOne({ amount })
    if (holder && holder.id !== ownId) {
      throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, CREDIT_PACKAGE_MESSAGES.PRICE_TAKEN)
    }
  }

  private async writeUnique<R>(write: () => Promise<R>): Promise<R> {
    try {
      return await write()
    } catch (error) {
      if (isDuplicateKeyError(error))
        throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, CREDIT_PACKAGE_MESSAGES.PRICE_TAKEN)
      throw error
    }
  }
}
