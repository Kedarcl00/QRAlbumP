const nodemailer = require('nodemailer');

const BREVO_SMTP_HOST = 'smtp-relay.brevo.com';
const BREVO_SMTP_PORT = 587;
const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';

function parseFromAddress(fromValue) {
  const raw = String(fromValue || '').trim();
  const match = raw.match(/^(?:"?([^"<]+)"?\s*)?<([^>]+)>$/);
  if (match) {
    return {
      name: (match[1] || 'QR Album').trim(),
      email: match[2].trim(),
    };
  }
  return {
    name: 'QR Album',
    email: raw,
  };
}

function getBrevoApiConfig(env = process.env) {
  const rawPass = String(env.SMTP_PASS || '').trim();
  const apiKey = String(
    env.BREVO_API_KEY || (rawPass.startsWith('xkeysib-') ? rawPass : '')
  ).trim();

  if (!apiKey) {
    return null;
  }

  const fromRaw = String(env.SMTP_FROM || env.BREVO_SENDER_EMAIL || env.SMTP_USER || '').trim();
  const sender = parseFromAddress(fromRaw);
  if (!sender.email || !sender.email.includes('@')) {
    return null;
  }

  return { apiKey, sender };
}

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
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 10000,
  });
}

async function sendViaBrevoApi({ brevoConfig, to, name, subject, text, html, fetchImpl = fetch }) {
  const response = await fetchImpl(BREVO_API_URL, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': brevoConfig.apiKey,
    },
    body: JSON.stringify({
      sender: brevoConfig.sender,
      to: [{ email: to, name: name || to }],
      subject,
      textContent: text,
      htmlContent: html,
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    const errBody = await response.text().catch(() => '');
    throw new Error(`Brevo API error (${response.status}): ${errBody || 'Failed to send email'}`);
  }
}

async function sendOtpEmail({ to, otp, name }, deps = {}) {
  const subject = 'Your QR Album Verification Code';
  const text = `Hello ${name || 'there'},\n\nYour verification code is: ${otp}\nThis code expires in 10 minutes.\n\n— QR Album`;
  const html = `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;">
        <h2 style="margin-bottom: 8px;">QR Album Verification</h2>
        <p>Hello ${name || 'there'},</p>
        <p>Use this one-time code to sign in to your QR Album dashboard:</p>
        <div style="font-size: 32px; font-weight: bold; letter-spacing: 6px; padding: 16px; background: #f5f3ef; text-align: center; border-radius: 8px; margin: 20px 0;">
          ${otp}
        </div>
        <p style="color: #666; font-size: 13px;">This code expires in 10 minutes.</p>
      </div>
    `;

  const brevoConfig = deps.brevoConfig !== undefined ? deps.brevoConfig : getBrevoApiConfig();
  if (!deps.transporter && brevoConfig) {
    await sendViaBrevoApi({
      brevoConfig,
      to,
      name,
      subject,
      text,
      html,
      fetchImpl: deps.fetchImpl,
    });
    return { delivered: true, devMode: false, provider: 'brevo-api' };
  }

  const config = deps.config !== undefined ? deps.config : getSmtpConfig();
  const transporter = deps.transporter !== undefined ? deps.transporter : createTransporter(config);

  if (!transporter || !config) {
    console.log(`\n[DEV OTP] Email: ${to} | Name: ${name || 'User'} | OTP: ${otp}\n`);
    return { delivered: false, devMode: true };
  }

  await transporter.sendMail({
    from: config.from,
    to,
    subject,
    text,
    html,
  });

  return { delivered: true, devMode: false, provider: config.provider };
}

module.exports = {
  BREVO_SMTP_HOST,
  BREVO_SMTP_PORT,
  BREVO_API_URL,
  getBrevoApiConfig,
  getSmtpConfig,
  createTransporter,
  sendOtpEmail,
};
