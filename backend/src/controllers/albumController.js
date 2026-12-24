const QRCode = require('qrcode');
const Album = require('../models/Album');
const {
  generatePublicSlug,
  hashAlbumPassword,
  verifyAlbumPassword,
} = require('../utils/crypto');
const { uploadMediaBuffer, deleteImageAsset } = require('../services/cloudinaryService');
const { detectMediaType } = require('../middleware/upload');

function buildPublicUrl(req, slug) {
  const configuredFrontends = String(process.env.FRONTEND_URL || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const requestOrigin =
    typeof req?.get === 'function' ? String(req.get('origin') || '').trim().replace(/\/+$/, '') : '';
  const frontendBase = configuredFrontends[0] || requestOrigin || 'http://localhost:4200';
  return `${frontendBase}/album/${slug}`;
}

function buildBackendBaseUrl(req) {
  return `${req.protocol}://${req.get('host')}`;
}

async function generateQrDataUrl(url) {
  return QRCode.toDataURL(url, {
    width: 480,
    margin: 2,
    color: {
      dark: '#1f1b18',
      light: '#ffffff',
    },
  });
}

function sortAlbumImages(album) {
  if (!album || !Array.isArray(album.images)) return [];
  return [...album.images].sort((a, b) => a.order - b.order);
}

function sanitizeAlbumForOwner(album) {
  const obj = typeof album.toObject === 'function' ? album.toObject() : { ...album };
  delete obj.passwordHash;
  obj.images = sortAlbumImages(obj);
  return obj;
}

function formatPublicAlbumPayload(album, { isOwnerPreview = false } = {}) {
  const sortedImages = sortAlbumImages(album);
  return {
    id: album._id,
    albumName: album.albumName,
    subtitle: album.subtitle,
    eventDate: album.eventDate,
    description: album.description,
    theme: album.theme,
    status: album.status,
    isPublic: album.isPublic,
    captionsEnabled: album.captionsEnabled !== false,
    isPasswordProtected: album.isPasswordProtected,
    isOwnerPreview,
    locked: false,
    coverImage: album.coverImage,
    coverConfig: album.coverConfig || {
      layout: 'classic-framed',
      tag: 'Digital Keepsake',
      title: '',
      subtitle: '',
      bgColor: '',
      textColor: '',
    },
    publicSlug: album.publicSlug,
    publicUrl: album.publicUrl,
    qrCode: album.qrCode,
    views: album.views,
    creatorName: album.userId?.name || 'QR Album Creator',
    createdAt: album.createdAt,
    images: sortedImages,
  };
}

async function createAlbum(req, res, next) {
  try {
    const albumName = String(req.body.albumName || '').trim();
    const subtitle = String(req.body.subtitle || '').trim();
    const eventDate = String(req.body.eventDate || '').trim();
    const description = String(req.body.description || '').trim();
    const theme = req.body.theme || 'classic-ivory';
    const status = req.body.status === 'published' ? 'published' : 'draft';
    const isPublic = req.body.isPublic !== false;
    const password = String(req.body.password || '').trim();
    const isPasswordProtected = Boolean(req.body.isPasswordProtected && password);

    if (!albumName) {
      return res.status(400).json({ success: false, message: 'Album name is required.' });
    }

    const publicSlug = generatePublicSlug();
    const publicUrl = buildPublicUrl(req, publicSlug);
    const qrCode = await generateQrDataUrl(publicUrl);

    const album = await Album.create({
      userId: req.user._id,
      albumName,
      subtitle,
      eventDate,
      description,
      theme,
      status,
      isPublic,
      isPasswordProtected,
      passwordHash: isPasswordProtected ? hashAlbumPassword(password) : '',
      publicSlug,
      publicUrl,
      qrCode,
      images: [],
    });

    return res.status(201).json({
      success: true,
      message: 'Album created successfully.',
      data: sanitizeAlbumForOwner(album),
    });
  } catch (err) {
    return next(err);
  }
}

async function getMyAlbums(req, res, next) {
  try {
    const albums = await Album.find({ userId: req.user._id }).sort({ createdAt: -1 });
    return res.json({
      success: true,
      data: albums.map((album) => sanitizeAlbumForOwner(album)),
    });
  } catch (err) {
    return next(err);
  }
}

async function getAlbumById(req, res, next) {
  try {
    const album = await Album.findOne({ _id: req.params.id, userId: req.user._id });
    if (!album) {
      return res.status(404).json({ success: false, message: 'Album not found.' });
    }

    return res.json({
      success: true,
      data: sanitizeAlbumForOwner(album),
    });
  } catch (err) {
    return next(err);
  }
}

async function updateAlbum(req, res, next) {
  try {
    const album = await Album.findOne({ _id: req.params.id, userId: req.user._id });
    if (!album) {
      return res.status(404).json({ success: false, message: 'Album not found.' });
    }

    const {
      albumName,
      subtitle,
      eventDate,
      description,
      theme,
      coverImage,
      coverConfig,
      status,
      isPublic,
      captionsEnabled,
      isPasswordProtected,
      password,
    } = req.body;

    if (albumName !== undefined) {
      const trimmed = String(albumName).trim();
      if (!trimmed) {
        return res.status(400).json({ success: false, message: 'Album name cannot be empty.' });
      }
      album.albumName = trimmed;
    }
    if (subtitle !== undefined) album.subtitle = String(subtitle).trim();
    if (eventDate !== undefined) album.eventDate = String(eventDate).trim();
    if (description !== undefined) album.description = String(description).trim();
    if (theme !== undefined) album.theme = theme;
    if (coverImage !== undefined) album.coverImage = String(coverImage).trim();
    if (coverConfig && typeof coverConfig === 'object') {
      const existing = album.coverConfig || {};
      album.coverConfig = {
        layout: ['classic-framed', 'full-bleed', 'minimal-typo'].includes(coverConfig.layout)
          ? coverConfig.layout
          : existing.layout || 'classic-framed',
        tag: coverConfig.tag !== undefined ? String(coverConfig.tag).trim() : existing.tag || 'Digital Keepsake',
        title: coverConfig.title !== undefined ? String(coverConfig.title).trim() : existing.title || '',
        subtitle: coverConfig.subtitle !== undefined ? String(coverConfig.subtitle).trim() : existing.subtitle || '',
        bgColor: coverConfig.bgColor !== undefined ? String(coverConfig.bgColor).trim() : existing.bgColor || '',
        textColor: coverConfig.textColor !== undefined ? String(coverConfig.textColor).trim() : existing.textColor || '',
      };
    }
    if (status === 'draft' || status === 'published') album.status = status;
    if (isPublic !== undefined) album.isPublic = Boolean(isPublic);
    if (captionsEnabled !== undefined) album.captionsEnabled = Boolean(captionsEnabled);

    if (isPasswordProtected !== undefined) {
      const enableLock = Boolean(isPasswordProtected);
      const trimmedPassword = String(password || '').trim();
      if (enableLock) {
        if (!trimmedPassword && !album.passwordHash) {
          return res.status(400).json({
            success: false,
            message: 'Please enter a password to enable password protection.',
          });
        }
        album.isPasswordProtected = true;
        if (trimmedPassword) {
          album.passwordHash = hashAlbumPassword(trimmedPassword);
        }
      } else {
        album.isPasswordProtected = false;
        album.passwordHash = '';
      }
    }

    await album.save();

    return res.json({
      success: true,
      message: 'Album updated.',
      data: sanitizeAlbumForOwner(album),
    });
  } catch (err) {
    return next(err);
  }
}

async function deleteAlbum(req, res, next) {
  try {
    const album = await Album.findOne({ _id: req.params.id, userId: req.user._id });
    if (!album) {
      return res.status(404).json({ success: false, message: 'Album not found.' });
    }

    await Promise.all([
      ...album.images.map((img) =>
        deleteImageAsset({
          publicId: img.publicId,
          storageType: img.storageType,
          mediaType: img.mediaType,
          user: req.user,
        })
      ),
      album.coverImagePublicId
        ? deleteImageAsset({
            publicId: album.coverImagePublicId,
            storageType: album.coverImageStorageType || 'cloudinary',
            mediaType: 'image',
            user: req.user,
          })
        : Promise.resolve(),
    ]);

    await album.deleteOne();

    return res.json({
      success: true,
      message: 'Album deleted.',
    });
  } catch (err) {
    return next(err);
  }
}

async function uploadImages(req, res, next) {
  try {
    const album = await Album.findOne({ _id: req.params.id, userId: req.user._id });
    if (!album) {
      return res.status(404).json({ success: false, message: 'Album not found.' });
    }

    const files = req.files || [];
    if (!Array.isArray(files) || files.length === 0) {
      return res.status(400).json({ success: false, message: 'Please select at least one media file to upload.' });
    }

    const baseUrl = buildBackendBaseUrl(req);
    const maxOrder = album.images.reduce((max, img) => Math.max(max, img.order || 0), 0);

    const uploadedItems = [];
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      const mediaType = detectMediaType(file.mimetype);
      const uploaded = await uploadMediaBuffer({
        buffer: file.buffer,
        originalName: file.originalname,
        albumSlug: album.publicSlug,
        user: req.user,
        baseUrl,
        mediaType,
      });

      uploadedItems.push({
        url: uploaded.url,
        publicId: uploaded.publicId,
        originalName: uploaded.originalName,
        caption: '',
        description: '',
        mediaType,
        mimeType: file.mimetype,
        order: maxOrder + i + 1,
        uploadedAt: new Date(),
        storageType: uploaded.storageType,
      });
    }

    album.images.push(...uploadedItems);
    if (!album.coverImage) {
      const firstImage = uploadedItems.find((item) => item.mediaType === 'image');
      if (firstImage) {
        album.coverImage = firstImage.url;
      }
    }

    await album.save();

    return res.status(201).json({
      success: true,
      message: `${uploadedItems.length} file(s) uploaded successfully.`,
      data: sanitizeAlbumForOwner(album),
    });
  } catch (err) {
    return next(err);
  }
}

