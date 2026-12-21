import { describe, expect, it } from 'vitest'
import { CREDIT_PACKAGE_STATUS, CreditPackageStatus } from './credit-package.constants'
import { assertCanChangeStatus } from './credit-package-status.util'

const { DRAFT, ACTIVE, INACTIVE } = CREDIT_PACKAGE_STATUS

describe('assertCanChangeStatus', () => {
  it.each<[CreditPackageStatus, CreditPackageStatus]>([
    [DRAFT, ACTIVE],
    [ACTIVE, INACTIVE],
    [INACTIVE, ACTIVE]
  ])('allows %s to %s', (from, to) => {
    expect(() => assertCanChangeStatus(from, to)).not.toThrow()
  })

  it.each<CreditPackageStatus>([DRAFT, ACTIVE, INACTIVE])('lets %s stay as it is', (status) => {
    expect(() => assertCanChangeStatus(status, status)).not.toThrow()
  })

  it.each<[CreditPackageStatus, CreditPackageStatus]>([
    [DRAFT, INACTIVE],
    [ACTIVE, DRAFT],
    [INACTIVE, DRAFT]
  ])('refuses %s to %s', (from, to) => {
    expect(() => assertCanChangeStatus(from, to)).toThrow('This status change is not allowed')
  })
})
