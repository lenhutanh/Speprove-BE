import { StatusCodes } from 'http-status-codes'
import type { AccountType } from '~/modules/account/account.model'
import { Entity } from '~/core/persistence/entity.util'
import { STATUS } from '~/core/persistence/status.constants'
import { FREE_SIGNUP_BALANCE } from './account.constants'
import { GROUP_NAME } from './group/group.constants'
import { inject, singleton } from 'tsyringe'
import { GroupService } from './group/group.service'
import { TOKENS } from '~/core/di/di.constants'
import { IAccountRepository } from './account.repository.interface'
import { AppError } from '~/core/errors/app.error'
import { VoiceService } from '../content/voice/voice.service'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { AccountMapper } from './account.mapper'
import { UpdateProfileBodyType } from '../auth/auth.type'
import { AccountListQuery, UpdateSelectedVoiceBodyType } from './account.type'
import { ACCOUNT_LIST } from './account.validation'
import { CreditLogService } from '~/modules/billing/wallet/credit-log.service'
import { CREDIT_LOG_REF_TYPE, CREDIT_LOG_TYPE } from '~/modules/billing/wallet/credit-log.constants'

@singleton()
export class AccountService {
  constructor(
    private readonly groupService: GroupService,
    @inject(TOKENS.IAccountRepository) private readonly accountRepository: IAccountRepository,
    private readonly voiceService: VoiceService,
    private readonly accountMapper: AccountMapper,
    private readonly creditLogService: CreditLogService
  ) {}

  public async getById(id: string): Promise<Entity<AccountType>> {
    const account = await this.accountRepository.findById(id, {
      select: '+password',
      populate: {
        path: 'groupId',
        populate: { path: 'permissionIds' }
      }
    })

    if (!account) throw new AppError('Account not found', StatusCodes.NOT_FOUND)
    return account
  }

  public async createUser(data: any) {
    const group = await this.groupService.findByName(GROUP_NAME.USER)
    const defaultVoice = await this.voiceService.getDefault()

    if (!group) {
      throw new AppError('Default user group not found', StatusCodes.INTERNAL_SERVER_ERROR)
    }

    const newData = {
      ...data,
      username: data.email.split('@')[0],
      status: STATUS.ACTIVE,
      groupId: group.id,
      selectedVoiceId: defaultVoice.id,
      balance: FREE_SIGNUP_BALANCE
    }
    const user = await this.accountRepository.create(newData)

    if (FREE_SIGNUP_BALANCE > 0) {
      await this.creditLogService.create({
        userId: user.id,
        type: CREDIT_LOG_TYPE.PLUS,
        amount: FREE_SIGNUP_BALANCE,
        description: 'Quà tặng thành viên mới',
        descriptionKey: 'credit_log.signup_gift',
        refType: CREDIT_LOG_REF_TYPE.MANUAL,
        balanceBefore: 0,
        balanceAfter: FREE_SIGNUP_BALANCE
      })
    }

    return user
  }

  public async getList(query: AccountListQuery) {
    const { data, meta } = await this.accountRepository.list(
      ACCOUNT_LIST,
      query,
      {},
      {
        path: 'groupId',
        select: 'name description kind permissionIds'
      }
    )
    return { data: this.accountMapper.toResponseList(data), meta }
  }

  public async getMe(id: string) {
    const account = await this.accountRepository.getAccountWithPermissions(id)

    if (!account) {
      throw new AppError('Account not found', StatusCodes.NOT_FOUND)
    }

    return this.accountMapper.toResponse(account)
  }

  public async findByEmail(email: string): Promise<Entity<AccountType> | null> {
    return await this.accountRepository.findByEmail(email)
  }

  public async findByEmailForLogin(email: string): Promise<Entity<AccountType> | null> {
    return await this.accountRepository.findByEmailForLogin(email)
  }

  public async findByEmailForToken(email: string): Promise<Entity<AccountType> | null> {
    return await this.accountRepository.findByEmailForToken(email)
  }

  public async addBalance(userId: string, amount: number) {
    const updated = await this.accountRepository.addBalance(userId, amount)
    if (!updated) throw new AppError('Account not found', StatusCodes.NOT_FOUND, ERROR_CODES.NOT_FOUND)
    return updated
  }

  public async deductBalance(userId: string, amount: number) {
    const updated = await this.accountRepository.deductBalance(userId, amount)
    if (!updated) throw new AppError('Insufficient balance', StatusCodes.BAD_REQUEST, ERROR_CODES.INSUFFICIENT_BALANCE)
    return updated
  }

  public async updatePassword(email: string, password: string) {
    const updated = await this.accountRepository.updateOne({ email }, { password })
    if (!updated) throw new AppError('Account not found', StatusCodes.NOT_FOUND, ERROR_CODES.NOT_FOUND)
    return updated
  }

  public async updateProfile(userId: string, data: UpdateProfileBodyType) {
    const updated = await this.accountRepository.updateById(userId, data)
    if (!updated) throw new AppError('Account not found', StatusCodes.NOT_FOUND, ERROR_CODES.NOT_FOUND)
    return this.getMe(userId)
  }

  public async updateSelectedVoice(userId: string, data: UpdateSelectedVoiceBodyType) {
    const voice = await this.voiceService.findActiveById(data.selectedVoiceId)
    const updated = await this.accountRepository.updateById(userId, { selectedVoiceId: voice.id })
    if (!updated) throw new AppError('Account not found', StatusCodes.NOT_FOUND, ERROR_CODES.NOT_FOUND)
  }
}
