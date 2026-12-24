const fs = require('fs');
const path = require('path');
const { v2: cloudinary } = require('cloudinary');
const { decryptText } = require('../utils/crypto');

const LOCAL_UPLOADS_DIR = path.join(__dirname, '..', '..', 'uploads');

function canUsePlatformCloudinary(user) {
  if (process.env.ALLOW_SHARED_PLATFORM_CLOUDINARY === 'true') {
    return true;
  }
  if (user?.role === 'admin') {
    return true;
  }
  const allowedEmails = String(process.env.PLATFORM_CLOUDINARY_ALLOWED_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const userEmail = String(user?.email || '').trim().toLowerCase();
  return Boolean(userEmail && allowedEmails.includes(userEmail));
}

function resolveCloudinaryCredentials(user) {
  if (
    user?.cloudinaryConfig?.enabled &&
    user.cloudinaryConfig.cloudName &&
    user.cloudinaryConfig.apiKey &&
    user.cloudinaryConfig.apiSecretEncrypted
  ) {
    return {
      cloud_name: user.cloudinaryConfig.cloudName,
      api_key: user.cloudinaryConfig.apiKey,
      api_secret: decryptText(user.cloudinaryConfig.apiSecretEncrypted),
    };
  }

  if (
    canUsePlatformCloudinary(user) &&
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
  ) {
    return {
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
    };
  }

  return null;
}

async function verifyCloudinaryCredentials({ cloudName, apiKey, apiSecret }) {
  try {
    await cloudinary.api.ping({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
    });
    return { valid: true };
  } catch (err) {
    const status = err?.error?.http_code || err?.http_code;
    const rawMsg = err?.error?.message || err?.message || 'Cloudinary rejected these credentials.';
    return {
      valid: false,
      status,
      message:
        status === 401 || status === 403
          ? `Cloudinary rejected these credentials (${status}): please double-check your Cloud Name, API Key, API Secret, and make sure your Cloudinary account email is verified.`
          : `Could not verify Cloudinary credentials: ${rawMsg}`,
    };
  }
}

/**
 * Upload a media buffer (image, video, or audio) to Cloudinary (customer-specific or platform default),
 * or fall back to local /uploads storage in development when Cloudinary is not configured.
 */
async function uploadMediaBuffer({ buffer, originalName, albumSlug, user, baseUrl, mediaType = 'image' }) {
  const creds = resolveCloudinaryCredentials(user);

  if (creds) {
    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          cloud_name: creds.cloud_name,
          api_key: creds.api_key,
          api_secret: creds.api_secret,
          secure: true,
          folder: `qralbum/${user._id}/${albumSlug}`,
          resource_type: 'auto',
        },
        (error, uploadResult) => {
          if (error) {
            const httpCode = error.http_code || error.error?.http_code;
            const wrapped = new Error(
              httpCode === 401 || httpCode === 403
                ? `Cloudinary upload rejected (${httpCode}): please verify or disable your Cloudinary settings in the Dashboard.`
                : `Cloudinary upload failed: ${error.message || 'Unknown error'}`
            );
            wrapped.statusCode = httpCode === 401 || httpCode === 403 ? 400 : 502;
            return reject(wrapped);
          }
          return resolve(uploadResult);
        }
      );
      stream.end(buffer);
    });

    return {
      url: result.secure_url,
      publicId: result.public_id,
      originalName,
      mediaType,
      storageType: 'cloudinary',
    };
  }

  if (!creds && process.env.NODE_ENV === 'production') {
    const err = new Error(
      'Cloudinary account required: please connect your own free Cloudinary credentials in Dashboard → Connect Cloudinary before uploading media.'
    );
    err.statusCode = 400;
    throw err;
  }

  // Local fallback for development without Cloudinary credentials
  const albumDir = path.join(LOCAL_UPLOADS_DIR, albumSlug);
  fs.mkdirSync(albumDir, { recursive: true });
  const ext = path.extname(originalName) || '.jpg';
  const safeBase = path.basename(originalName, ext).replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${safeBase}${ext}`;
  const filePath = path.join(albumDir, fileName);
  fs.writeFileSync(filePath, buffer);

  const relativePath = `/uploads/${albumSlug}/${fileName}`;
  return {
    url: baseUrl ? `${baseUrl}${relativePath}` : relativePath,
    publicId: `local:${albumSlug}/${fileName}`,
    originalName,
    mediaType,
    storageType: 'local',
  };
}

async function deleteImageAsset({ publicId, storageType, user, mediaType = 'image' }) {
  if (!publicId) return;

  if (storageType === 'local' || publicId.startsWith('local:')) {
    const rel = publicId.replace(/^local:/, '');
    const filePath = path.join(LOCAL_UPLOADS_DIR, rel);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    return;
  }

  const creds = resolveCloudinaryCredentials(user);
  if (!creds) return;

  const resourceType = mediaType === 'video' || mediaType === 'audio' ? 'video' : 'image';
  await cloudinary.uploader
    .destroy(publicId, {
      resource_type: resourceType,
      cloud_name: creds.cloud_name,
      api_key: creds.api_key,
      api_secret: creds.api_secret,
    })
    .catch((err) => {
      console.warn(`Cloudinary destroy warning for ${publicId}:`, err.message);
    });
}

module.exports = {
  verifyCloudinaryCredentials,
  uploadMediaBuffer,
  uploadImageBuffer: uploadMediaBuffer,
  deleteImageAsset,
  LOCAL_UPLOADS_DIR,
};
