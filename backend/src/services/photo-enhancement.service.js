const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const sharp = require('sharp');
const Album = require('../models/Album');
const { LOCAL_UPLOADS_DIR, uploadMediaBuffer } = require('./cloudinaryService');

const TMP_ENHANCE_DIR = path.join(LOCAL_UPLOADS_DIR, '.tmp-enhance');
const TMP_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MAX_INPUT_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_DIMENSION_PX = 12000;
const PREVIEW_MAX_PX = 1600;

const ENHANCEMENT_LIMITS = {
  brightness: { min: 0.5, max: 2.0, default: 1.0 },
  contrast: { min: 0.5, max: 2.0, default: 1.0 },
  saturation: { min: 0.0, max: 2.0, default: 1.0 },
  sharpness: { min: 0.0, max: 3.0, default: 1.0 },
  warmth: { min: -0.3, max: 0.3, default: 0.0 },
  colorCorrection: { default: false },
};

const SUPPORTED_OUTPUT_FORMATS = new Set(['jpeg', 'jpg', 'png', 'webp']);

function createHttpError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

/**
 * Validates and normalizes enhancement adjustment parameters.
 * Rejects non-numeric or out-of-range values with a 400 error.
 */
function validateEnhancementSettings(raw = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw createHttpError('Adjustment settings must be an object.', 400);
  }

  const numericKeys = ['brightness', 'contrast', 'saturation', 'sharpness', 'warmth'];
  const validated = {};

  for (const key of numericKeys) {
    const { min, max, default: def } = ENHANCEMENT_LIMITS[key];
    if (raw[key] === undefined || raw[key] === null || raw[key] === '') {
      validated[key] = def;
      continue;
    }
    const num = typeof raw[key] === 'number' ? raw[key] : Number(raw[key]);
    if (!Number.isFinite(num)) {
      throw createHttpError(`Invalid ${key} value: must be a finite number.`, 400);
    }
    if (num < min || num > max) {
      throw createHttpError(
        `${key} must be between ${min} and ${max} (received ${num}).`,
        400
      );
    }
    validated[key] = Math.round(num * 1000) / 1000;
  }

  if (raw.colorCorrection === undefined || raw.colorCorrection === null) {
    validated.colorCorrection = ENHANCEMENT_LIMITS.colorCorrection.default;
  } else if (typeof raw.colorCorrection === 'boolean') {
    validated.colorCorrection = raw.colorCorrection;
  } else if (raw.colorCorrection === 'true' || raw.colorCorrection === 'false') {
    validated.colorCorrection = raw.colorCorrection === 'true';
  } else {
    throw createHttpError('Invalid colorCorrection value: must be a boolean.', 400);
  }

  return validated;
}

/**
 * Verifies album ownership, photo membership, and retrieves the raw original image buffer
 * without modifying or overwriting the original asset.
 */
async function fetchRawAuthorizedPhoto({ ownerId, albumId, photoId }) {
  if (!mongoose.Types.ObjectId.isValid(albumId) || !mongoose.Types.ObjectId.isValid(photoId)) {
    throw createHttpError('Invalid albumId or photoId.', 400);
  }

  const album = await Album.findOne({ _id: albumId, userId: ownerId });
  if (!album) {
    throw createHttpError('Album not found or you do not have permission to access it.', 404);
  }

  const photo = album.images.id(photoId);
  if (!photo) {
    throw createHttpError('Photograph not found in this album.', 404);
  }

  if (photo.mediaType && photo.mediaType !== 'image') {
    throw createHttpError('Photo enhancement supports image files only.', 400);
  }

  let rawBuffer;
  if (photo.storageType === 'local' || String(photo.publicId || '').startsWith('local:')) {
    const rel = String(photo.publicId).replace(/^local:/, '');
    const resolved = path.resolve(LOCAL_UPLOADS_DIR, rel);
    const uploadsRoot = path.resolve(LOCAL_UPLOADS_DIR);
    if (!resolved.startsWith(uploadsRoot + path.sep) || !fs.existsSync(resolved)) {
      throw createHttpError('Local image file could not be found.', 404);
    }
    rawBuffer = fs.readFileSync(resolved);
  } else {
    let parsedUrl;
    try {
      parsedUrl = new URL(photo.url);
    } catch {
      throw createHttpError('Invalid image storage URL.', 400);
    }

    const allowedHosts = new Set(['res.cloudinary.com', 'localhost', '127.0.0.1']);
    if (!allowedHosts.has(parsedUrl.hostname)) {
      throw createHttpError('Untrusted image host.', 400);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(photo.url, { signal: controller.signal });
      if (!response.ok) {
        throw createHttpError(
          `Could not retrieve image from storage (HTTP ${response.status}).`,
          502
        );
      }
      rawBuffer = Buffer.from(await response.arrayBuffer());
    } finally {
      clearTimeout(timer);
    }
  }

  if (!rawBuffer || rawBuffer.length === 0) {
    throw createHttpError('Retrieved image is empty.', 400);
  }

  if (rawBuffer.length > MAX_INPUT_BYTES) {
    throw createHttpError('Image exceeds maximum allowed size (50 MB) for processing.', 400);
  }

  return { album, photo, rawBuffer };
}