async function replaceImage(req, res, next) {
  try {
    const album = await Album.findOne({ _id: req.params.id, userId: req.user._id });
    if (!album) {
      return res.status(404).json({ success: false, message: 'Album not found.' });
    }

    const item = album.images.id(req.params.imageId);
    if (!item) {
      return res.status(404).json({ success: false, message: 'Media item not found in album.' });
    }

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Please select a replacement file.' });
    }

    const baseUrl = buildBackendBaseUrl(req);
    const newMediaType = detectMediaType(req.file.mimetype);
    const oldUrl = item.url;

    const uploaded = await uploadMediaBuffer({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      albumSlug: album.publicSlug,
      user: req.user,
      baseUrl,
      mediaType: newMediaType,
    });

    await deleteImageAsset({
      publicId: item.publicId,
      storageType: item.storageType,
      mediaType: item.mediaType,
      user: req.user,
    });

    item.url = uploaded.url;
    item.publicId = uploaded.publicId;
    item.originalName = uploaded.originalName;
    item.mediaType = newMediaType;
    item.mimeType = req.file.mimetype;
    item.storageType = uploaded.storageType;
    item.uploadedAt = new Date();

    if (album.coverImage === oldUrl) {
      album.coverImage = newMediaType === 'image' ? uploaded.url : '';
    }

    await album.save();

    return res.json({
      success: true,
      message: 'Media replaced successfully.',
      data: sanitizeAlbumForOwner(album),
    });
  } catch (err) {
    return next(err);
  }
}

