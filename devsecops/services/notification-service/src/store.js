import pg from 'pg'

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required')
}
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 })

function rowNotification(row) {
  return {
    id: String(row.id), recipientId: String(row.recipient_id), recipientEmail: row.recipient_email || null,
    bloodRequestId: String(row.blood_request_id), hospitalName: row.hospital_name, bloodGroup: row.blood_group,
    location: row.location, status: row.status, isRead: row.is_read,
    readAt: row.read_at?.toISOString?.() || row.read_at,
    createdAt: row.created_at?.toISOString?.() || row.created_at,
  }
}

export async function respondToNotification(notificationId, donorId, response) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const notificationResult = await client.query(
      'SELECT * FROM notifications WHERE id=$1',
      [Number(notificationId)],
    )
    if (!notificationResult.rowCount) {
      await client.query('ROLLBACK')
      return { type: 'not_found' }
    }
    const notification = notificationResult.rows[0]
    if (String(notification.recipient_id) !== String(donorId)) {
      await client.query('ROLLBACK')
      return { type: 'forbidden' }
    }
    const duplicate = await client.query(
      'SELECT 1 FROM donor_responses WHERE blood_request_id=$1 AND donor_id=$2',
      [notification.blood_request_id, Number(donorId)],
    )
    if (duplicate.rowCount) {
      await client.query('ROLLBACK')
      return { type: 'duplicate' }
    }
    const responseResult = await client.query(`
      INSERT INTO donor_responses
        (notification_id,blood_request_id,donor_id,response)
      VALUES ($1,$2,$3,$4)
      RETURNING *
    `, [Number(notificationId), notification.blood_request_id, Number(donorId), response])
    await client.query(
      'UPDATE notifications SET is_read=TRUE, read_at=CURRENT_TIMESTAMP WHERE id=$1',
      [Number(notificationId)],
    )
    await client.query('COMMIT')
    return {
      type: 'success',
      response: {
        id: String(responseResult.rows[0].id),
        notificationId: String(responseResult.rows[0].notification_id),
        bloodRequestId: String(responseResult.rows[0].blood_request_id),
        donorId: String(responseResult.rows[0].donor_id),
        response: responseResult.rows[0].response,
        respondedAt: responseResult.rows[0].responded_at?.toISOString?.() || responseResult.rows[0].responded_at,
      },
    }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export async function createNotification(input) {
  const dbStatus = input.status === 'logged' || input.status === 'sent' ? input.status : 'failed'
  const result = await pool.query(`INSERT INTO notifications
    (recipient_id,recipient_email,blood_request_id,hospital_name,blood_group,location,status)
    VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [Number(input.recipientId), input.recipientEmail || null, Number(input.bloodRequestId),
     input.hospitalName, input.bloodGroup, input.location, dbStatus])
  return { ...rowNotification(result.rows[0]), recipientEmail: input.recipientEmail }
}

export async function listNotifications(recipientId) {
  const result = recipientId
    ? await pool.query('SELECT * FROM notifications WHERE recipient_id=$1 ORDER BY created_at DESC', [Number(recipientId)])
    : await pool.query('SELECT * FROM notifications ORDER BY created_at DESC')
  return result.rows.map(rowNotification)
}

export async function updateNotificationStatus(id, status) {
  const dbStatus = ['sent', 'logged', 'failed'].includes(status) ? status : 'failed'
  const result = await pool.query(
    'UPDATE notifications SET status=$1 WHERE id=$2 RETURNING *',
    [dbStatus, Number(id)],
  )
  return rowNotification(result.rows[0])
}
