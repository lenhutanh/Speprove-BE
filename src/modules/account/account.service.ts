import type { AccountType } from '~/modules/account/account.model'
import { Entity } from '~/core/persistence/entity.util'
import { STATUS } from '~/core/persistence/status.constants'
import { FREE_SIGNUP_BALANCE } from './account.constants'
import { GROUP_NAME } from './group/group.constants'
import { delay, inject, singleton } from 'tsyringe'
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
import { CREDIT_LOG_REF_TYPE, LEDGER_NOTE, WalletService } from '~/modules/billing/public'

@singleton()
export class AccountService {
  constructor(
    private readonly groupService: GroupService,
    @inject(TOKENS.IAccountRepository) private readonly accountRepository: IAccountRepository,
    private readonly voiceService: VoiceService,
    private readonly accountMapper: AccountMapper,
    @inject(delay(() => WalletService)) private readonly walletService: WalletService
  ) {}

  public async getById(id: string): Promise<Entity<AccountType>> {
    const account = await this.accountRepository.findById(id, {
      select: '+password',
      populate: {
        path: 'groupId',
        populate: { path: 'permissionIds' }
      }
    })

    if (!account) throw new AppError(ERROR_CODES.NOT_FOUND, 'Account not found')
    return account
  }

  public async createUser(data: any) {
    const group = await this.groupService.findByName(GROUP_NAME.USER)
    const defaultVoice = await this.voiceService.getDefault()

    if (!group) {
      throw new AppError(ERROR_CODES.INTERNAL_SERVER_ERROR, 'Default user group not found')
    }

    const newData = {
      ...data,
      username: data.email.split('@')[0],
      status: STATUS.ACTIVE,
      groupId: group.id,
      selectedVoiceId: defaultVoice.id
    }
    const user = await this.accountRepository.create(newData)

    if (FREE_SIGNUP_BALANCE > 0) {
      await this.walletService.grant({
        userId: user.id,
        points: FREE_SIGNUP_BALANCE,
        refType: CREDIT_LOG_REF_TYPE.MANUAL,
        ...LEDGER_NOTE.signupGift()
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
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Account not found')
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

  public async adjustBalance(userId: string, delta: number) {
    const updated = await this.accountRepository.adjustBalance(userId, delta)
    if (!updated) {
      if (delta < 0) throw new AppError(ERROR_CODES.INSUFFICIENT_BALANCE, 'Insufficient balance')
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Account not found')
    }
    return updated
  }

  public async getBalance(userId: string): Promise<number> {
    const balance = await this.accountRepository.getBalance(userId)
    if (balance === null) throw new AppError(ERROR_CODES.NOT_FOUND, 'Account not found')
    return balance
  }

  public async updatePassword(email: string, password: string) {
    const updated = await this.accountRepository.updateOne({ email }, { password })
    if (!updated) throw new AppError(ERROR_CODES.NOT_FOUND, 'Account not found')
    return updated
  }

  public async updateProfile(userId: string, data: UpdateProfileBodyType) {
    const updated = await this.accountRepository.updateById(userId, data)
    if (!updated) throw new AppError(ERROR_CODES.NOT_FOUND, 'Account not found')
    return this.getMe(userId)
  }

  public async updateSelectedVoice(userId: string, data: UpdateSelectedVoiceBodyType) {
    const voice = await this.voiceService.findActiveById(data.selectedVoiceId)
    const updated = await this.accountRepository.updateById(userId, { selectedVoiceId: voice.id })
    if (!updated) throw new AppError(ERROR_CODES.NOT_FOUND, 'Account not found')
  }
}
