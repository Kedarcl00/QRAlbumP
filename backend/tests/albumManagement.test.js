const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const Album = require('../src/models/Album');
const { hashAlbumPassword } = require('../src/utils/crypto');
const {
  createAlbum,
  getAlbumById,
  updateAlbum,
  deleteAlbum,
  regenerateQr,
  getPublicAlbum,
  unlockPublicAlbum,
} = require('../src/controllers/albumController');

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test('createAlbum rejects empty albumName with 400', async () => {
  const res = createMockRes();
  await createAlbum(
    { user: { _id: new mongoose.Types.ObjectId() }, body: { albumName: '   ' } },
    res,
    (err) => { throw err; }
  );

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
});

test('createAlbum creates password-protected album with QR code and hides passwordHash', async () => {
  const ownerId = new mongoose.Types.ObjectId();
  const prevFrontendUrl = process.env.FRONTEND_URL;
  process.env.FRONTEND_URL = 'https://qralbum.vercel.app';

  const origCreate = Album.create;
  Album.create = async (doc) => ({
    ...doc,
    _id: new mongoose.Types.ObjectId(),
    createdAt: new Date(),
  });

  try {
    const res = createMockRes();
    await createAlbum(
      {
        user: { _id: ownerId },
        body: {
          albumName: 'Goa Trip 2026',
          subtitle: 'Beach Memories',
          theme: 'midnight-gold',
          status: 'published',
          isPasswordProtected: true,
          password: 'secret-pass',
        },
      },
      res,
      (err) => { throw err; }
    );

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.albumName, 'Goa Trip 2026');
    assert.equal(res.body.data.status, 'published');
    assert.equal(res.body.data.isPasswordProtected, true);
    assert.equal(res.body.data.passwordHash, undefined);
    assert.match(res.body.data.publicUrl, /^https:\/\/qralbum\.vercel\.app\/album\/[0-9a-f]{10}$/);
    assert.match(res.body.data.qrCode, /^data:image\/png;base64,/);
  } finally {
    Album.create = origCreate;
    if (prevFrontendUrl === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = prevFrontendUrl;
  }
});

test('getAlbumById returns 404 when album is not found or not owned by user', async () => {
  const origFindOne = Album.findOne;
  Album.findOne = async () => null;

  try {
    const res = createMockRes();
    await getAlbumById(
      { params: { id: String(new mongoose.Types.ObjectId()) }, user: { _id: new mongoose.Types.ObjectId() } },
      res,
      (err) => { throw err; }
    );

    assert.equal(res.statusCode, 404);
    assert.equal(res.body.success, false);
  } finally {
    Album.findOne = origFindOne;
  }
});

test('updateAlbum enforces non-empty albumName and requires password when enabling lock', async () => {
  const ownerId = new mongoose.Types.ObjectId();
  const albumId = new mongoose.Types.ObjectId();
  const mockAlbum = {
    _id: albumId,
    userId: ownerId,
    albumName: 'Old Name',
    passwordHash: '',
    isPasswordProtected: false,
    images: [],
    save: async () => {},
  };

  const origFindOne = Album.findOne;
  Album.findOne = async () => mockAlbum;

  try {
    const emptyNameRes = createMockRes();
    await updateAlbum(
      { params: { id: String(albumId) }, user: { _id: ownerId }, body: { albumName: '  ' } },
      emptyNameRes,
      (err) => { throw err; }
    );
    assert.equal(emptyNameRes.statusCode, 400);

    const noPassRes = createMockRes();
    await updateAlbum(
      { params: { id: String(albumId) }, user: { _id: ownerId }, body: { isPasswordProtected: true } },
      noPassRes,
      (err) => { throw err; }
    );
    assert.equal(noPassRes.statusCode, 400);

    const okRes = createMockRes();
    await updateAlbum(
      {
        params: { id: String(albumId) },
        user: { _id: ownerId },
        body: { albumName: 'Updated Name', status: 'published', isPasswordProtected: true, password: 'my-pin' },
      },
      okRes,
      (err) => { throw err; }
    );
    assert.equal(okRes.statusCode, 200);
    assert.equal(okRes.body.data.albumName, 'Updated Name');
    assert.equal(okRes.body.data.status, 'published');
    assert.equal(okRes.body.data.isPasswordProtected, true);
    assert.equal(okRes.body.data.passwordHash, undefined);
  } finally {
    Album.findOne = origFindOne;
  }
});