async function reorderImages(req, res, next) {
  try {
    const album = await Album.findOne({ _id: req.params.id, userId: req.user._id });
    if (!album) {
      return res.status(404).json({ success: false, message: 'Album not found.' });
    }

    const orderedIds = Array.isArray(req.body.orderedIds) ? req.body.orderedIds : null;
    if (!orderedIds) {
      return res.status(400).json({ success: false, message: 'orderedIds array is required.' });
    }

    const orderMap = new Map(orderedIds.map((id, idx) => [String(id), idx + 1]));
    album.images.forEach((img) => {
      const newOrder = orderMap.get(String(img._id));
      if (newOrder !== undefined) {
        img.order = newOrder;
      }
    });

    album.images.sort((a, b) => a.order - b.order);
    await album.save();

    return res.json({
      success: true,
      message: 'Order updated.',
      data: sanitizeAlbumForOwner(album),
    });
  } catch (err) {
    return next(err);
  }
}

async function sortImages(req, res, next) {
  try {
    const album = await Album.findOne({ _id: req.params.id, userId: req.user._id });
    if (!album) {
      return res.status(404).json({ success: false, message: 'Album not found.' });
    }

    const sortBy = req.body.sortBy === 'oldest' ? 'oldest' : 'newest';
    album.images.sort((a, b) => {
      const timeA = new Date(a.uploadedAt || album.createdAt).getTime();
      const timeB = new Date(b.uploadedAt || album.createdAt).getTime();
      return sortBy === 'newest' ? timeB - timeA : timeA - timeB;
    });

    album.images.forEach((img, idx) => {
      img.order = idx + 1;
    });

    await album.save();

    return res.json({
      success: true,
      message: `Sorted by ${sortBy === 'newest' ? 'newest first' : 'oldest first'}.`,
      data: sanitizeAlbumForOwner(album),
    });
  } catch (err) {
    return next(err);
  }
}

