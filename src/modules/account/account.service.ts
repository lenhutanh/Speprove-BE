import type { AccountType } from '~/modules/account/account.model'
import { MAX_READ } from '~/core/persistence/base.repository.interface'
import { Entity } from '~/core/persistence/entity.util'
import { ACCOUNT_LIMITS, ACCOUNT_STATUS, FREE_SIGNUP_BALANCE } from './account.constants'
import { GROUP_NAME } from './group/group.constants'
import { delay, inject, singleton } from 'tsyringe'
import { GroupService } from './group/group.service'
import { IAccountRepository } from './account.repository.interface'
import { AppError } from '~/core/errors/app.error'
import { VoiceService } from '../content/voice/voice.service'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { AccountMapper } from './account.mapper'
import { AccountResponseDto, AccountSummaryDto, IntroductionDto, StudyGoalDto } from './account.dto'
import {
  AccountListQuery,
  CreateAccountInput,
  UpdateAccountGroupBodyType,
  UpdateAccountStatusBodyType,
  UpdateProfileBodyType,
  UpdateSelectedVoiceBodyType
} from './account.type'
import { CREDIT_LOG_REF_TYPE, LEDGER_NOTE, WalletService } from '~/modules/billing/public'
import { SESSION_REVOKE_REASON, SessionService } from '~/modules/auth/public'
import { Actor } from '~/core/security/token-payload.type'
import { FILE_PURPOSE, FileService } from '~/modules/file/public'
import { ACCOUNT_TOKENS } from '~/modules/account/account.constants'

@singleton()
export class AccountService {
  constructor(
    private readonly groupService: GroupService,
    @inject(ACCOUNT_TOKENS.IAccountRepository) private readonly accountRepository: IAccountRepository,
    private readonly voiceService: VoiceService,
    private readonly accountMapper: AccountMapper,
    @inject(delay(() => WalletService)) private readonly walletService: WalletService,
    private readonly sessionService: SessionService,
    private readonly fileService: FileService
  ) {}

  public async getList(query: AccountListQuery) {
    const { data, meta } = await this.accountRepository.listWithGroup(query)
    return { data: this.accountMapper.toResponseList(data), meta }
  }

  public async getById(id: string) {
    const account = await this.accountRepository.findByIdWithDetails(id)
    if (!account) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Account not found')
    }