/**
 * Pure, reusable Sharp image enhancement processor.
 * Designed for both single-photo editing and future bulk batch processing.
 */
async function enhanceImageBuffer(inputBuffer, rawAdjustments = {}, options = {}) {
  if (!Buffer.isBuffer(inputBuffer) || inputBuffer.length === 0) {
    throw createHttpError('Input image buffer is required.', 400);
  }
  if (inputBuffer.length > MAX_INPUT_BYTES) {
    throw createHttpError('Image exceeds maximum allowed size (50 MB) for processing.', 400);
  }

  const adjustments = validateEnhancementSettings(rawAdjustments);
  const { forPreview = false, maxPreviewPx = PREVIEW_MAX_PX } = options;

  let metadata;
  try {
    metadata = await sharp(inputBuffer, { failOn: 'error' }).metadata();
  } catch {
    throw createHttpError('Unsupported or corrupted image file.', 400);
  }

  if (!metadata.width || !metadata.height) {
    throw createHttpError('Unable to read image dimensions.', 400);
  }

  if (metadata.width > MAX_DIMENSION_PX || metadata.height > MAX_DIMENSION_PX) {
    throw createHttpError(
      `Image dimensions exceed maximum supported size (${MAX_DIMENSION_PX}px).`,
      400
    );
  }

  let pipeline = sharp(inputBuffer).rotate();

  if (forPreview) {
    pipeline = pipeline.resize({
      width: maxPreviewPx,
      height: maxPreviewPx,
      fit: 'inside',
      withoutEnlargement: true,
    });
  }

  // 1. Basic color correction (tonal normalization)
  if (adjustments.colorCorrection) {
    pipeline = pipeline.normalize();
  }

  // 2. Warmth / cool color balance via 3x3 channel recombination matrix
  if (adjustments.warmth !== 0) {
    const w = adjustments.warmth;
    const rGain = 1 + w * 0.35;
    const bGain = 1 - w * 0.35;
    pipeline = pipeline.recomb([
      [rGain, 0, 0],
      [0, 1, 0],
      [0, 0, bGain],
    ]);
  }

  // 3. Brightness and saturation
  if (adjustments.brightness !== 1.0 || adjustments.saturation !== 1.0) {
    pipeline = pipeline.modulate({
      brightness: adjustments.brightness,
      saturation: adjustments.saturation,
    });
  }

  // 4. Contrast (linear transform centered at mid-gray 128)
  if (adjustments.contrast !== 1.0) {
    const c = adjustments.contrast;
    const offset = -(128 * c) + 128;
    pipeline = pipeline.linear(c, offset);
  }

  // 5. Sharpness
  if (adjustments.sharpness > 1.0) {
    const sigma = 0.7 + (adjustments.sharpness - 1.0) * 1.1;
    pipeline = pipeline.sharpen({ sigma });
  } else if (adjustments.sharpness < 1.0) {
    const blurSigma = 0.3 + (1.0 - adjustments.sharpness) * 1.4;
    pipeline = pipeline.blur(blurSigma);
  }

  // Preserve supported output format (jpeg, png, webp); convert gif/tiff to jpeg
  const inputFormat = (metadata.format || 'jpeg').toLowerCase();
  const outputFormat = SUPPORTED_OUTPUT_FORMATS.has(inputFormat)
    ? inputFormat === 'jpg'
      ? 'jpeg'
      : inputFormat
    : 'jpeg';

  if (outputFormat === 'png') {
    pipeline = pipeline.png({ compressionLevel: 8 });
  } else if (outputFormat === 'webp') {
    pipeline = pipeline.webp({ quality: forPreview ? 84 : 92 });
  } else {
    pipeline = pipeline.jpeg({ quality: forPreview ? 84 : 92, mozjpeg: true });
  }

  const outputBuffer = await pipeline.toBuffer();
  const mimeType = `image/${outputFormat}`;

  return {
    buffer: outputBuffer,
    format: outputFormat,
    mimeType,
    adjustments,
  };
}