async function updateImageCaption(req, res, next) {
  try {
    const album = await Album.findOne({ _id: req.params.id, userId: req.user._id });
    if (!album) {
      return res.status(404).json({ success: false, message: 'Album not found.' });
    }

    const image = album.images.id(req.params.imageId);
    if (!image) {
      return res.status(404).json({ success: false, message: 'Media item not found in album.' });
    }

    if (req.body.caption !== undefined) {
      image.caption = String(req.body.caption || '').trim().slice(0, 200);
    }
    if (req.body.aiCaption !== undefined) {
      image.aiCaption = String(req.body.aiCaption || '').trim().slice(0, 200);
    }
    if (req.body.description !== undefined) {
      image.description = String(req.body.description || '').trim().slice(0, 600);
    }
    if (req.body.captionStyle && typeof req.body.captionStyle === 'object') {
      const style = req.body.captionStyle;
      const existing = image.captionStyle ? image.captionStyle.toObject?.() || { ...image.captionStyle } : {};
      const allowedSizes = ['sm', 'md', 'lg', 'xl'];
      const allowedWeights = ['normal', 'medium', 'bold'];
      const allowedFamilies = ['serif', 'script', 'sans'];
      const allowedAligns = ['left', 'center', 'right'];
      const allowedPositions = [
        'top-left',
        'top-center',
        'top-right',
        'center-left',
        'center',
        'center-right',
        'bottom-left',
        'bottom-center',
        'bottom-right',
      ];
      const colorCandidate = String(style.color ?? existing.color ?? '#ffffff').trim();
      const safeColor = /^#[0-9a-fA-F]{3,8}$/.test(colorCandidate) ? colorCandidate : '#ffffff';

      image.captionStyle = {
        enabled: style.enabled !== undefined ? Boolean(style.enabled) : existing.enabled !== false,
        fontSize: allowedSizes.includes(style.fontSize) ? style.fontSize : existing.fontSize || 'lg',
        fontWeight: allowedWeights.includes(style.fontWeight) ? style.fontWeight : existing.fontWeight || 'bold',
        fontFamily: allowedFamilies.includes(style.fontFamily) ? style.fontFamily : existing.fontFamily || 'serif',
        color: safeColor,
        align: allowedAligns.includes(style.align) ? style.align : existing.align || 'center',
        position: allowedPositions.includes(style.position) ? style.position : existing.position || 'bottom-center',
      };
    }

    await album.save();

    return res.json({
      success: true,
      message: 'Details updated.',
      data: sanitizeAlbumForOwner(album),
    });
  } catch (err) {
    return next(err);
  }
}

async function deleteImage(req, res, next) {
  try {
    const album = await Album.findOne({ _id: req.params.id, userId: req.user._id });
    if (!album) {
      return res.status(404).json({ success: false, message: 'Album not found.' });
    }

    const image = album.images.id(req.params.imageId);
    if (!image) {
      return res.status(404).json({ success: false, message: 'Media item not found in album.' });
    }

    const removedUrl = image.url;
    await deleteImageAsset({
      publicId: image.publicId,
      storageType: image.storageType,
      mediaType: image.mediaType,
      user: req.user,
    });

    image.deleteOne();

    album.images.sort((a, b) => a.order - b.order);
    album.images.forEach((img, idx) => {
      img.order = idx + 1;
    });

    if (album.coverImage === removedUrl) {
      const nextImg = album.images.find((m) => m.mediaType === 'image');
      album.coverImage = nextImg?.url || '';
    }

    await album.save();

    return res.json({
      success: true,
      message: 'Media deleted.',
      data: sanitizeAlbumForOwner(album),
    });
  } catch (err) {
    return next(err);
  }
}

