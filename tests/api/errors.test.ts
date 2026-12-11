import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { errorMiddleware, toAppError } from '~/core/middlewares/error.middleware'
import { requestIdMiddleware } from '~/core/middlewares/request-id.middleware'
import { BrokenCircuitError, TaskCancelledError } from '~/core/resilience/resilience.client'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'

function makeApp() {
  const app = express()
  app.use(requestIdMiddleware)
  app.use(express.json({ limit: '100b' }))

  app.get('/ok', (_req, res) => {
    ResponseTransformer.success(res, { hello: 'world' })
  })

  app.post('/validated', validateMiddleware(z.object({ body: z.object({ name: z.string() }).strip() })), (req, res) => {
    ResponseTransformer.success(res, req.validated.body)
  })

  app.get('/not-found', () => {
    throw new AppError(ERROR_CODES.NOT_FOUND, 'Item not found')
  })

  app.get('/default-msg', () => {
    throw new AppError(ERROR_CODES.PERMISSION_DENIED)
  })

  app.get('/dup-with-pattern', () => {
    throw Object.assign(new Error('E11000'), {
      code: 11000,
      keyPattern: { email: 1 },
      keyValue: { email: 'secret@example.com' }
    })
  })

  app.get('/dup-bulk', () => {
    throw Object.assign(new Error('E11000 bulk'), { code: 11000 })
  })

  app.get('/mongoose-validation', () => {
    const err = new Error('ValidationError')
    err.name = 'ValidationError'
    throw err
  })

  app.get('/db-timeout', () => {
    throw Object.assign(new Error('MaxTimeMSExpired'), { code: 50 })
  })

  app.get('/db-network', () => {
    const err = new Error('connection refused')
    err.name = 'MongoNetworkError'
    throw err
  })

  app.use(errorMiddleware)
  return app
}

describe('error catalog, AppError and errorMiddleware', () => {
  const app = makeApp()

  it('every catalog code string is unique', () => {
    const codes = Object.values(ERROR_CODES).map((entry) => entry.code)
    expect(new Set(codes).size).toBe(codes.length)
  })

  it('success responses carry requestId', async () => {
    const res = await request(app).get('/ok').expect(200)
    expect(res.body.success).toBe(true)
    expect(typeof res.body.requestId).toBe('string')
  })

  it('AppError uses default message when omitted and custom message when given', async () => {
    const def = await request(app).get('/default-msg').expect(403)
    expect(def.body).toMatchObject({
      success: false,
      errorCode: 'PERM_001',
      message: ERROR_CODES.PERMISSION_DENIED.message
    })

    const custom = await request(app).get('/not-found').expect(404)
    expect(custom.body).toMatchObject({
      success: false,
      errorCode: 'RES_001',
      message: 'Item not found'
    })
  })

  it('maps malformed JSON to 400 REQ_002 and oversized body to 413 REQ_003', async () => {
    const badJson = await request(app).post('/validated').set('Content-Type', 'application/json').send('{bad')
    expect(badJson.status).toBe(400)
    expect(badJson.body.errorCode).toBe('REQ_002')

    const tooLarge = await request(app)
      .post('/validated')
      .send({ name: 'a'.repeat(500) })
    expect(tooLarge.status).toBe(413)
    expect(tooLarge.body.errorCode).toBe('REQ_003')
  })

  it('maps duplicate key (including bulkWrite without keyPattern) to 409 RES_002 without echoing values', async () => {
    const withPattern = await request(app).get('/dup-with-pattern').expect(409)
    expect(withPattern.body.errorCode).toBe('RES_002')
    expect(withPattern.body.message).toContain('email')
    expect(withPattern.body.message).not.toContain('secret@example.com')

    const bulk = await request(app).get('/dup-bulk').expect(409)
    expect(bulk.body.errorCode).toBe('RES_002')
  })

  it('maps Mongoose ValidationError to generic 500 SYS_001 without leaking details', async () => {
    const res = await request(app).get('/mongoose-validation').expect(500)
    expect(res.body.errorCode).toBe('SYS_001')
    expect(res.body.message).toBe(ERROR_CODES.INTERNAL_SERVER_ERROR.message)
  })

  it('maps DB timeout (code 50) and network errors to 503 SYS_004 with cause preserved', async () => {
    const timeout = await request(app).get('/db-timeout').expect(503)
    expect(timeout.body.errorCode).toBe('SYS_004')

    const network = await request(app).get('/db-network').expect(503)
    expect(network.body.errorCode).toBe('SYS_004')

    const original = Object.assign(new Error('timeout'), { code: 50 })
    const wrapped = toAppError(original)
    expect(wrapped.cause).toBe(original)
  })

  it('maps an open provider circuit and a provider timeout to 503 SYS_004', () => {
    for (const error of [new BrokenCircuitError(), new TaskCancelledError()]) {
      const wrapped = toAppError(error)
      expect(wrapped.code).toBe(ERROR_CODES.SERVICE_UNAVAILABLE.code)
      expect(wrapped.cause).toBe(error)
    }
  })
})