function cleanupExpiredTempPreviews() {
  if (!fs.existsSync(TMP_ENHANCE_DIR)) return;
  const now = Date.now();
  try {
    const entries = fs.readdirSync(TMP_ENHANCE_DIR);
    for (const entry of entries) {
      const fullPath = path.join(TMP_ENHANCE_DIR, entry);
      try {
        const stat = fs.statSync(fullPath);
        if (now - stat.mtimeMs > TMP_TTL_MS) {
          fs.unlinkSync(fullPath);
        }
      } catch {
        // Ignore individual file cleanup errors
      }
    }
  } catch {
    // Ignore directory read errors
  }
}

function assertValidPreviewId(previewId) {
  if (typeof previewId !== 'string' || !/^[a-f0-9]{24}$/.test(previewId)) {
    throw createHttpError('Invalid previewId.', 400);
  }
}

function saveTempPreview({ ownerId, albumId, photoId, buffer, format, mimeType, adjustments }) {
  fs.mkdirSync(TMP_ENHANCE_DIR, { recursive: true });
  cleanupExpiredTempPreviews();

  const previewId = crypto.randomBytes(12).toString('hex');
  const ext = format === 'jpeg' ? 'jpg' : format;
  const imagePath = path.join(TMP_ENHANCE_DIR, `${previewId}.${ext}`);
  const metaPath = path.join(TMP_ENHANCE_DIR, `${previewId}.json`);

  fs.writeFileSync(imagePath, buffer);
  fs.writeFileSync(
    metaPath,
    JSON.stringify({
      previewId,
      ownerId: String(ownerId),
      albumId: String(albumId),
      photoId: String(photoId),
      ext,
      mimeType,
      adjustments,
      createdAt: Date.now(),
    })
  );

  return { previewId, imagePath, metaPath };
}

function getTempPreviewMeta({ previewId, ownerId, albumId, photoId }) {
  assertValidPreviewId(previewId);
  const metaPath = path.join(TMP_ENHANCE_DIR, `${previewId}.json`);
  if (!fs.existsSync(metaPath)) {
    return null;
  }

  let meta;
  try {
    meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  } catch {
    return null;
  }

  if (
    meta.ownerId !== String(ownerId) ||
    meta.albumId !== String(albumId) ||
    meta.photoId !== String(photoId)
  ) {
    throw createHttpError('You do not have permission to access this preview.', 403);
  }

  return meta;
}

function discardTempPreview({ previewId, ownerId, albumId, photoId }) {
  assertValidPreviewId(previewId);
  const meta = getTempPreviewMeta({ previewId, ownerId, albumId, photoId });
  if (!meta) {
    return false;
  }

  const imagePath = path.join(TMP_ENHANCE_DIR, `${previewId}.${meta.ext}`);
  const metaPath = path.join(TMP_ENHANCE_DIR, `${previewId}.json`);

  if (fs.existsSync(imagePath)) fs.unlinkSync(imagePath);
  if (fs.existsSync(metaPath)) fs.unlinkSync(metaPath);
  return true;
}

