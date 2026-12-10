const express = require('express');
const {
  requestOtp,
  verifyOtp,
  getMe,
  updateProfile,
  updateCloudinarySettings,
} = require('../controllers/authController');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.post('/request-otp', requestOtp);
router.post('/verify-otp', verifyOtp);
router.get('/me', requireAuth, getMe);
router.patch('/profile', requireAuth, updateProfile);
router.put('/cloudinary', requireAuth, updateCloudinarySettings);

module.exports = router;
