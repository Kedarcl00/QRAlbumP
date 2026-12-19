const User = require('../models/User');
const { generateOtp, hashOtp, encryptText, decryptText } = require('../utils/crypto');
const { sendOtpEmail } = require('../services/emailService');
const { verifyCloudinaryCredentials } = require('../services/cloudinaryService');
const { signToken } = require('../middleware/auth');

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes

async function requestOtp(req, res, next) {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const name = String(req.body.name || '').trim();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
    }

    const otp = generateOtp();
    const otpHash = hashOtp(otp);
    const otpExpiresAt = new Date(Date.now() + OTP_TTL_MS);

    let user = await User.findOne({ email });
    if (!user) {
      user = new User({
        email,
        name: name || email.split('@')[0],
      });
    } else if (name) {
      user.name = name;
    }

    user.otpHash = otpHash;
    user.otpExpiresAt = otpExpiresAt;
    await user.save();

    const mailResult = await sendOtpEmail({ to: email, otp, name: user.name });

    const payload = {
      success: true,
      message: mailResult.devMode
        ? 'Verification code generated (dev mode: check response or server console).'
        : 'Verification code sent to your email.',
      data: {
        email: user.email,
        expiresInSeconds: OTP_TTL_MS / 1000,
      },
    };

    if (mailResult.devMode && process.env.NODE_ENV !== 'production') {
      payload.data.devOtp = otp;
    }

    return res.json(payload);
  } catch (err) {
    return next(err);
  }
}

async function verifyOtp(req, res, next) {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const otp = String(req.body.otp || '').trim();

    if (!email || !otp) {
      return res.status(400).json({ success: false, message: 'Email and OTP are required.' });
    }

    const user = await User.findOne({ email });
    if (!user || !user.otpHash || !user.otpExpiresAt) {
      return res.status(400).json({ success: false, message: 'No active OTP found. Please request a new code.' });
    }

    if (user.otpExpiresAt.getTime() < Date.now()) {
      return res.status(400).json({ success: false, message: 'OTP has expired. Please request a new code.' });
    }

    if (hashOtp(otp) !== user.otpHash) {
      return res.status(401).json({ success: false, message: 'Invalid verification code.' });
    }

    user.isVerified = true;
    user.otpHash = null;
    user.otpExpiresAt = null;
    await user.save();

    const token = signToken(user);

    return res.json({
      success: true,
      message: 'Email verified successfully.',
      data: {
        token,
        user: user.toSafeJSON(),
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function getMe(req, res) {
  return res.json({
    success: true,
    data: req.user.toSafeJSON(),
  });
}

async function updateProfile(req, res, next) {
  try {
    const name = String(req.body.name || '').trim();
    if (!name) {
      return res.status(400).json({ success: false, message: 'Name cannot be empty.' });
    }
    req.user.name = name;
    await req.user.save();

    return res.json({
      success: true,
      message: 'Profile updated.',
      data: req.user.toSafeJSON(),
    });
  } catch (err) {
    return next(err);
  }
}

async function updateCloudinarySettings(req, res, next) {
  try {
    const cloudName = String(req.body.cloudName || '').trim();
    const apiKey = String(req.body.apiKey || '').trim();
    const apiSecret = String(req.body.apiSecret || '').trim();
    const enabled = req.body.enabled !== false;

    if (enabled && (!cloudName || !apiKey || (!apiSecret && !req.user.cloudinaryConfig?.apiSecretEncrypted))) {
      return res.status(400).json({
        success: false,
        message: 'Cloud Name, API Key, and API Secret are required to enable custom Cloudinary storage.',
      });
    }

    if (enabled) {
      const secretToVerify = apiSecret || decryptText(req.user.cloudinaryConfig.apiSecretEncrypted);
      const check = await verifyCloudinaryCredentials({
        cloudName,
        apiKey,
        apiSecret: secretToVerify,
      });
      if (!check.valid) {
        return res.status(400).json({
          success: false,
          message: check.message,
        });
      }
    }

    req.user.cloudinaryConfig = {
      cloudName,
      apiKey,
      apiSecretEncrypted: apiSecret
        ? encryptText(apiSecret)
        : req.user.cloudinaryConfig?.apiSecretEncrypted || '',
      enabled,
    };

    await req.user.save();

    return res.json({
      success: true,
      message: enabled
        ? 'Custom Cloudinary credentials saved securely on the server.'
        : 'Custom Cloudinary storage disabled.',
      data: req.user.toSafeJSON(),
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  requestOtp,
  verifyOtp,
  getMe,
  updateProfile,
  updateCloudinarySettings,
};
