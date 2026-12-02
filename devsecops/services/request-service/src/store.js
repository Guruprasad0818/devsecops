import pg from 'pg'

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required')
}
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 })

function rowRequest(row) {
  if (!row) return null
  return {
    id: String(row.id), hospitalId: String(row.hospital_id), hospitalName: row.hospital_name,
    bloodGroup: row.blood_group, units: row.units, location: row.location, urgency: row.urgency,
    notes: row.notes || '', status: row.status,
    createdAt: row.created_at?.toISOString?.() || row.created_at,
    updatedAt: row.updated_at?.toISOString?.() || row.updated_at,
  }
}

export async function createRequest(input) {
  const result = await pool.query(`INSERT INTO blood_requests (hospital_id,hospital_name,blood_group,units,location,urgency,notes)
    VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, [input.hospitalId,input.hospitalName,input.bloodGroup,input.units,input.location,input.urgency,input.notes || ''])
  return rowRequest(result.rows[0])
}

export async function listRequests(filters={}) {
  const clauses=[]; const values=[]
  const add=(sql,value)=>{values.push(value);clauses.push(sql.replace('?', `$${values.length}`))}
  if (filters.active==='true') add('status = ?','active')
  if (filters.status) add('status = ?',filters.status)
  if (filters.bloodGroup) add('blood_group = ?',filters.bloodGroup)
  if (filters.location) add('location ILIKE ?',`%${filters.location}%`)
  if (filters.hospitalId) add('hospital_id = ?',filters.hospitalId)
  const where=clauses.length?`WHERE ${clauses.join(' AND ')}`:''
  const result=await pool.query(`SELECT * FROM blood_requests ${where} ORDER BY created_at DESC`,values)
  return result.rows.map(rowRequest)
}

export async function getRequest(id) {
  const result=await pool.query('SELECT * FROM blood_requests WHERE id=$1',[id])
  return rowRequest(result.rows[0])
}

export async function updateRequest(id,updates) {
  const fields={bloodGroup:'blood_group',units:'units',location:'location',urgency:'urgency',notes:'notes',status:'status'}
  const entries=Object.entries(updates).filter(([key])=>fields[key]); if(!entries.length)return getRequest(id)
  const assignments=entries.map(([key],index)=>`${fields[key]}=$${index+1}`); const values=entries.map(([,value])=>value)
  const result=await pool.query(`UPDATE blood_requests SET ${assignments.join(', ')},updated_at=CURRENT_TIMESTAMP WHERE id=$${entries.length+1} RETURNING *`,[...values,id])
  return rowRequest(result.rows[0])
}

export async function deleteRequest(id) {
  const result=await pool.query('DELETE FROM blood_requests WHERE id=$1',[id])
  return result.rowCount>0
}

export async function listRequestResponses(requestId) {
  const result = await pool.query(`
    SELECT dr.id, dr.notification_id, dr.blood_request_id, dr.donor_id,
           dr.response, dr.responded_at, u.name, u.email, u.location, u.blood_group
    FROM donor_responses dr
    JOIN users u ON u.id = dr.donor_id
    WHERE dr.blood_request_id=$1
    ORDER BY dr.responded_at DESC
  `, [Number(requestId)])
  return result.rows.map(row => ({
    id: String(row.id),
    notificationId: String(row.notification_id),
    bloodRequestId: String(row.blood_request_id),
    donorId: String(row.donor_id),
    donorName: row.name,
    donorEmail: row.email,
    location: row.location,
    bloodGroup: row.blood_group,
    response: row.response,
    respondedAt: row.responded_at?.toISOString?.() || row.responded_at,
  }))
}
