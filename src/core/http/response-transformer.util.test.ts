import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { requestIdMiddleware } from '~/core/middlewares/request-id.middleware'

describe('ResponseTransformer', () => {
  const app = express()
  app.use(requestIdMiddleware)
  app.get('/ok', (_req, res) => {
    ResponseTransformer.success(res, { hello: 'world' })
  })

  it('success responses carry requestId', async () => {
    const res = await request(app).get('/ok').expect(200)
    expect(res.body.success).toBe(true)
    expect(typeof res.body.requestId).toBe('string')
  })
})
