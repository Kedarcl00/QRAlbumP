const nodemailer = require('nodemailer');

function createTransporter() {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    return null;
  }

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

async function sendOtpEmail({ to, otp, name }) {
  const transporter = createTransporter();
  if (!transporter) {
    console.log(`\n[DEV OTP] Email: ${to} | Name: ${name || 'User'} | OTP: ${otp}\n`);
    return { delivered: false, devMode: true };
  }

  const from = process.env.SMTP_FROM || 'QR Album <noreply@qralbum.app>';
  await transporter.sendMail({
    from,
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

  return { delivered: true, devMode: false };
}

module.exports = { sendOtpEmail };
