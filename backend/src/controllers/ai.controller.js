const mongoose = require('mongoose');
const Album = require('../models/Album');
const { PhotoAI, ALLOWED_CATEGORIES } = require('../models/PhotoAI');
const { fetchAuthorizedPhotoBuffer } = require('../services/media-fetcher.service');
const { analyzePhotoBuffer } = require('../services/photo-analysis.service');
const { generateCaptionsForBuffer } = require('../services/caption.service');
const { suggestLayoutForPhotos } = require('../services/layout.service');

async function analyzePhoto(req, res, next) {
  try {
    const albumId = String(req.body.albumId || '').trim();
    const photoId = String(req.body.photoId || '').trim();

    if (!albumId || !photoId) {
      return res.status(400).json({
        success: false,
        message: 'albumId and photoId are required.',
      });
    }

    const { buffer, mimeType } = await fetchAuthorizedPhotoBuffer({
      ownerId: req.user._id,
      albumId,
      photoId,
    });

    const analysis = await analyzePhotoBuffer({ buffer, mimeType });

    // Save as pending approval (never auto-modifies Album.images)
    const saved = await PhotoAI.findOneAndUpdate(
      { ownerId: req.user._id, albumId, photoId },
      {
        ownerId: req.user._id,
        albumId,
        photoId,
        category: analysis.category,
        caption: analysis.caption,
        description: analysis.description,
        tags: analysis.tags,
        provider: analysis.provider,
        model: analysis.model,
        aiProcessed: true,
        approved: false,
        processingStatus: 'completed',
        usage: analysis.usage,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return res.json({
      success: true,
      message: 'Photo analyzed. Review and approve to save.',
      data: saved,
    });
  } catch (err) {
    return next(err);
  }
}

const MAX_BULK_PHOTOS = 10;

async function analyzePhotos(req, res, next) {
  try {
    const albumId = String(req.body.albumId || '').trim();
    const rawIds = Array.isArray(req.body.photoIds) ? req.body.photoIds : [];
    const photoIds = Array.from(new Set(rawIds.map((id) => String(id || '').trim()).filter(Boolean)));

    if (!albumId || photoIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'albumId and a non-empty photoIds array are required.',
      });
    }

    if (photoIds.length > MAX_BULK_PHOTOS) {
      return res.status(400).json({
        success: false,
        message: `You can analyze at most ${MAX_BULK_PHOTOS} photographs per batch.`,
      });
    }

    const results = [];
    const errors = [];

    for (const photoId of photoIds) {
      try {
        const { buffer, mimeType } = await fetchAuthorizedPhotoBuffer({
          ownerId: req.user._id,
          albumId,
          photoId,
        });

        const analysis = await analyzePhotoBuffer({ buffer, mimeType });

        const saved = await PhotoAI.findOneAndUpdate(
          { ownerId: req.user._id, albumId, photoId },
          {
            ownerId: req.user._id,
            albumId,
            photoId,
            category: analysis.category,
            caption: analysis.caption,
            description: analysis.description,
            tags: analysis.tags,
            provider: analysis.provider,
            model: analysis.model,
            aiProcessed: true,
            approved: false,
            processingStatus: 'completed',
            usage: analysis.usage,
          },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        results.push(saved);
      } catch (err) {
        errors.push({
          photoId,
          message: err.message || 'Analysis failed.',
          retryable: Boolean(err.retryable || err.statusCode === 503 || err.statusCode === 429),
          statusCode: err.statusCode || 500,
        });
      }
    }

    return res.json({
      success: results.length > 0,
      message: `Analyzed ${results.length} of ${photoIds.length} photograph(s).`,
      data: {
        results,
        errors,
        summary: {
          requested: photoIds.length,
          succeeded: results.length,
          failed: errors.length,
        },
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function generateCaption(req, res, next) {
  try {
    const albumId = String(req.body.albumId || '').trim();
    const photoId = String(req.body.photoId || '').trim();
    const tone = req.body.tone || 'emotional';
    const language = req.body.language || 'English';
    const count = req.body.count || 3;

    if (!albumId || !photoId) {
      return res.status(400).json({
        success: false,
        message: 'albumId and photoId are required.',
      });
    }

    const { buffer, mimeType } = await fetchAuthorizedPhotoBuffer({
      ownerId: req.user._id,
      albumId,
      photoId,
    });

    const result = await generateCaptionsForBuffer({
      buffer,
      mimeType,
      tone,
      language,
      count,
    });

    return res.json({
      success: true,
      message: 'Captions generated. Edit or pick your favorite, then approve to save.',
      data: {
        albumId,
        photoId,
        caption: result.captions[0] || '',
        aiCaption: result.captions[0] || '',
        ...result,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function suggestLayout(req, res, next) {
  try {
    const albumId = String(req.body.albumId || '').trim();
    const rawIds = Array.isArray(req.body.photoIds) ? req.body.photoIds : [];
    const photoIds = Array.from(new Set(rawIds.map((id) => String(id || '').trim()).filter(Boolean)));

    if (!albumId || photoIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'albumId and at least one photoId are required.',
      });
    }

    if (photoIds.length > 6) {
      return res.status(400).json({
        success: false,
        message: 'Select up to 6 photographs for a page layout recommendation.',
      });
    }

    const buffers = [];
    for (const photoId of photoIds) {
      const { buffer } = await fetchAuthorizedPhotoBuffer({
        ownerId: req.user._id,
        albumId,
        photoId,
      });
      buffers.push(buffer);
    }

    const suggestion = await suggestLayoutForPhotos({ buffers, mimeType: 'image/jpeg' });

    // Store pending layout suggestion on the selected PhotoAI records
    await Promise.all(
      photoIds.map((photoId) =>
        PhotoAI.findOneAndUpdate(
          { ownerId: req.user._id, albumId, photoId },
          {
            $set: {
              suggestedLayout: suggestion.layout,
              background: suggestion.background,
              captionPosition: suggestion.captionPosition,
              provider: suggestion.provider,
              model: suggestion.model,
            },
            $setOnInsert: {
              ownerId: req.user._id,
              albumId,
              photoId,
              aiProcessed: false,
              approved: false,
              processingStatus: 'completed',
            },
          },
          { upsert: true }
        )
      )
    );

    return res.json({
      success: true,
      message: 'Layout recommendation ready. Preview and apply if desired.',
      data: {
        albumId,
        photoIds,
        ...suggestion,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function approveResult(req, res, next) {
  try {
    const albumId = String(req.body.albumId || '').trim();
    const photoId = String(req.body.photoId || '').trim();
    const applyToPhoto = Boolean(req.body.applyToPhoto);

    if (!mongoose.Types.ObjectId.isValid(albumId) || !mongoose.Types.ObjectId.isValid(photoId)) {
      return res.status(400).json({ success: false, message: 'Invalid albumId or photoId.' });
    }

    const album = await Album.findOne({ _id: albumId, userId: req.user._id });
    if (!album) {
      return res.status(404).json({ success: false, message: 'Album not found.' });
    }

    const photo = album.images.id(photoId);
    if (!photo) {
      return res.status(404).json({ success: false, message: 'Photograph not found in this album.' });
    }

    const categoryInput = String(req.body.category || 'Other').trim();
    const category = ALLOWED_CATEGORIES.includes(categoryInput) ? categoryInput : 'Other';
    const caption = String(req.body.caption || '').trim().slice(0, 250);
    const description = String(req.body.description || '').trim().slice(0, 600);
    const rawTags = Array.isArray(req.body.tags) ? req.body.tags : [];
    const tags = Array.from(
      new Set(rawTags.map((t) => String(t || '').trim().toLowerCase()).filter(Boolean))
    ).slice(0, 12);

    const updated = await PhotoAI.findOneAndUpdate(
      { ownerId: req.user._id, albumId, photoId },
      {
        $set: {
          category,
          caption,
          description,
          tags,
          approved: true,
          processingStatus: 'completed',
        },
        $setOnInsert: {
          ownerId: req.user._id,
          albumId,
          photoId,
          provider: 'manual',
          model: 'owner-edited',
          aiProcessed: true,
        },
      },
      { upsert: true, new: true }
    );

    if (applyToPhoto) {
      if (caption) photo.caption = caption.slice(0, 200);
      if (description) photo.description = description;
      await album.save();
    }

    return res.json({
      success: true,
      message: applyToPhoto
        ? 'AI result approved and applied to album photograph.'
        : 'AI result approved and saved.',
      data: {
        result: updated,
        appliedToPhoto: applyToPhoto,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function getAlbumResults(req, res, next) {
  try {
    const { albumId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(albumId)) {
      return res.status(400).json({ success: false, message: 'Invalid albumId.' });
    }

    const album = await Album.findOne({ _id: albumId, userId: req.user._id }).select('_id');
    if (!album) {
      return res.status(404).json({ success: false, message: 'Album not found.' });
    }

    const results = await PhotoAI.find({ ownerId: req.user._id, albumId }).sort({ updatedAt: -1 });
    return res.json({
      success: true,
      data: results,
    });
  } catch (err) {
    return next(err);
  }
}

async function deleteResult(req, res, next) {
  try {
    const { resultId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(resultId)) {
      return res.status(400).json({ success: false, message: 'Invalid resultId.' });
    }

    const deleted = await PhotoAI.findOneAndDelete({
      _id: resultId,
      ownerId: req.user._id,
    });

    if (!deleted) {
      return res.status(404).json({ success: false, message: 'AI result not found.' });
    }

    return res.json({
      success: true,
      message: 'AI result deleted.',
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  analyzePhoto,
  analyzePhotos,
  generateCaption,
  suggestLayout,
  approveResult,
  getAlbumResults,
  deleteResult,
};
