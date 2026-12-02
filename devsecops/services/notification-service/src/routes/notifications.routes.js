import { Router } from 'express'
import { body, query } from 'express-validator'
import jwt from 'jsonwebtoken'
import { authenticate, authorize } from '../middleware/auth.js'
import { validate } from '../middleware/validate.js'
import { findMatchingDonors } from '../matching.js'
import { createNotification, listNotifications, updateNotificationStatus, respondToNotification } from '../store.js'
import { sendEmail } from '../email.js'

const router = Router()

router.get('/history', authenticate, async (req, res) => {
  const recipientId = req.user.role === 'admin' ? undefined : req.user.sub
  res.json({ notifications: await listNotifications(recipientId) })
})

router.post('/:id/respond', authenticate, authorize('donor'), [
  body('response').isIn(['accepted', 'declined']),
], validate, async (req, res) => {
  const result = await respondToNotification(req.params.id, req.user.sub, req.body.response)
  if (result.type === 'not_found') return res.status(404).json({ error: 'Notification not found' })
  if (result.type === 'forbidden') return res.status(403).json({ error: 'This notification belongs to another donor' })
  if (result.type === 'duplicate') return res.status(409).json({ error: 'You have already responded to this request' })
  res.status(201).json({ response: result.response })
})

router.post('/match', authenticate, authorize('hospital', 'admin'), [
  body('bloodRequestId').isLength({ min: 1, max: 30 }),
  body('hospitalName').trim().isLength({ min: 2, max: 150 }),
  body('bloodGroup').isIn(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']),
  body('location').trim().isLength({ min: 2, max: 100 }),
  body('units').optional().isInt({ min: 1, max: 100 }).toInt(),
], validate, async (req, res, next) => {
  try {
    const serviceToken = jwt.sign(
      { sub: 'notification-service', role: 'service' },
      process.env.JWT_SECRET,
      {
        expiresIn: '5m',
        issuer: 'lifelink-notification-service',
        audience: 'lifelink-user-service',
      },
    )
    const donorUrl = new URL('/api/profile/internal/donors', process.env.USER_SERVICE_URL)
    donorUrl.searchParams.set('bloodGroup', req.body.bloodGroup)
    donorUrl.searchParams.set('location', req.body.location)

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 5000)
    let donorResponse
    try {
      donorResponse = await fetch(donorUrl, {
        headers: { Authorization: `Bearer ${serviceToken}` },
        signal: controller.signal,
      })
    } finally {
      clearTimeout(timeout)
    }
    if (!donorResponse.ok) {
      const detail = await donorResponse.text()
      return res.status(502).json({ error: 'Unable to retrieve donor records', detail })
    }

    const donorData = await donorResponse.json()
    const matches = findMatchingDonors(donorData.donors || [], req.body)
    const notifications = []

    for (const donor of matches) {
      if (!donor.id || !donor.email) continue
      const subject = `LifeLink: ${req.body.urgency || 'Urgent'} ${req.body.bloodGroup} blood request nearby`
      const text = `${req.body.hospitalName} has requested ${req.body.units || 1} unit(s) of ${req.body.bloodGroup} blood at ${req.body.location}. Thank you for being ready to help.`

      const pending = await createNotification({
        recipientId: String(donor.id),
        recipientEmail: donor.email,
        bloodRequestId: req.body.bloodRequestId,
        hospitalName: req.body.hospitalName,
        bloodGroup: req.body.bloodGroup,
        location: req.body.location,
        status: 'failed',
      })

      let emailStatus = 'failed'
      try {
        emailStatus = await sendEmail({
          notificationId: pending.id,
          to: donor.email,
          subject,
          text,
        })
      } catch (error) {
        console.error(`Notification ${pending.id} delivery status: failed`)
      }

      notifications.push(await updateNotificationStatus(pending.id, emailStatus))
    }

    res.status(201).json({ matches: matches.length, notifications })
  } catch (error) { next(error) }
})

router.post('/test', authenticate, [
  query('email').optional().isEmail(),
  body('email').optional().isEmail(),
], validate, async (req, res, next) => {
  try {
    const email = req.body.email || req.query.email
    if (!email) return res.status(400).json({ error: 'email is required' })
    const status = await sendEmail({
      notificationId: 'test',
      to: email,
      subject: 'LifeLink notification test',
      text: 'This is a fictional test notification from LifeLink.',
    })
    res.json({ status })
  } catch (error) { next(error) }
})

export default router
