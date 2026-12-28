import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '~/main/app'
import { THEME_LIMITS } from '~/modules/content/theme/theme.constants'
import { Theme } from '~/modules/content/theme/theme.model'
import { addCueCard, addTheme, addTopic, createForecast } from '../../support/content'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { accessTokenFor } from '../../support/tokens'

const asAdmin = { Authorization: `Bearer ${accessTokenFor(['THEME:LIST', 'THEME:CREATE', 'THEME:UPDATE'])}` }

type ThemeRow = { id: string; name: string; slug: string; order: number; status: string }

describe('[learning-path-v2 AC1, AC2, AC4] theme', () => {
  let app: ReturnType<typeof createApp>

  beforeAll(async () => {
    setupTestContainer()
    await startMongo()
    app = createApp({ readinessChecks: {} })
  })
  afterAll(stopMongo)
  beforeEach(resetMongo)

  const get = () => request(app).get('/api/v1/theme').set(asAdmin)
  const post = (body: object) => request(app).post('/api/v1/theme').set(asAdmin).send(body)
  const put = (path: string, body: object) => request(app).put(`/api/v1/theme/${path}`).set(asAdmin).send(body)
  const newTheme = async (name: string) => (await post({ name })).body.data as ThemeRow
  const listed = async () => (await get()).body.data.themes as ThemeRow[]
  const names = async () => (await listed()).map((theme) => theme.name)

  it('creates an active theme at the end of the order', async () => {
    const res = await post({ name: ' Du lịch ' })

    expect([res.status, res.body.data]).toEqual([
      201,
      { id: expect.any(String), name: 'Du lịch', slug: 'du-lich', order: 1, status: 'ACTIVE' }
    ])
    expect((await newTheme('Âm nhạc')).order).toBe(2)
    expect(await names()).toEqual(['Du lịch', 'Âm nhạc'])
  })

  it('keeps the slug after a rename, because the imports use it', async () => {
    const { id } = await newTheme('Du lịch')

    const res = await put(id, { name: 'Du lịch và khám phá' })

    expect([res.status, res.body.data]).toMatchObject([200, { name: 'Du lịch và khám phá', slug: 'du-lich' }])
    expect((await put('a'.repeat(24), { name: 'Khác' })).status).toBe(404)
  })

  it('refuses a name that is taken, missing, too long or without a letter', async () => {
    const travel = await newTheme('Du lịch')
    const music = await newTheme('Âm nhạc')

    const taken = await post({ name: 'du lịch' })
    expect([taken.status, taken.body.errorCode]).toEqual([409, 'RES_002'])
    expect((await put(music.id, { name: 'Du lịch' })).status).toBe(409)
    expect((await put(travel.id, { name: 'Du lịch' })).status).toBe(200)
    for (const name of [undefined, '', '???', 'a'.repeat(THEME_LIMITS.NAME_MAX + 1)]) {
      expect((await post({ name })).status, String(name)).toBe(422)
    }
    expect(await Theme.countDocuments()).toBe(2)
  })

  it('refuses the name a renamed theme shows now', async () => {
    const { id } = await newTheme('Du lịch')
    await put(id, { name: 'Khám phá' })

    expect((await post({ name: 'Khám phá' })).status).toBe(409)
  })

  it('hides and shows a theme and keeps its place', async () => {
    const { id } = await newTheme('Du lịch')
    await newTheme('Âm nhạc')

    expect((await put(`${id}/status`, { status: 'INACTIVE' })).body.data.status).toBe('INACTIVE')
    expect(await listed()).toMatchObject([{ id, status: 'INACTIVE', order: 1 }, { status: 'ACTIVE' }])
    expect((await put(`${id}/status`, { status: 'ACTIVE' })).body.data.status).toBe('ACTIVE')
    expect((await put(`${id}/status`, { status: 'DRAFT' })).status).toBe(422)
    expect((await put(`${'a'.repeat(24)}/status`, { status: 'ACTIVE' })).status).toBe(404)
  })

  it('takes a new order of all themes', async () => {
    const [a, b, c] = [await newTheme('Một'), await newTheme('Hai'), await newTheme('Ba')]

    expect((await put('order', { ids: [c.id, a.id, b.id] })).status).toBe(200)

    expect((await listed()).map((theme) => [theme.name, theme.order])).toEqual([
      ['Ba', 1],
      ['Một', 2],
      ['Hai', 3]
    ])
  })

  it('refuses an order that misses a theme, repeats one or names an unknown one, and changes nothing', async () => {
    const [a, b] = [await newTheme('Một'), await newTheme('Hai')]

    expect((await put('order', { ids: [b.id] })).status).toBe(409)
    expect((await put('order', { ids: [b.id, 'a'.repeat(24)] })).status).toBe(409)
    expect((await put('order', { ids: [b.id, a.id, 'a'.repeat(24)] })).status).toBe(409)
    expect((await put('order', { ids: [b.id, b.id] })).status).toBe(422)
    expect((await put('order', { ids: [] })).status).toBe(422)
    expect(await names()).toEqual(['Một', 'Hai'])
  })

  it('stops at the highest number of themes the list can hold', async () => {
    await Theme.insertMany(
      Array.from({ length: THEME_LIMITS.MAX }, (_, i) => ({ name: `Theme ${i}`, slug: `theme-${i}`, order: i + 1 }))
    )

    expect((await post({ name: 'Một nữa' })).status).toBe(400)
    expect(await listed()).toHaveLength(THEME_LIMITS.MAX)
  })

  describe('[AC3] content of the active forecast', () => {
    const none = { EASY: 0, MEDIUM: 0, HARD: 0 }

    it('counts the questions of each theme by difficulty, a Part 3 question with its cue card', async () => {
      const travel = await addTheme('travel')
      const { id: forecastId } = await createForecast()
      await addTopic(forecastId, { questions: 2, hidden: 1, themeId: travel.id, difficulty: 'EASY' })
      await addTopic(forecastId, { questions: 3, themeId: travel.id, difficulty: null })
      await addCueCard(forecastId, { part3: 4, hidden: 1, themeId: travel.id, difficulty: 'HARD' })

      const { data } = (await get()).body

      expect(data.forecastId).toBe(forecastId)
      expect(data.themes).toMatchObject([
        {
          id: travel.id,
          counts: {
            part1: { EASY: 2, MEDIUM: 3, HARD: 0 },
            cueCards: { ...none, HARD: 1 },
            part3: { ...none, HARD: 4 }
          },
          isEnough: false
        }
      ])
    })

    it('is enough with 8 Part 1 questions, 3 cue cards and 6 Part 3 questions, not with one less', async () => {
      const { id: forecastId } = await createForecast()
      const fill = async (slug: string, part1: number, part3: number[]) => {
        const { id: themeId } = await addTheme(slug)
        await addTopic(forecastId, { questions: part1, themeId })
        for (const count of part3) await addCueCard(forecastId, { part3: count, themeId })
      }
      await fill('enough', 8, [2, 2, 2])
      await fill('short-part-1', 7, [2, 2, 2])
      await fill('two-cards', 8, [3, 3])
      await fill('short-part-3', 8, [2, 2, 1])
      await addTheme('empty')

      const { themes } = (await get()).body.data

      expect(themes.map((theme: { slug: string; isEnough: boolean }) => [theme.slug, theme.isEnough])).toEqual([
        ['enough', true],
        ['short-part-1', false],
        ['two-cards', false],
        ['short-part-3', false],
        ['empty', false]
      ])
    })

    it('counts the topics and cue cards without a theme', async () => {
      const travel = await addTheme('travel')
      const { id: forecastId } = await createForecast()
      await addTopic(forecastId, { themeId: travel.id })
      await addTopic(forecastId)
      await addTopic(forecastId, { status: 'INACTIVE' })
      await addCueCard(forecastId)
      await addCueCard(forecastId)

      expect((await get()).body.data.withoutTheme).toEqual({ topics: 1, cueCards: 2 })
    })

    it('counts nothing without an active forecast', async () => {
      await addTheme('travel')

      expect((await get()).body.data).toMatchObject({
        forecastId: null,
        themes: [{ counts: { part1: none, cueCards: none, part3: none }, isEnough: false }],
        withoutTheme: { topics: 0, cueCards: 0 }
      })
    })
  })

  it('has no delete, and asks for a login and the right permission', async () => {
    const { id } = await newTheme('Du lịch')
    expect((await request(app).delete(`/api/v1/theme/${id}`).set(asAdmin)).status).toBe(404)

    const routes: ['get' | 'post' | 'put', string, string][] = [
      ['get', '/theme', 'THEME:LIST'],
      ['post', '/theme', 'THEME:CREATE'],
      ['put', '/theme/order', 'THEME:UPDATE'],
      ['put', `/theme/${id}`, 'THEME:UPDATE'],
      ['put', `/theme/${id}/status`, 'THEME:UPDATE']
    ]
    for (const [method, path, permission] of routes) {
      const others = ['THEME:LIST', 'THEME:CREATE', 'THEME:UPDATE'].filter((code) => code !== permission)
      const refused = { Authorization: `Bearer ${accessTokenFor(others)}` }
      expect((await request(app)[method](`/api/v1${path}`)).status, path).toBe(401)
      expect((await request(app)[method](`/api/v1${path}`).set(refused)).status, path).toBe(403)
    }
  })
})
