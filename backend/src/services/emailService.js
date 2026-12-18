const nodemailer = require('nodemailer');

const BREVO_SMTP_HOST = 'smtp-relay.brevo.com';
const BREVO_SMTP_PORT = 587;

function getSmtpConfig(env = process.env) {
  const provider = String(env.SMTP_PROVIDER || '').trim().toLowerCase();
  const user = String(env.SMTP_USER || env.BREVO_SMTP_USER || '').trim();
  const pass = String(env.SMTP_PASS || env.BREVO_SMTP_KEY || env.BREVO_SMTP_PASS || '').trim();

  let host = String(env.SMTP_HOST || '').trim();
  if (!host && (provider === 'brevo' || env.BREVO_SMTP_KEY || env.BREVO_SMTP_USER)) {
    host = BREVO_SMTP_HOST;
  }

  if (!host || !user || !pass) {
    return null;
  }

  const port = Number(env.SMTP_PORT || BREVO_SMTP_PORT);
  const secure = env.SMTP_SECURE === 'true' || port === 465;
  const from = String(env.SMTP_FROM || '').trim() || `QR Album <${user}>`;

  return {
    provider: provider || (host.includes('brevo.com') ? 'brevo' : 'custom'),
    host,
    port,
    secure,
    auth: { user, pass },
    from,
  };
}

function createTransporter(config = getSmtpConfig()) {
  if (!config) {
    return null;
  }

  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.auth,
  });
}

async function sendOtpEmail({ to, otp, name }, deps = {}) {
  const config = deps.config !== undefined ? deps.config : getSmtpConfig();
  const transporter = deps.transporter !== undefined ? deps.transporter : createTransporter(config);

  if (!transporter || !config) {
    console.log(`\n[DEV OTP] Email: ${to} | Name: ${name || 'User'} | OTP: ${otp}\n`);
    return { delivered: false, devMode: true };
  }

  await transporter.sendMail({
    from: config.from,
    to,
    subject: 'Your QR Album Verification Code',
    text: `Hello ${name || 'there'},\n\nYour verification code is: ${otp}\nThis code expires in 10 minutes.\n\n— QR Album`,
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;">
        <h2 style="margin-bottom: 8px;">QR Album Verification</h2>
        <p>Hello ${name || 'there'},</p>
        <p>Use this one-time code to sign in to your QR Album dashboard:</p>
        <div style="font-size: 32px; font-weight: bold; letter-spacing: 6px; padding: 16px; background: #f5f3ef; text-align: center; border-radius: 8px; margin: 20px 0;">
          ${otp}
        </div>
        <p style="color: #666; font-size: 13px;">This code expires in 10 minutes.</p>
      </div>
    `,
  });

  return { delivered: true, devMode: false, provider: config.provider };
}

module.exports = {
  BREVO_SMTP_HOST,
  BREVO_SMTP_PORT,
  getSmtpConfig,
  createTransporter,
  sendOtpEmail,
};
