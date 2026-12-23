import { VIETNAM_TIME_ZONE } from '~/core/utils/period.util'

export const vietnamDay = (path: `$${string}`) => ({
  $dateToString: { date: path, format: '%Y-%m-%d', timezone: VIETNAM_TIME_ZONE }
})

export const countIf = (condition: unknown) => ({ $sum: { $cond: [condition, 1, 0] } })

export const hasValue = (path: `$${string}`) => ({ $gt: [path, null] })
