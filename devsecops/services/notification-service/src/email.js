import nodemailer from 'nodemailer'

export async function sendEmail({ notificationId, to, subject, text }) {
  if (process.env.EMAIL_PROVIDER === 'smtp') {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: false,
      auth: process.env.SMTP_USER ? {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASSWORD,
      } : undefined,
    })
    await transporter.sendMail({ from: process.env.EMAIL_FROM, to, subject, text })
    console.log(`[Notification ${notificationId}] delivery status: sent`)
    return 'sent'
  }

  console.log(`[Notification ${notificationId}] delivery status: logged`)
  return 'logged'
}
