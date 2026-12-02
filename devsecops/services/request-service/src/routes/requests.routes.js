import { Router } from 'express'
import { body, param, query } from 'express-validator'
import jwt from 'jsonwebtoken'
import { authenticate, authorize } from '../middleware/auth.js'
import { validate } from '../middleware/validate.js'
import { createRequest, listRequests, getRequest, updateRequest, deleteRequest, listRequestResponses } from '../store.js'

const router = Router()
const bloodGroups = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']

router.get('/', [
  query('bloodGroup').optional().isIn(bloodGroups),
  query('location').optional().trim().isLength({ max: 100 }),
  query('status').optional().isIn(['active', 'fulfilled', 'cancelled']),
  query('active').optional().isIn(['true', 'false']),
], validate, async (req, res) => {
  res.json({ requests: await listRequests(req.query) })
})

router.get('/:id', [param('id').isLength({ min: 1, max: 30 })], validate, async (req, res) => {
  const request = await getRequest(req.params.id)
  if (!request) return res.status(404).json({ error: 'Blood request not found' })
  res.json({ request })
})

router.get('/:id/responses', authenticate, [
  param('id').isLength({ min: 1, max: 30 }),
], validate, async (req, res) => {
  const existing = await getRequest(req.params.id)
  if (!existing) return res.status(404).json({ error: 'Blood request not found' })
  if (req.user.role !== 'admin' && existing.hospitalId !== req.user.sub) {
    return res.status(403).json({ error: 'You may only view responses for your own blood requests' })
  }
  res.json({ responses: await listRequestResponses(req.params.id) })
})

router.post('/', authenticate, authorize('hospital', 'admin'), [
  body('hospitalName').trim().isLength({ min: 2, max: 150 }),
  body('bloodGroup').isIn(bloodGroups),
  body('units').isInt({ min: 1, max: 100 }).toInt(),
  body('location').trim().isLength({ min: 2, max: 100 }),
  body('urgency').isIn(['Critical', 'Urgent', 'Moderate']),
  body('notes').optional().trim().isLength({ max: 500 }),
], validate, async (req, res) => {
  if (req.user.role === 'hospital') {
    const serviceToken = jwt.sign(
      { sub: 'request-service', role: 'service' },
      process.env.JWT_SECRET,
      {
        expiresIn: '5m',
        issuer: 'lifelink-request-service',
        audience: 'lifelink-user-service',
      },
    )
    const userUrl = new URL(`/api/profile/internal/users/${encodeURIComponent(req.user.sub)}`, process.env.USER_SERVICE_URL)
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 5000)
    let response
    try {
      response = await fetch(userUrl, {
        headers: { Authorization: `Bearer ${serviceToken}` },
        signal: controller.signal,
      })
    } finally {
      clearTimeout(timeout)
    }
    if (!response.ok) return res.status(403).json({ error: 'Hospital account could not be verified' })
    const { user } = await response.json()
    if (!user?.verified) return res.status(403).json({ error: 'Hospital account is awaiting verification' })
  }

  const request = await createRequest({
    hospitalId: req.user.sub,
    hospitalName: req.body.hospitalName,
    bloodGroup: req.body.bloodGroup,
    units: req.body.units,
    location: req.body.location,
    urgency: req.body.urgency,
    notes: req.body.notes,
  })

  let matching = null
  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 5000)
    let notificationResponse
    try {
      notificationResponse = await fetch(`${process.env.NOTIFICATION_SERVICE_URL}/api/notifications/match`, {
        method: 'POST',
        headers: {
          Authorization: req.headers.authorization,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          bloodRequestId: request.id,
          hospitalName: request.hospitalName,
          bloodGroup: request.bloodGroup,
          location: request.location,
          units: request.units,
          urgency: request.urgency,
        }),
        signal: controller.signal,
      })
    } finally {
      clearTimeout(timeout)
    }
    if (notificationResponse.ok) matching = await notificationResponse.json()
    else console.error(`Automatic matching failed with status ${notificationResponse.status}`)
  } catch (error) {
    console.error('Automatic matching unavailable:', error.message)
  }

  res.status(201).json({ request, matching })
})

router.patch('/:id', authenticate, [
  param('id').isLength({ min: 1, max: 30 }),
  body('bloodGroup').optional().isIn(bloodGroups),
  body('units').optional().isInt({ min: 1, max: 100 }).toInt(),
  body('location').optional().trim().isLength({ min: 2, max: 100 }),
  body('urgency').optional().isIn(['Critical', 'Urgent', 'Moderate']),
  body('notes').optional().trim().isLength({ max: 500 }),
  body('status').optional().isIn(['active', 'fulfilled', 'cancelled']),
], validate, async (req, res) => {
  const existing = await getRequest(req.params.id)
  if (!existing) return res.status(404).json({ error: 'Blood request not found' })
  if (req.user.role !== 'admin' && existing.hospitalId !== req.user.sub) {
    return res.status(403).json({ error: 'You may only modify your own blood requests' })
  }
  res.json({ request: await updateRequest(req.params.id, req.body) })
})

router.delete('/:id', authenticate, [param('id').isLength({ min: 1, max: 30 })], validate, async (req, res) => {
  const existing = await getRequest(req.params.id)
  if (!existing) return res.status(404).json({ error: 'Blood request not found' })
  if (req.user.role !== 'admin' && existing.hospitalId !== req.user.sub) {
    return res.status(403).json({ error: 'You may only delete your own blood requests' })
  }
  await deleteRequest(req.params.id)
  res.status(204).send()
})

export default router
