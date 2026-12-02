import test from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import jwt from 'jsonwebtoken'
import http from 'node:http'
import { after } from 'node:test'
import { randomBytes } from 'node:crypto'

process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = process.env.TEST_JWT_SECRET || randomBytes(32).toString('hex')
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
if (!process.env.DATABASE_URL) throw new Error('TEST_DATABASE_URL is required')

const setup = new (await import('pg')).default.Pool({ connectionString: process.env.DATABASE_URL })
await setup.query('TRUNCATE TABLE notifications, blood_requests, users RESTART IDENTITY CASCADE')
await setup.query(`
  INSERT INTO users (id,name,email,password_hash,role,location,verified,active)
  SELECT id, 'Fictional Hospital', id::text || '@example.com', 'test', 'hospital', 'Test', TRUE, TRUE
  FROM generate_series(101,105) AS id
`)
await setup.end()

const upstream = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json')
  if (req.url?.startsWith('/api/profile/internal/users/')) {
    res.end(JSON.stringify({ user: { id: req.url.split('/').pop(), role: 'hospital', verified: true } }))
  } else if (req.url?.startsWith('/api/notifications/match')) {
    res.statusCode = 201
    res.end(JSON.stringify({ matches: 0, notifications: [] }))
  } else {
    res.statusCode = 404
    res.end(JSON.stringify({ error: 'Not found' }))
  }
})
await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve))
const upstreamPort = upstream.address().port
process.env.USER_SERVICE_URL = `http://127.0.0.1:${upstreamPort}`
process.env.NOTIFICATION_SERVICE_URL = `http://127.0.0.1:${upstreamPort}`
after(() => upstream.close())

const { createApp } = await import('../src/app.js')
const app = createApp()

function token(role = 'hospital', sub = '101') {
  return jwt.sign({ sub, role }, process.env.JWT_SECRET, {
    expiresIn: '1h',
    issuer: 'lifelink-user-service',
    audience: 'lifelink-api',
  })
}

test('hospital creates and updates an active request', async () => {
  const created = await request(app).post('/api/requests')
    .set('Authorization', `Bearer ${token()}`)
    .send({ hospitalName: 'Fictional Test Hospital', bloodGroup: 'O+', units: 4, location: 'Test Central District', urgency: 'Critical', notes: 'Fictional training request' })

  assert.equal(created.status, 201)
  assert.equal(created.body.request.status, 'active')

  const updated = await request(app).patch(`/api/requests/${created.body.request.id}`)
    .set('Authorization', `Bearer ${token()}`)
    .send({ status: 'fulfilled', units: 3 })

  assert.equal(updated.status, 200)
  assert.equal(updated.body.request.status, 'fulfilled')
  assert.equal(updated.body.request.units, 3)
})

test('filters requests by blood group and location', async () => {
  await request(app).post('/api/requests')
    .set('Authorization', `Bearer ${token('hospital', '102')}`)
    .send({ hospitalName: 'Second Fictional Hospital', bloodGroup: 'A-', units: 2, location: 'Test Northside', urgency: 'Urgent' })

  const response = await request(app).get('/api/requests')
    .query({ bloodGroup: 'A-', location: 'northside', active: 'true' })

  assert.equal(response.status, 200)
  assert.equal(response.body.requests.length, 1)
  assert.equal(response.body.requests[0].bloodGroup, 'A-')
})

test('blocks unauthorized creation and ownership changes', async () => {
  const donorCreation = await request(app).post('/api/requests')
    .set('Authorization', `Bearer ${token('donor', '201')}`)
    .send({ hospitalName: 'Invalid', bloodGroup: 'O+', units: 1, location: 'Test', urgency: 'Urgent' })
  assert.equal(donorCreation.status, 403)

  const created = await request(app).post('/api/requests')
    .set('Authorization', `Bearer ${token('hospital', '103')}`)
    .send({ hospitalName: 'Owner Hospital', bloodGroup: 'B+', units: 1, location: 'Test West End', urgency: 'Moderate' })

  const changedByOther = await request(app).patch(`/api/requests/${created.body.request.id}`)
    .set('Authorization', `Bearer ${token('hospital', '104')}`)
    .send({ status: 'cancelled' })
  assert.equal(changedByOther.status, 403)
})

test('deletes an owned request', async () => {
  const created = await request(app).post('/api/requests')
    .set('Authorization', `Bearer ${token('hospital', '105')}`)
    .send({ hospitalName: 'Deletion Hospital', bloodGroup: 'AB+', units: 1, location: 'Test', urgency: 'Urgent' })

  const deleted = await request(app).delete(`/api/requests/${created.body.request.id}`)
    .set('Authorization', `Bearer ${token('hospital', '105')}`)
  assert.equal(deleted.status, 204)

  const missing = await request(app).get(`/api/requests/${created.body.request.id}`)
  assert.equal(missing.status, 404)
})

test('hospital sees only donor responses for its own request', async () => {
  const pool = new (await import('pg')).default.Pool({
    connectionString: process.env.DATABASE_URL,
  })
  await pool.query(`
    INSERT INTO users (id,name,email,password_hash,role,location,blood_group,verified,active)
    VALUES (201,'Fictional Response Donor','response.donor@example.com','test','donor','Test West','O+',TRUE,TRUE)
    ON CONFLICT (id) DO NOTHING
  `)
  await pool.query(`
    INSERT INTO blood_requests (id,hospital_id,hospital_name,blood_group,units,location,urgency,status)
    VALUES (201,103,'Response Hospital','O+',2,'Test West','Urgent','active')
    ON CONFLICT (id) DO NOTHING
  `)
  await pool.query(`
    INSERT INTO notifications (id,recipient_id,recipient_email,blood_request_id,hospital_name,blood_group,location,status,is_read)
    VALUES (201,201,'response.donor@example.com',201,'Response Hospital','O+','Test West','logged',TRUE)
    ON CONFLICT (id) DO NOTHING
  `)
  await pool.query(`
    INSERT INTO donor_responses (notification_id,blood_request_id,donor_id,response)
    VALUES (201,201,201,'accepted')
    ON CONFLICT (notification_id) DO NOTHING
  `)
  await pool.end()

  const owned = await request(app).get('/api/requests/201/responses')
    .set('Authorization', `Bearer ${token('hospital', '103')}`)
  assert.equal(owned.status, 200)
  assert.equal(owned.body.responses.length, 1)
  assert.equal(owned.body.responses[0].response, 'accepted')

  const wrongHospital = await request(app).get('/api/requests/201/responses')
    .set('Authorization', `Bearer ${token('hospital', '104')}`)
  assert.equal(wrongHospital.status, 403)
})
