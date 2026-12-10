const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const Album = require('../src/models/Album');
const { normalizeCreativeCaption } = require('../src/services/photo-analysis.service');
const { updateAlbum, updateImageCaption } = require('../src/controllers/albumController');

test('normalizeCreativeCaption trims quotes and falls back gracefully', () => {
  assert.equal(normalizeCreativeCaption({ caption: '"Tristan & Maddi"' }), 'Tristan & Maddi');
  assert.equal(normalizeCreativeCaption({ caption: '' }), 'Golden Moments Together');
  assert.equal(normalizeCreativeCaption(null), 'Golden Moments Together');
});

test('updateAlbum toggles captionsEnabled without deleting saved captions', async () => {
  const ownerId = new mongoose.Types.ObjectId();
  const albumId = new mongoose.Types.ObjectId();
  const photoId = new mongoose.Types.ObjectId();

  const mockAlbum = {
    _id: albumId,
    userId: ownerId,
    albumName: 'Wedding Album',
    captionsEnabled: true,
    images: [
      {
        _id: photoId,
        url: '/uploads/test/a.jpg',
        publicId: 'local:test/a.jpg',
        caption: 'Forever Begins Here',
        aiCaption: 'Forever Begins Here',
        order: 1,
      },
    ],
    save: async () => {},
  };

  const origFindOne = Album.findOne;
  Album.findOne = async () => mockAlbum;

  try {
    let statusCode = 200;
    let payload = null;
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(body) {
        payload = body;
        return this;
      },
    };

    await updateAlbum(
      { params: { id: String(albumId) }, user: { _id: ownerId }, body: { captionsEnabled: false } },
      res,
      (err) => {
        throw err;
      }
    );

    assert.equal(statusCode, 200);
    assert.equal(payload.success, true);
    assert.equal(mockAlbum.captionsEnabled, false);
    // Saved caption is preserved when captions are disabled
    assert.equal(mockAlbum.images[0].caption, 'Forever Begins Here');
  } finally {
    Album.findOne = origFindOne;
  }
});

test('updateImageCaption validates and saves captionStyle, edited caption, and aiCaption', async () => {
  const ownerId = new mongoose.Types.ObjectId();
  const albumId = new mongoose.Types.ObjectId();
  const photoId = new mongoose.Types.ObjectId();

  const photo = {
    _id: photoId,
    url: '/uploads/test/a.jpg',
    publicId: 'local:test/a.jpg',
    caption: '',
    aiCaption: 'A Quiet Embrace',
    description: '',
    captionStyle: {
      enabled: true,
      fontSize: 'lg',
      fontWeight: 'bold',
      fontFamily: 'serif',
      color: '#ffffff',
      align: 'center',
      position: 'bottom-center',
    },
    order: 1,
  };

  const mockAlbum = {
    _id: albumId,
    userId: ownerId,
    images: [photo],
    save: async () => {},
  };
  mockAlbum.images.id = (id) => mockAlbum.images.find((i) => String(i._id) === String(id)) || null;

  const origFindOne = Album.findOne;
  Album.findOne = async () => mockAlbum;

  try {
    let payload = null;
    const res = {
      status() {
        return this;
      },
      json(body) {
        payload = body;
        return this;
      },
    };

    await updateImageCaption(
      {
        params: { id: String(albumId), imageId: String(photoId) },
        user: { _id: ownerId },
        body: {
          caption: 'Tristan & Maddi',
          description: 'JANUARY 11, 2027',
          captionStyle: {
            enabled: false,
            fontSize: 'xl',
            fontWeight: 'bold',
            fontFamily: 'script',
            color: '#f6eedc',
            align: 'left',
            position: 'center-left',
          },
        },
      },
      res,
      (err) => {
        throw err;
      }
    );

    assert.equal(payload.success, true);
    assert.equal(photo.caption, 'Tristan & Maddi');
    assert.equal(photo.aiCaption, 'A Quiet Embrace');
    assert.equal(photo.description, 'JANUARY 11, 2027');
    assert.deepEqual(photo.captionStyle, {
      enabled: false,
      fontSize: 'xl',
      fontWeight: 'bold',
      fontFamily: 'script',
      color: '#f6eedc',
      align: 'left',
      position: 'center-left',
    });
  } finally {
    Album.findOne = origFindOne;
  }
});