/**
 * Generates an enhanced preview for a single photo and stores a temporary preview artifact.
 */
async function createEnhancementPreview({ ownerId, albumId, photoId, adjustments }) {
  const validated = validateEnhancementSettings(adjustments);
  const { photo, rawBuffer } = await fetchRawAuthorizedPhoto({ ownerId, albumId, photoId });

  const enhanced = await enhanceImageBuffer(rawBuffer, validated, { forPreview: true });
  const { previewId } = saveTempPreview({
    ownerId,
    albumId,
    photoId,
    buffer: enhanced.buffer,
    format: enhanced.format,
    mimeType: enhanced.mimeType,
    adjustments: validated,
  });

  const dataUrl = `data:${enhanced.mimeType};base64,${enhanced.buffer.toString('base64')}`;

  return {
    previewId,
    photoId: String(photo._id),
    mimeType: enhanced.mimeType,
    adjustments: validated,
    previewUrl: dataUrl,
  };
}

/**
 * Processes the original photo at full resolution and saves the enhanced copy as a new
 * media item in the album without modifying or deleting the original photo.
 * Reusable for future bulk-editing queues.
 */
async function saveEnhancedPhoto({
  ownerId,
  albumId,
  photoId,
  adjustments,
  previewId,
  user,
  baseUrl,
}) {
  let effectiveAdjustments = adjustments;

  if (previewId) {
    const meta = getTempPreviewMeta({ previewId, ownerId, albumId, photoId });
    if (!effectiveAdjustments && meta?.adjustments) {
      effectiveAdjustments = meta.adjustments;
    }
  }

  const validated = validateEnhancementSettings(effectiveAdjustments || {});
  const { album, photo, rawBuffer } = await fetchRawAuthorizedPhoto({ ownerId, albumId, photoId });

  const enhanced = await enhanceImageBuffer(rawBuffer, validated, { forPreview: false });

  const origExt = path.extname(photo.originalName || '') || `.${enhanced.format === 'jpeg' ? 'jpg' : enhanced.format}`;
  const origBase = path.basename(photo.originalName || 'photo', origExt);
  const targetExt = enhanced.format === 'jpeg' ? '.jpg' : `.${enhanced.format}`;
  const enhancedOriginalName = `${origBase}-enhanced${targetExt}`;

  const uploaded = await uploadMediaBuffer({
    buffer: enhanced.buffer,
    originalName: enhancedOriginalName,
    albumSlug: album.publicSlug,
    user,
    baseUrl,
    mediaType: 'image',
  });

  // Insert enhanced photo right after the original and normalize ordering; original is never overwritten
  const originalIndex = album.images.findIndex((img) => String(img._id) === String(photo._id));
  const insertAt = originalIndex >= 0 ? originalIndex + 1 : album.images.length;

  const newItem = {
    url: uploaded.url,
    publicId: uploaded.publicId,
    originalName: enhancedOriginalName,
    caption: photo.caption ? `${photo.caption} (Enhanced)` : '',
    description: photo.description || '',
    mediaType: 'image',
    mimeType: enhanced.mimeType,
    order: insertAt + 1,
    uploadedAt: new Date(),
    storageType: uploaded.storageType,
  };

  album.images.splice(insertAt, 0, newItem);
  album.images.forEach((img, idx) => {
    img.order = idx + 1;
  });

  await album.save();

  if (previewId) {
    try {
      discardTempPreview({ previewId, ownerId, albumId, photoId });
    } catch {
      // Non-fatal if preview already expired
    }
  }

  const savedItem = album.images[insertAt];

  return {
    album,
    savedImage: savedItem,
    adjustments: validated,
  };
}

module.exports = {
  ENHANCEMENT_LIMITS,
  TMP_ENHANCE_DIR,
  validateEnhancementSettings,
  fetchRawAuthorizedPhoto,
  enhanceImageBuffer,
  createEnhancementPreview,
  saveEnhancedPhoto,
  discardTempPreview,
  getTempPreviewMeta,
};
