const test = require('node:test');
const assert = require('node:assert/strict');
const {
  BREVO_SMTP_HOST,
  BREVO_SMTP_PORT,
  getSmtpConfig,
  sendOtpEmail,
} = require('../src/services/emailService');

test('getSmtpConfig returns null when SMTP credentials are missing', () => {
  assert.equal(getSmtpConfig({}), null);
  assert.equal(getSmtpConfig({ SMTP_HOST: BREVO_SMTP_HOST, SMTP_USER: 'user@example.com' }), null);
});

test('getSmtpConfig defaults to Brevo host and port 587 when SMTP_PROVIDER=brevo', () => {
  const config = getSmtpConfig({
    SMTP_PROVIDER: 'brevo',
    SMTP_USER: 'sender@example.com',
    SMTP_PASS: 'xsmtpsib-test-key',
  });

  assert.deepEqual(config, {
    provider: 'brevo',
    host: BREVO_SMTP_HOST,
    port: BREVO_SMTP_PORT,
    secure: false,
    auth: {
      user: 'sender@example.com',
      pass: 'xsmtpsib-test-key',
    },
    from: 'QR Album <sender@example.com>',
  });
});

test('getSmtpConfig supports BREVO_SMTP_USER and BREVO_SMTP_KEY aliases', () => {
  const config = getSmtpConfig({
    BREVO_SMTP_USER: 'brevo-login@example.com',
    BREVO_SMTP_KEY: 'xsmtpsib-secret',
    SMTP_FROM: 'QR Album <noreply@verified.example.com>',
    SMTP_PORT: '465',
  });

  assert.deepEqual(config, {
    provider: 'brevo',
    host: BREVO_SMTP_HOST,
    port: 465,
    secure: true,
    auth: {
      user: 'brevo-login@example.com',
      pass: 'xsmtpsib-secret',
    },
    from: 'QR Album <noreply@verified.example.com>',
  });
});

test('sendOtpEmail falls back to devMode when SMTP is not configured', async () => {
  const result = await sendOtpEmail(
    { to: 'guest@example.com', otp: '123456', name: 'Guest' },
    { config: null, transporter: null }
  );

  assert.deepEqual(result, { delivered: false, devMode: true });
});

test('sendOtpEmail sends OTP message via configured Brevo transporter', async () => {
  let sentMail = null;
  const mockTransporter = {
    async sendMail(mailOptions) {
      sentMail = mailOptions;
      return { messageId: 'brevo-msg-1' };
    },
  };

  const config = getSmtpConfig({
    SMTP_PROVIDER: 'brevo',
    SMTP_HOST: BREVO_SMTP_HOST,
    SMTP_PORT: '587',
    SMTP_USER: 'login@example.com',
    SMTP_PASS: 'xsmtpsib-key',
    SMTP_FROM: 'QR Album <verified@example.com>',
  });

  const result = await sendOtpEmail(
    { to: 'recipient@example.com', otp: '654321', name: 'Asha' },
    { config, transporter: mockTransporter }
  );

  assert.deepEqual(result, { delivered: true, devMode: false, provider: 'brevo' });
  assert.equal(sentMail.from, 'QR Album <verified@example.com>');
  assert.equal(sentMail.to, 'recipient@example.com');
  assert.equal(sentMail.subject, 'Your QR Album Verification Code');
  assert.match(sentMail.text, /654321/);
  assert.match(sentMail.html, /654321/);
  assert.match(sentMail.html, /Asha/);
});

test('sendOtpEmail sends OTP message via Brevo HTTPS API when BREVO_API_KEY is set', async () => {
  const { getBrevoApiConfig } = require('../src/services/emailService');
  const brevoConfig = getBrevoApiConfig({
    BREVO_API_KEY: 'xkeysib-test-api-key',
    SMTP_FROM: 'QR Album <verified@example.com>',
  });

  let capturedUrl = '';
  let capturedOptions = null;
  const mockFetch = async (url, options) => {
    capturedUrl = url;
    capturedOptions = options;
    return {
      ok: true,
      status: 201,
      async text() {
        return JSON.stringify({ messageId: '<msg-1>' });
      },
    };
  };

  const result = await sendOtpEmail(
    { to: 'user@example.com', otp: '987654', name: 'Riya' },
    { brevoConfig, fetchImpl: mockFetch }
  );

  assert.deepEqual(result, { delivered: true, devMode: false, provider: 'brevo-api' });
  assert.equal(capturedUrl, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(capturedOptions.method, 'POST');
  assert.equal(capturedOptions.headers['api-key'], 'xkeysib-test-api-key');

  const body = JSON.parse(capturedOptions.body);
  assert.deepEqual(body.sender, { name: 'QR Album', email: 'verified@example.com' });
  assert.deepEqual(body.to, [{ email: 'user@example.com', name: 'Riya' }]);
  assert.match(body.textContent, /987654/);
  assert.match(body.htmlContent, /987654/);
});