    return this.accountMapper.toResponse(account)
  }

  public async getMe(id: string) {
    const account = await this.accountRepository.findByIdForMe(id)
    if (!account) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Account not found')
    }

    return this.accountMapper.toResponse(account)
  }

  public async create(data: CreateAccountInput): Promise<Entity<AccountType>> {
    const group = await this.groupService.findByName(GROUP_NAME.USER)
    if (!group) {
      throw new AppError(ERROR_CODES.INTERNAL_SERVER_ERROR, 'Default user group not found')
    }

    const defaultVoice = await this.voiceService.getDefault()
    const normalizedName = data.fullName.trim().slice(0, ACCOUNT_LIMITS.FULL_NAME_MAX)

    const user = await this.accountRepository.create({
      email: data.email.toLowerCase().trim(),
      fullName: normalizedName,
      password: data.password ?? null,
      status: ACCOUNT_STATUS.ACTIVE,
      groupId: group.id,
      selectedVoiceId: defaultVoice.id
    })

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

  public async findSummaries(ids: string[]): Promise<Map<string, AccountSummaryDto>> {
    const accounts = await this.accountRepository.findSummaries([...new Set(ids)])
    return new Map(accounts.map(({ id, email, fullName }) => [id, { id, email, fullName }]))
  }

  public async findIdsBySearch(search: string): Promise<string[]> {
    const ids = await this.accountRepository.findIdsBySearch(search, MAX_READ)
    if (ids.length >= MAX_READ) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'Too many accounts match, use a longer search')
    }
    return ids
  }

  /** The accounts that can sign in and hold the permission. */
  public async findStaffIds(permission: string): Promise<string[]> {
    return await this.accountRepository.findStaffIds(await this.groupService.findIdsByPermission(permission))
  }

  /** The accounts among these that can sign in. */
  public async findActiveIds(ids: string[]): Promise<string[]> {
    return await this.accountRepository.findActiveIds(ids)
  }

  public async findByEmail(email: string): Promise<Entity<AccountType> | null> {
    return await this.accountRepository.findByEmail(email)
  }

  public async findAuthAccountByEmail(email: string): Promise<Entity<AccountType> | null> {
    return await this.accountRepository.findAuthByEmail(email)
  }

  public async getAuthAccountById(id: string): Promise<Entity<AccountType>> {
    const account = await this.accountRepository.findAuthById(id)
    if (!account) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Account not found')
    }

    return account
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

  public async updatePassword(userId: string, password: string) {
    const updated = await this.accountRepository.updateById(userId, { password })
    if (!updated) throw new AppError(ERROR_CODES.NOT_FOUND, 'Account not found')
    return updated
  }

  public async updateEmail(userId: string, email: string): Promise<void> {
    const updated = await this.accountRepository.updateById(userId, { email })
    if (!updated) throw new AppError(ERROR_CODES.NOT_FOUND, 'Account not found')
  }

  public async getIntroduction(userId: string): Promise<IntroductionDto> {
    const account = await this.accountRepository.findById(userId, { select: 'bio occupation interests' })
    if (!account) throw new AppError(ERROR_CODES.NOT_FOUND, 'Account not found')
    return this.accountMapper.toIntroduction(account)
  }

  public async updateProfile(userId: string, data: UpdateProfileBodyType) {
    if (data.avatarId) {
      await this.fileService.claimFiles(userId, FILE_PURPOSE.AVATAR, [data.avatarId])
    }

    const previous = await this.accountRepository.updateById(userId, data, { returnPrevious: true })
    if (!previous) throw new AppError(ERROR_CODES.NOT_FOUND, 'Account not found')

    if (data.avatarId !== undefined) {
      const previousAvatarId = previous.avatarId ? String(previous.avatarId) : null
      if (previousAvatarId && previousAvatarId !== data.avatarId) {
        await this.fileService.markDeleted([previousAvatarId])
      }
    }

    return this.getMe(userId)
  }

  public async getGoal(userId: string): Promise<StudyGoalDto> {
    const account = await this.accountRepository.findById(userId, { select: 'targetBand examDate balance' })
    if (!account) throw new AppError(ERROR_CODES.NOT_FOUND, 'Account not found')
    return this.accountMapper.toStudyGoal(account)
  }

  public async updateGoal(userId: string, goal: { targetBand: number; examDate: Date | null }): Promise<StudyGoalDto> {
    const updated = await this.accountRepository.updateById(userId, goal)
    if (!updated) throw new AppError(ERROR_CODES.NOT_FOUND, 'Account not found')
    if (!updated.onboardedAt) await this.accountRepository.updateById(userId, { onboardedAt: new Date() })
    return this.accountMapper.toStudyGoal(updated)
  }

  public async updateSelectedVoice(userId: string, data: UpdateSelectedVoiceBodyType) {
    const voice = await this.voiceService.findActiveById(data.selectedVoiceId)
    const updated = await this.accountRepository.updateById(userId, { selectedVoiceId: voice.id })
    if (!updated) throw new AppError(ERROR_CODES.NOT_FOUND, 'Account not found')
  }

  public async updateStatus(
    actor: Actor,
    targetId: string,
    data: UpdateAccountStatusBodyType
  ): Promise<AccountResponseDto> {
    if (actor.id === targetId) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'Cannot change status of your own account')
    }

    const target = await this.findTargetAccountOrThrow(targetId)
    if (target.isSuperAdmin) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 'Cannot change status of a super admin account')
    }
    await this.ensureCanManage(actor, target)

    await this.accountRepository.updateById(targetId, { status: data.status })
    if (data.status === ACCOUNT_STATUS.LOCKED) {
      await this.sessionService.revokeAndDisconnect(targetId, SESSION_REVOKE_REASON.ACCOUNT_LOCKED)
    }
    return this.getById(targetId)
  }

  public async updateGroup(
    actor: Actor,
    targetId: string,
    data: UpdateAccountGroupBodyType
  ): Promise<AccountResponseDto> {
    if (actor.id === targetId) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'Cannot change group of your own account')
    }

    const target = await this.findTargetAccountOrThrow(targetId)
    if (target.isSuperAdmin) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 'Cannot change group of a super admin account')
    }
    await this.ensureCanManage(actor, target)

    await this.groupService.ensureCanAssign(actor, data.groupId)
    await this.accountRepository.updateById(targetId, { groupId: data.groupId })
    await this.sessionService.revokeAndDisconnect(targetId, SESSION_REVOKE_REASON.GROUP_CHANGED)
    return this.getById(targetId)
  }

  public async remove(actor: Actor, targetId: string): Promise<void> {
    if (actor.id === targetId) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'Cannot delete your own account')
    }

    const target = await this.findTargetAccountOrThrow(targetId)
    if (target.isSuperAdmin) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 'Cannot delete a super admin account')
    }
    await this.ensureCanManage(actor, target)

    await this.accountRepository.softDelete(targetId)
  }

  private async ensureCanManage(actor: Actor, target: Entity<AccountType>): Promise<void> {
    if (!actor.isSuperAdmin && (await this.groupService.isAdminGroup(String(target.groupId)))) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 'Only a super admin can manage a member of the Admin group')
    }
  }

  private async findTargetAccountOrThrow(id: string): Promise<Entity<AccountType>> {
    const account = await this.accountRepository.findById(id)
    if (!account) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Account not found')
    }
    return account
  }
}
