import test from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import jwt from 'jsonwebtoken'
import http from 'node:http'
import { after } from 'node:test'
import { randomBytes } from 'node:crypto'

process.env.NODE_ENV = 'test'
process.env.EMAIL_PROVIDER = 'console'
process.env.JWT_SECRET = process.env.TEST_JWT_SECRET || randomBytes(32).toString('hex')
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
if (!process.env.DATABASE_URL) throw new Error('TEST_DATABASE_URL is required')

const setup = new (await import('pg')).default.Pool({ connectionString: process.env.DATABASE_URL })
await setup.query('TRUNCATE TABLE notifications, blood_requests, users RESTART IDENTITY CASCADE')
await setup.query(`
  INSERT INTO users (id,name,email,password_hash,role,location,blood_group,verified,active)
  VALUES
    (1,'Fictional O+ Donor','one@example.com','test','donor','Test Central District','O+',TRUE,TRUE),
    (2,'Fictional A+ Donor','two@example.com','test','donor','Test Central District','A+',TRUE,TRUE),
    (3,'Fictional O- Donor','three@example.com','test','donor','Test Northside','O-',TRUE,TRUE),
    (101,'Fictional Hospital','hospital@example.com','test','hospital','Test Central District',NULL,TRUE,TRUE)
`)
await setup.query(`
  INSERT INTO blood_requests (id,hospital_id,hospital_name,blood_group,units,location,urgency,status)
  VALUES (101,101,'Fictional Test Hospital','O+',2,'Test Central District','Critical','active')
`)
await setup.end()

const userService = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json')
  if (req.url?.startsWith('/api/profile/internal/donors')) {
    res.end(JSON.stringify({ donors: [
      { id: '1', email: 'one@example.com', bloodGroup: 'O+', location: 'Test Central District', active: true },
      { id: '2', email: 'two@example.com', bloodGroup: 'A+', location: 'Test Central District', active: true },
      { id: '3', email: 'three@example.com', bloodGroup: 'O-', location: 'Test Northside', active: true },
    ] }))
  } else {
    res.statusCode = 404
    res.end(JSON.stringify({ error: 'Not found' }))
  }
})
await new Promise(resolve => userService.listen(0, '127.0.0.1', resolve))
process.env.USER_SERVICE_URL = `http://127.0.0.1:${userService.address().port}`
after(() => userService.close())

const { createApp } = await import('../src/app.js')
const { findMatchingDonors, compatibleDonors } = await import('../src/matching.js')
const app = createApp()

function token(role = 'hospital', sub = '101') {
  return jwt.sign({ sub, role }, process.env.JWT_SECRET, {
    expiresIn: '1h',
    issuer: 'lifelink-user-service',
    audience: 'lifelink-api',
  })
}

test('uses ABO-compatible donor matching', () => {
  const matches = findMatchingDonors([
    { id: '1', bloodGroup: 'O-', location: 'Test Central', active: true },
    { id: '2', bloodGroup: 'A+', location: 'Test Central', active: true },
    { id: '3', bloodGroup: 'AB+', location: 'Test Central', active: true },
  ], { bloodGroup: 'A+', location: 'Test Central' })

  assert.deepEqual(matches.map(donor => donor.bloodGroup), ['O-', 'A+'])
  assert.ok(compatibleDonors['AB+'].includes('O-'))
})

test('creates notification history for compatible nearby donors', async () => {
  const response = await request(app).post('/api/notifications/match')
    .set('Authorization', `Bearer ${token()}`)
    .send({
      bloodRequestId: '101',
      hospitalName: 'Fictional Test Hospital',
      bloodGroup: 'O+',
      location: 'Test Central District',
      units: 2,
      urgency: 'Critical',
      donors: [
        { id: 'donor-1', email: 'one@example.com', bloodGroup: 'O+', location: 'Test Central District', active: true },
        { id: 'donor-2', email: 'two@example.com', bloodGroup: 'A+', location: 'Test Central District', active: true },
        { id: 'donor-3', email: 'three@example.com', bloodGroup: 'O-', location: 'Test Northside', active: true },
      ],
    })

  assert.equal(response.status, 201)
  assert.equal(response.body.matches, 1)
  assert.equal(response.body.notifications.length, 1)
})

test('donors see only their notification history', async () => {
  const donorHistory = await request(app).get('/api/notifications/history')
    .set('Authorization', `Bearer ${token('donor', '1')}`)

  assert.equal(donorHistory.status, 200)
  assert.ok(donorHistory.body.notifications.every(item => item.recipientId === '1'))
})

test('blocks notification matching for donors', async () => {
  const response = await request(app).post('/api/notifications/match')
    .set('Authorization', `Bearer ${token('donor', '201')}`)
    .send({ bloodRequestId: '1', hospitalName: 'Test Hospital', bloodGroup: 'O+', location: 'Test' })
  assert.equal(response.status, 403)
})

test('matched donor can accept once, wrong donor is forbidden, duplicate is rejected', async () => {
  const match = await request(app).post('/api/notifications/match')
    .set('Authorization', `Bearer ${token()}`)
    .send({
      bloodRequestId: '101',
      hospitalName: 'Fictional Test Hospital',
      bloodGroup: 'O+',
      location: 'Test Central District',
      units: 2,
      urgency: 'Critical',
    })
  assert.equal(match.status, 201)
  const notificationId = match.body.notifications[0].id

  const wrongDonor = await request(app).post(`/api/notifications/${notificationId}/respond`)
    .set('Authorization', `Bearer ${token('donor', '2')}`)
    .send({ response: 'accepted' })
  assert.equal(wrongDonor.status, 403)

  const unauthorized = await request(app).post(`/api/notifications/${notificationId}/respond`)
    .set('Authorization', `Bearer ${token('hospital', '101')}`)
    .send({ response: 'accepted' })
  assert.equal(unauthorized.status, 403)

  const success = await request(app).post(`/api/notifications/${notificationId}/respond`)
    .set('Authorization', `Bearer ${token('donor', '1')}`)
    .send({ response: 'accepted' })
  assert.equal(success.status, 201)
  assert.equal(success.body.response.response, 'accepted')

  const duplicate = await request(app).post(`/api/notifications/${notificationId}/respond`)
    .set('Authorization', `Bearer ${token('donor', '1')}`)
    .send({ response: 'declined' })
  assert.equal(duplicate.status, 409)

  const history = await request(app).get('/api/notifications/history')
    .set('Authorization', `Bearer ${token('donor', '1')}`)
  assert.equal(history.status, 200)
  assert.equal(history.body.notifications[0].isRead, true)
})

test('responding to an unknown notification returns not found', async () => {
  const response = await request(app).post('/api/notifications/999999/respond')
    .set('Authorization', `Bearer ${token('donor', '1')}`)
    .send({ response: 'declined' })
  assert.equal(response.status, 404)
})
