import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { GROUP_NAME } from '~/modules/account/group/group.constants'
import { Group } from '~/modules/account/group/group.model'
import { Permission } from '~/modules/account/permission/permission.model'
import { Theme } from '~/modules/content/theme/theme.model'
import { seedDatabase } from '~/scripts/seed'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'

const seed = () => seedDatabase({ syncIndexes: false })
const stored = () => Theme.find().sort({ order: 1 }).lean()

describe('[learning-path-v2 AC4] themes of the seed', () => {
  beforeAll(async () => {
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(resetMongo)

  it('adds the 20 themes in their order, all active', async () => {
    await seed()

    const themes = await stored()
    expect(themes.map((theme) => theme.slug)).toEqual([
      'family-and-friends',
      'body-and-mind',
      'health-and-food',
      'lifestyle-and-leisure',
      'study',
      'language-and-communication',
      'travel',
      'time-and-history',
      'nature',
      'space-and-science',
      'buildings-and-homes',
      'technology',
      'modern-world',
      'city-life',
      'environment',
      'energy',
      'business-and-work',
      'law',
      'media',
      'arts'
    ])
    expect(themes.map((theme) => theme.order)).toEqual(Array.from({ length: 20 }, (_, index) => index + 1))
    expect(new Set(themes.map((theme) => theme.status))).toEqual(new Set(['ACTIVE']))
    expect(themes[6].name).toBe('Du lịch')
  })

  it('keeps what an administrator changed when it runs again', async () => {
    await seed()
    await Theme.updateOne({ slug: 'travel' }, { name: 'Du lịch và khám phá', order: 1, status: 'INACTIVE' })

    await seed()

    expect(await Theme.countDocuments()).toBe(20)
    expect(await Theme.findOne({ slug: 'travel' }).lean()).toMatchObject({
      name: 'Du lịch và khám phá',
      order: 1,
      status: 'INACTIVE'
    })
  })

  it('gives the theme permissions to the administrators', async () => {
    await seed()

    const permissions = await Permission.find({ code: /^THEME:/ }).lean()
    expect(permissions.map((permission) => permission.code).sort()).toEqual([
      'THEME:CREATE',
      'THEME:LIST',
      'THEME:UPDATE'
    ])
    const admins = await Group.findOne({ name: GROUP_NAME.ADMIN }).lean<{ permissionIds: unknown[] }>()
    expect(admins?.permissionIds.map(String)).toEqual(
      expect.arrayContaining(permissions.map((permission) => String(permission._id)))
    )
  })
})
