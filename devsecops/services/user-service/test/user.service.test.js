import test from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { randomBytes } from 'node:crypto'

process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = process.env.TEST_JWT_SECRET || randomBytes(32).toString('hex')
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
if (!process.env.DATABASE_URL) throw new Error('TEST_DATABASE_URL is required')

const setup = new (await import('pg')).default.Pool({ connectionString: process.env.DATABASE_URL })
await setup.query('TRUNCATE TABLE users, blood_requests, notifications RESTART IDENTITY CASCADE')
await setup.end()

const { createApp } = await import('../src/app.js')
const app = createApp()

test('registers and authenticates a fictional donor', async () => {
  const registration = await request(app).post('/api/auth/register').send({
    name: 'Fictional Donor',
    email: 'fictional.donor@example.com',
    password: 'SecureTest123!',
    role: 'donor',
    location: 'Test Central District',
    bloodGroup: 'O+',
  })

  assert.equal(registration.status, 201)
  assert.ok(registration.body.token)
  assert.equal(registration.body.user.email, 'fictional.donor@example.com')

  const login = await request(app).post('/api/auth/login').send({
    email: 'fictional.donor@example.com',
    password: 'SecureTest123!',
  })

  assert.equal(login.status, 200)
  assert.ok(login.body.token)

  const profile = await request(app)
    .get('/api/profile')
    .set('Authorization', `Bearer ${login.body.token}`)

  assert.equal(profile.status, 200)
  assert.equal(profile.body.user.location, 'Test Central District')
})

test('rejects duplicate email and unauthorized profile access', async () => {
  const duplicate = await request(app).post('/api/auth/register').send({
    name: 'Another Fictional Donor',
    email: 'fictional.donor@example.com',
    password: 'SecureTest123!',
    role: 'donor',
    location: 'Test Northside',
    bloodGroup: 'A+',
  })
  assert.equal(duplicate.status, 409)

  const unauthorized = await request(app).get('/api/profile')
  assert.equal(unauthorized.status, 401)
})

test('rejects invalid registration input', async () => {
  const response = await request(app).post('/api/auth/register').send({
    name: 'A',
    email: 'not-an-email',
    password: 'short',
    role: 'donor',
  })
  assert.equal(response.status, 400)
  assert.equal(response.body.error, 'Validation failed')
})

test('rejects weak passwords and privileged profile updates', async () => {
  const weak = await request(app).post('/api/auth/register').send({
    name: 'Weak Password User',
    email: 'weak.password@example.com',
    password: 'lowercaseonly',
    role: 'donor',
    location: 'Test',
    bloodGroup: 'A+',
  })
  assert.equal(weak.status, 400)

  const login = await request(app).post('/api/auth/login').send({
    email: 'fictional.donor@example.com',
    password: 'SecureTest123!',
  })
  assert.equal(login.status, 200)

  const roleChange = await request(app).patch('/api/profile')
    .set('Authorization', `Bearer ${login.body.token}`)
    .send({ role: 'admin' })
  assert.equal(roleChange.status, 400)
})
