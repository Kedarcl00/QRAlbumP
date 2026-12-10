const express = require('express');
const {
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
} = require('../controllers/albumController');
const {
  previewEnhancement,
  saveEnhancement,
  discardEnhancementPreview,
} = require('../controllers/photoEnhancementController');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { upload } = require('../middleware/upload');

const router = express.Router();

// Public QR flipbook viewer endpoints (optionalAuth allows owner draft preview)
router.get('/public/:slug', optionalAuth, getPublicAlbum);
router.post('/public/:slug/unlock', unlockPublicAlbum);

// Authenticated customer album management endpoints
router.use(requireAuth);
router.get('/', getMyAlbums);
router.post('/', createAlbum);
router.get('/:id', getAlbumById);
router.patch('/:id', updateAlbum);
router.delete('/:id', deleteAlbum);
router.post('/:id/images', upload.array('images', 50), uploadImages);
router.put('/:id/images/:imageId/replace', upload.single('file'), replaceImage);
router.post('/:id/cover', upload.single('cover'), uploadCoverImage);
router.delete('/:id/cover', removeCoverImage);
router.put('/:id/reorder', reorderImages);
router.put('/:id/sort', sortImages);
router.patch('/:id/images/:imageId', updateImageCaption);
router.delete('/:id/images/:imageId', deleteImage);
router.post('/:id/images/:imageId/enhance/preview', previewEnhancement);
router.post('/:id/images/:imageId/enhance/save', saveEnhancement);
router.delete('/:id/images/:imageId/enhance/preview/:previewId', discardEnhancementPreview);
router.post('/:id/qr', regenerateQr);

module.exports = router;
