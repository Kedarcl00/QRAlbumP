const {
  createEnhancementPreview,
  saveEnhancedPhoto,
  discardTempPreview,
} = require('../services/photo-enhancement.service');

function buildBackendBaseUrl(req) {
  return `${req.protocol}://${req.get('host')}`;
}

function sanitizeAlbumForOwner(album) {
  const obj = typeof album.toObject === 'function' ? album.toObject() : { ...album };
  delete obj.passwordHash;
  if (Array.isArray(obj.images)) {
    obj.images = [...obj.images].sort((a, b) => a.order - b.order);
  }
  return obj;
}

async function previewEnhancement(req, res, next) {
  try {
    const { id: albumId, imageId } = req.params;
    const adjustments = req.body?.adjustments || req.body || {};

    const result = await createEnhancementPreview({
      ownerId: req.user._id,
      albumId,
      photoId: imageId,
      adjustments,
    });

    return res.json({
      success: true,
      message: 'Enhancement preview generated.',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

async function saveEnhancement(req, res, next) {
  try {
    const { id: albumId, imageId } = req.params;
    const { adjustments, previewId } = req.body || {};
    const baseUrl = buildBackendBaseUrl(req);

    const result = await saveEnhancedPhoto({
      ownerId: req.user._id,
      albumId,
      photoId: imageId,
      adjustments,
      previewId,
      user: req.user,
      baseUrl,
    });

    return res.status(201).json({
      success: true,
      message: 'Enhanced photo saved to album.',
      data: {
        album: sanitizeAlbumForOwner(result.album),
        savedImage: result.savedImage,
        adjustments: result.adjustments,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function discardEnhancementPreview(req, res, next) {
  try {
    const { id: albumId, imageId, previewId } = req.params;

    const discarded = discardTempPreview({
      previewId,
      ownerId: req.user._id,
      albumId,
      photoId: imageId,
    });

    return res.json({
      success: true,
      message: discarded ? 'Temporary preview discarded.' : 'Preview already cleared.',
      data: { discarded },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  previewEnhancement,
  saveEnhancement,
  discardEnhancementPreview,
};
