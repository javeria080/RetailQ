/**
 * RETAILQ - Mailer Utility
 * Sends transactional emails (currently: password reset).
 * If SMTP_HOST is not configured (e.g. local development), emails
 * are logged instead of sent, so the flow can be tested end-to-end
 * without a real mail provider.
 */
const nodemailer = require('nodemailer');
const env = require('../../config/env');
const logger = require('../../config/logger');

let transporter = null;

function getTransporter() {
  if (!env.SMTP_HOST) return null;

  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: env.SMTP_USER
        ? {
            user: env.SMTP_USER,
            pass: env.SMTP_PASSWORD,
          }
        : undefined,
    });
  }

  return transporter;
}

async function sendMail({ to, subject, html, text }) {
  const activeTransporter = getTransporter();

  if (!activeTransporter) {
    logger.info(
      `[mailer] SMTP not configured - logging email instead of sending.\n` +
        `To: ${to}\nSubject: ${subject}\n${text || html}`
    );
    return { simulated: true };
  }

  const info = await activeTransporter.sendMail({
    from: env.MAIL_FROM,
    to,
    subject,
    html,
    text,
  });

  logger.info(`[mailer] Email sent to ${to} (messageId: ${info.messageId})`);
  return info;
}

async function sendPasswordResetEmail(to, resetUrl) {
  const subject = 'RETAILQ - Reset Your Password';
  const text = `You requested a password reset. Use the link below (valid for ${env.PASSWORD_RESET_TOKEN_EXPIRES_IN_MIN} minutes):\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: auto;">
      <h2 style="color:#1d4ed8;">RETAILQ Password Reset</h2>
      <p>We received a request to reset your password. This link is valid for
      <strong>${env.PASSWORD_RESET_TOKEN_EXPIRES_IN_MIN} minutes</strong>.</p>
      <p style="margin: 24px 0;">
        <a href="${resetUrl}" style="background:#2563eb;color:#fff;padding:10px 20px;
        border-radius:8px;text-decoration:none;">Reset Password</a>
      </p>
      <p style="color:#6b7280;font-size:13px;">
        If you did not request this, you can safely ignore this email — your
        password will remain unchanged.
      </p>
    </div>
  `;

  return sendMail({ to, subject, html, text });
}

module.exports = { sendMail, sendPasswordResetEmail };