test('deleteAlbum deletes owned album and returns success', async () => {
  const ownerId = new mongoose.Types.ObjectId();
  const albumId = new mongoose.Types.ObjectId();
  let deleted = false;

  const origFindOne = Album.findOne;
  Album.findOne = async () => ({
    _id: albumId,
    userId: ownerId,
    images: [],
    coverImagePublicId: '',
    deleteOne: async () => {
      deleted = true;
    },
  });

  try {
    const res = createMockRes();
    await deleteAlbum(
      { params: { id: String(albumId) }, user: { _id: ownerId } },
      res,
      (err) => { throw err; }
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(deleted, true);
  } finally {
    Album.findOne = origFindOne;
  }
});

test('regenerateQr updates publicUrl and qrCode', async () => {
  const ownerId = new mongoose.Types.ObjectId();
  const albumId = new mongoose.Types.ObjectId();
  const prevFrontendUrl = process.env.FRONTEND_URL;
  process.env.FRONTEND_URL = 'https://new-domain.vercel.app';

  const mockAlbum = {
    _id: albumId,
    userId: ownerId,
    publicSlug: 'abc123def0',
    publicUrl: 'http://localhost:4200/album/abc123def0',
    qrCode: '',
    images: [],
    save: async () => {},
  };

  const origFindOne = Album.findOne;
  Album.findOne = async () => mockAlbum;

  try {
    const res = createMockRes();
    await regenerateQr(
      { params: { id: String(albumId) }, user: { _id: ownerId } },
      res,
      (err) => { throw err; }
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.publicUrl, 'https://new-domain.vercel.app/album/abc123def0');
    assert.match(res.body.data.qrCode, /^data:image\/png;base64,/);
  } finally {
    Album.findOne = origFindOne;
    if (prevFrontendUrl === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = prevFrontendUrl;
  }
});

test('getPublicAlbum enforces draft privacy, owner preview, and password lock', async () => {
  const ownerId = new mongoose.Types.ObjectId();
  const album = {
    _id: new mongoose.Types.ObjectId(),
    userId: { _id: ownerId, name: 'Kedar' },
    albumName: 'Wedding',
    status: 'draft',
    isPublic: true,
    isPasswordProtected: false,
    publicSlug: '1234567890',
    views: 0,
    images: [{ _id: '1', url: 'https://cdn.example/1.jpg', order: 1 }],
    save: async () => {},
  };

  const origFindOne = Album.findOne;
  Album.findOne = () => ({ populate: async () => album });

  try {
    // Guest cannot view draft
    const guestDraftRes = createMockRes();
    await getPublicAlbum({ params: { slug: '1234567890' }, query: {} }, guestDraftRes, (err) => { throw err; });
    assert.equal(guestDraftRes.statusCode, 403);

    // Owner can preview draft
    const ownerPreviewRes = createMockRes();
    await getPublicAlbum(
      { params: { slug: '1234567890' }, query: { preview: 'true' }, user: { _id: ownerId } },
      ownerPreviewRes,
      (err) => { throw err; }
    );
    assert.equal(ownerPreviewRes.statusCode, 200);
    assert.equal(ownerPreviewRes.body.data.isOwnerPreview, true);

    // Published + password-protected returns locked payload without images
    album.status = 'published';
    album.isPasswordProtected = true;
    album.passwordHash = hashAlbumPassword('pass123');

    const lockedRes = createMockRes();
    await getPublicAlbum({ params: { slug: '1234567890' }, query: {} }, lockedRes, (err) => { throw err; });
    assert.equal(lockedRes.statusCode, 200);
    assert.equal(lockedRes.body.data.locked, true);
    assert.deepEqual(lockedRes.body.data.images, []);

    // Wrong password returns 401
    const badUnlockRes = createMockRes();
    await unlockPublicAlbum(
      { params: { slug: '1234567890' }, body: { password: 'wrong' } },
      badUnlockRes,
      (err) => { throw err; }
    );
    assert.equal(badUnlockRes.statusCode, 401);

    // Correct password unlocks and increments views
    const goodUnlockRes = createMockRes();
    await unlockPublicAlbum(
      { params: { slug: '1234567890' }, body: { password: 'pass123' } },
      goodUnlockRes,
      (err) => { throw err; }
    );
    assert.equal(goodUnlockRes.statusCode, 200);
    assert.equal(goodUnlockRes.body.data.locked, false);
    assert.equal(goodUnlockRes.body.data.views, 1);
    assert.equal(goodUnlockRes.body.data.images.length, 1);
  } finally {
    Album.findOne = origFindOne;
  }
});
