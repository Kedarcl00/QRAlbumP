const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const sharp = require('sharp');

const Album = require('../src/models/Album');
const { LOCAL_UPLOADS_DIR } = require('../src/services/cloudinaryService');
const {
  validateEnhancementSettings,
  enhanceImageBuffer,
  createEnhancementPreview,
  saveEnhancedPhoto,
  discardTempPreview,
  getTempPreviewMeta,
} = require('../src/services/photo-enhancement.service');

async function createSampleImage(format = 'jpeg', width = 120, height = 90) {
  const base = sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 140, g: 95, b: 60 },
    },
  });
  if (format === 'png') return base.png().toBuffer();
  if (format === 'webp') return base.webp().toBuffer();
  return base.jpeg().toBuffer();
}

test('validateEnhancementSettings returns defaults and validates bounds', () => {
  const defaults = validateEnhancementSettings({});
  assert.deepEqual(defaults, {
    brightness: 1.0,
    contrast: 1.0,
    saturation: 1.0,
    sharpness: 1.0,
    warmth: 0.0,
    colorCorrection: false,
  });

  const valid = validateEnhancementSettings({
    brightness: 1.25,
    contrast: 1.4,
    saturation: 0.8,
    sharpness: 2.0,
    warmth: -0.15,
    colorCorrection: true,
  });
  assert.equal(valid.brightness, 1.25);
  assert.equal(valid.colorCorrection, true);

  assert.throws(() => validateEnhancementSettings({ brightness: 3.5 }), /brightness must be between/);
  assert.throws(() => validateEnhancementSettings({ contrast: 0.1 }), /contrast must be between/);
  assert.throws(() => validateEnhancementSettings({ saturation: -0.5 }), /saturation must be between/);
  assert.throws(() => validateEnhancementSettings({ sharpness: 5.0 }), /sharpness must be between/);
  assert.throws(() => validateEnhancementSettings({ warmth: 0.9 }), /warmth must be between/);
  assert.throws(() => validateEnhancementSettings({ brightness: 'abc' }), /finite number/);
  assert.throws(() => validateEnhancementSettings({ colorCorrection: 'yes' }), /boolean/);
});

test('enhanceImageBuffer applies brightness, contrast, saturation, sharpness, and color correction', async () => {
  const input = await createSampleImage('jpeg', 160, 120);

  const operations = [
    { brightness: 1.5 },
    { contrast: 1.6 },
    { saturation: 0.0 },
    { sharpness: 2.5 },
    { sharpness: 0.3 },
    { warmth: 0.25 },
    { colorCorrection: true },
  ];

  for (const op of operations) {
    const result = await enhanceImageBuffer(input, op, { forPreview: false });
    assert.equal(result.format, 'jpeg');
    assert.equal(result.mimeType, 'image/jpeg');
    assert.ok(Buffer.isBuffer(result.buffer) && result.buffer.length > 0);
    const meta = await sharp(result.buffer).metadata();
    assert.equal(meta.width, 160);
    assert.equal(meta.height, 120);
  }
});

test('enhanceImageBuffer supports JPEG, PNG, and WebP formats', async () => {
  for (const fmt of ['jpeg', 'png', 'webp']) {
    const input = await createSampleImage(fmt, 100, 80);
    const result = await enhanceImageBuffer(input, { brightness: 1.2 });
    assert.equal(result.format, fmt);
    assert.equal(result.mimeType, `image/${fmt}`);
    const meta = await sharp(result.buffer).metadata();
    assert.equal(meta.format, fmt);
  }
});

test('enhanceImageBuffer handles large images (preview resize vs full-res save) and rejects corrupt buffers', async () => {
  const largeBuffer = await createSampleImage('jpeg', 2400, 1800);

  const previewRes = await enhanceImageBuffer(largeBuffer, { contrast: 1.2 }, { forPreview: true });
  const previewMeta = await sharp(previewRes.buffer).metadata();
  assert.ok(previewMeta.width <= 1600 && previewMeta.height <= 1600);

  const fullRes = await enhanceImageBuffer(largeBuffer, { contrast: 1.2 }, { forPreview: false });
  const fullMeta = await sharp(fullRes.buffer).metadata();
  assert.equal(fullMeta.width, 2400);
  assert.equal(fullMeta.height, 1800);

  await assert.rejects(
    () => enhanceImageBuffer(Buffer.from('not-an-image'), { brightness: 1.1 }),
    /Unsupported or corrupted image file/
  );
});

