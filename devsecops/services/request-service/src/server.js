import 'dotenv/config'
import { createApp } from './app.js'

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is required')
  process.exit(1)
}
if (/^(CHANGE_ME|replace-|change-me)/i.test(process.env.JWT_SECRET)) {
  console.error('JWT_SECRET must not use an example or placeholder value')
  process.exit(1)
}
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is required')
  process.exit(1)
}
if (/CHANGE_ME|change-me|replace-/i.test(process.env.DATABASE_URL)) {
  console.error('DATABASE_URL contains a placeholder password')
  process.exit(1)
}
if (!process.env.NOTIFICATION_SERVICE_URL) {
  console.error('NOTIFICATION_SERVICE_URL is required')
  process.exit(1)
}
if (!process.env.USER_SERVICE_URL) {
  console.error('USER_SERVICE_URL is required')
  process.exit(1)
}

const port = Number(process.env.PORT || 3002)
createApp().listen(port, () => {
  console.log(`Request Service listening on http://127.0.0.1:${port}`)
})