async function uploadCoverImage(req, res, next) {
  try {
    const album = await Album.findOne({ _id: req.params.id, userId: req.user._id });
    if (!album) {
      return res.status(404).json({ success: false, message: 'Album not found.' });
    }

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Please select a cover image.' });
    }

    if (!req.file.mimetype.startsWith('image/')) {
      return res.status(400).json({ success: false, message: 'Cover page must be an image file.' });
    }

    const baseUrl = buildBackendBaseUrl(req);
    const uploaded = await uploadMediaBuffer({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      albumSlug: `${album.publicSlug}/cover`,
      user: req.user,
      baseUrl,
      mediaType: 'image',
    });

    if (album.coverImagePublicId) {
      await deleteImageAsset({
        publicId: album.coverImagePublicId,
        storageType: album.coverImageStorageType || 'cloudinary',
        mediaType: 'image',
        user: req.user,
      });
    }

    album.coverImage = uploaded.url;
    album.coverImagePublicId = uploaded.publicId;
    album.coverImageStorageType = uploaded.storageType;
    await album.save();

    return res.json({
      success: true,
      message: 'Custom cover image uploaded.',
      data: sanitizeAlbumForOwner(album),
    });
  } catch (err) {
    return next(err);
  }
}

async function removeCoverImage(req, res, next) {
  try {
    const album = await Album.findOne({ _id: req.params.id, userId: req.user._id });
    if (!album) {
      return res.status(404).json({ success: false, message: 'Album not found.' });
    }

    if (album.coverImagePublicId) {
      await deleteImageAsset({
        publicId: album.coverImagePublicId,
        storageType: album.coverImageStorageType || 'cloudinary',
        mediaType: 'image',
        user: req.user,
      });
    }

    album.coverImage = '';
    album.coverImagePublicId = '';
    album.coverImageStorageType = '';
    await album.save();

    return res.json({
      success: true,
      message: 'Cover image removed.',
      data: sanitizeAlbumForOwner(album),
    });
  } catch (err) {
    return next(err);
  }
}

async function regenerateQr(req, res, next) {
  try {
    const album = await Album.findOne({ _id: req.params.id, userId: req.user._id });
    if (!album) {
      return res.status(404).json({ success: false, message: 'Album not found.' });
    }

    album.publicUrl = buildPublicUrl(req, album.publicSlug);
    album.qrCode = await generateQrDataUrl(album.publicUrl);
    await album.save();

    return res.json({
      success: true,
      message: 'QR code regenerated.',
      data: sanitizeAlbumForOwner(album),
    });
  } catch (err) {
    return next(err);
  }
}

async function getPublicAlbum(req, res, next) {
  try {
    const album = await Album.findOne({ publicSlug: req.params.slug }).populate('userId', 'name');
    if (!album) {
      return res.status(404).json({ success: false, message: 'Album not found.' });
    }

    const isOwner = Boolean(req.user && String(album.userId?._id) === String(req.user._id));
    const wantsPreview = req.query.preview === 'true';

    if (isOwner && wantsPreview) {
      return res.json({
        success: true,
        data: formatPublicAlbumPayload(album, { isOwnerPreview: true }),
      });
    }

    if (album.status !== 'published' || !album.isPublic) {
      return res.status(403).json({
        success: false,
        message: 'This album is currently private or saved as a draft.',
      });
    }

    if (album.isPasswordProtected) {
      return res.json({
        success: true,
        data: {
          locked: true,
          albumName: album.albumName,
          subtitle: album.subtitle,
          eventDate: album.eventDate,
          theme: album.theme,
          publicSlug: album.publicSlug,
          isPasswordProtected: true,
          images: [],
        },
      });
    }

    album.views += 1;
    await album.save();

    return res.json({
      success: true,
      data: formatPublicAlbumPayload(album),
    });
  } catch (err) {
    return next(err);
  }
}

async function unlockPublicAlbum(req, res, next) {
  try {
    const album = await Album.findOne({ publicSlug: req.params.slug }).populate('userId', 'name');
    if (!album) {
      return res.status(404).json({ success: false, message: 'Album not found.' });
    }

    if (album.status !== 'published' || !album.isPublic) {
      return res.status(403).json({
        success: false,
        message: 'This album is currently private or saved as a draft.',
      });
    }

    const password = String(req.body.password || '').trim();
    if (!verifyAlbumPassword(password, album.passwordHash)) {
      return res.status(401).json({
        success: false,
        message: 'Incorrect album password.',
      });
    }

    album.views += 1;
    await album.save();

    return res.json({
      success: true,
      data: formatPublicAlbumPayload(album),
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createAlbum,
  getMyAlbums,
  getAlbumById,
  updateAlbum,
  deleteAlbum,
  uploadImages,
  replaceImage,
  uploadCoverImage,
  removeCoverImage,
  reorderImages,
  sortImages,
  updateImageCaption,
  deleteImage,
  regenerateQr,
  getPublicAlbum,
  unlockPublicAlbum,
};