test('preview, discard, and save preserve original photo and enforce ownership', async () => {
  const ownerId = new mongoose.Types.ObjectId();
  const otherUserId = new mongoose.Types.ObjectId();
  const albumId = new mongoose.Types.ObjectId();
  const photoId = new mongoose.Types.ObjectId();
  const slug = `test-enhance-${Date.now()}`;

  const testAlbumDir = path.join(LOCAL_UPLOADS_DIR, slug);
  fs.mkdirSync(testAlbumDir, { recursive: true });
  const origFileName = 'original-sample.jpg';
  const origFilePath = path.join(testAlbumDir, origFileName);
  const origBuffer = await createSampleImage('jpeg', 200, 150);
  fs.writeFileSync(origFilePath, origBuffer);

  const origFindOne = Album.findOne;
  let savedCount = 0;

  const mockAlbum = {
    _id: albumId,
    userId: ownerId,
    publicSlug: slug,
    images: [
      {
        _id: photoId,
        url: `/uploads/${slug}/${origFileName}`,
        publicId: `local:${slug}/${origFileName}`,
        originalName: origFileName,
        caption: 'Sunset',
        description: 'Beach sunset',
        mediaType: 'image',
        mimeType: 'image/jpeg',
        order: 1,
        storageType: 'local',
      },
    ],
    save: async () => {
      savedCount += 1;
    },
  };
  mockAlbum.images.id = (id) => mockAlbum.images.find((i) => String(i._id) === String(id)) || null;

  Album.findOne = async (query) => {
    if (String(query._id) === String(albumId) && String(query.userId) === String(ownerId)) {
      return mockAlbum;
    }
    return null;
  };

  try {
    // Unauthorized user rejected
    await assert.rejects(
      () =>
        createEnhancementPreview({
          ownerId: otherUserId,
          albumId: String(albumId),
          photoId: String(photoId),
          adjustments: { brightness: 1.2 },
        }),
      /permission|not found/i
    );

    // Owner creates preview
    const preview = await createEnhancementPreview({
      ownerId,
      albumId: String(albumId),
      photoId: String(photoId),
      adjustments: { brightness: 1.3, contrast: 1.1 },
    });
    assert.ok(preview.previewId);
    assert.ok(preview.previewUrl.startsWith('data:image/jpeg;base64,'));

    // Non-owner cannot access or discard preview
    assert.throws(
      () =>
        getTempPreviewMeta({
          previewId: preview.previewId,
          ownerId: otherUserId,
          albumId: String(albumId),
          photoId: String(photoId),
        }),
      /permission/i
    );

    // Owner discards preview
    const discarded = discardTempPreview({
      previewId: preview.previewId,
      ownerId,
      albumId: String(albumId),
      photoId: String(photoId),
    });
    assert.equal(discarded, true);

    // Create another preview and save it
    const preview2 = await createEnhancementPreview({
      ownerId,
      albumId: String(albumId),
      photoId: String(photoId),
      adjustments: { brightness: 1.2, saturation: 1.3, colorCorrection: true },
    });

    const saveResult = await saveEnhancedPhoto({
      ownerId,
      albumId: String(albumId),
      photoId: String(photoId),
      previewId: preview2.previewId,
      adjustments: { brightness: 1.2, saturation: 1.3, colorCorrection: true },
      user: { _id: ownerId },
      baseUrl: 'http://localhost:5000',
    });

    assert.equal(savedCount, 1);
    assert.equal(mockAlbum.images.length, 2);
    // Original photo is untouched
    assert.equal(String(mockAlbum.images[0]._id), String(photoId));
    assert.equal(mockAlbum.images[0].publicId, `local:${slug}/${origFileName}`);
    assert.ok(fs.existsSync(origFilePath));
    // Enhanced photo is added right after original
    assert.equal(saveResult.savedImage.originalName, 'original-sample-enhanced.jpg');
    assert.equal(saveResult.savedImage.caption, 'Sunset (Enhanced)');
    // Temp preview was cleaned up on save
    assert.equal(
      getTempPreviewMeta({
        previewId: preview2.previewId,
        ownerId,
        albumId: String(albumId),
        photoId: String(photoId),
      }),
      null
    );
  } finally {
    Album.findOne = origFindOne;
    fs.rmSync(testAlbumDir, { recursive: true, force: true });
  }
});
