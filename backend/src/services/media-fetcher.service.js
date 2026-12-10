const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const sharp = require('sharp');
const Album = require('../models/Album');
const { LOCAL_UPLOADS_DIR } = require('./cloudinaryService');
const { getAiConfig } = require('../config/ai.config');

/**
 * Verifies album ownership and photo membership, retrieves the authorized image bytes
 * (from local storage or Cloudinary), validates it, and optimizes it with Sharp.
 */
async function fetchAuthorizedPhotoBuffer({ ownerId, albumId, photoId }) {
  if (!mongoose.Types.ObjectId.isValid(albumId) || !mongoose.Types.ObjectId.isValid(photoId)) {
    const err = new Error('Invalid albumId or photoId.');
    err.statusCode = 400;
    throw err;
  }

  const album = await Album.findOne({ _id: albumId, userId: ownerId });
  if (!album) {
    const err = new Error('Album not found or you do not have permission to access it.');
    err.statusCode = 404;
    throw err;
  }

  const photo = album.images.id(photoId);
  if (!photo) {
    const err = new Error('Photograph not found in this album.');
    err.statusCode = 404;
    throw err;
  }

  if (photo.mediaType && photo.mediaType !== 'image') {
    const err = new Error('AI Photo Analyzer currently supports image files only.');
    err.statusCode = 400;
    throw err;
  }

  let rawBuffer;

  if (photo.storageType === 'local' || String(photo.publicId || '').startsWith('local:')) {
    const rel = String(photo.publicId).replace(/^local:/, '');
    const resolved = path.resolve(LOCAL_UPLOADS_DIR, rel);
    const uploadsRoot = path.resolve(LOCAL_UPLOADS_DIR);
    if (!resolved.startsWith(uploadsRoot + path.sep) || !fs.existsSync(resolved)) {
      const err = new Error('Local image file could not be found.');
      err.statusCode = 404;
      throw err;
    }
    rawBuffer = fs.readFileSync(resolved);
  } else {
    const parsedUrl = new URL(photo.url);
    const allowedHosts = new Set(['res.cloudinary.com', 'localhost', '127.0.0.1']);
    if (!allowedHosts.has(parsedUrl.hostname)) {
      const err = new Error('Untrusted image host.');
      err.statusCode = 400;
      throw err;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(photo.url, { signal: controller.signal });
      if (!response.ok) {
        const err = new Error(`Could not retrieve image from storage (HTTP ${response.status}).`);
        err.statusCode = 502;
        throw err;
      }
      rawBuffer = Buffer.from(await response.arrayBuffer());
    } finally {
      clearTimeout(timer);
    }
  }

  const { maxImageBytes } = getAiConfig();
  if (rawBuffer.length > maxImageBytes * 4) {
    const err = new Error('Image is too large for AI processing.');
    err.statusCode = 400;
    throw err;
  }

  // Validate and resize with Sharp so AI payload stays fast and within free-tier limits
  const processedBuffer = await sharp(rawBuffer)
    .rotate()
    .resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toBuffer();

  return {
    album,
    photo,
    buffer: processedBuffer,
    mimeType: 'image/jpeg',
  };
}

module.exports = { fetchAuthorizedPhotoBuffer };
