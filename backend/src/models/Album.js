const mongoose = require('mongoose');

const captionStyleSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: true },
    fontSize: {
      type: String,
      enum: ['sm', 'md', 'lg', 'xl'],
      default: 'lg',
    },
    fontWeight: {
      type: String,
      enum: ['normal', 'medium', 'bold'],
      default: 'bold',
    },
    fontFamily: {
      type: String,
      enum: ['serif', 'script', 'sans'],
      default: 'serif',
    },
    color: { type: String, default: '#ffffff', trim: true, maxlength: 20 },
    align: {
      type: String,
      enum: ['left', 'center', 'right'],
      default: 'center',
    },
    position: {
      type: String,
      enum: [
        'top-left',
        'top-center',
        'top-right',
        'center-left',
        'center',
        'center-right',
        'bottom-left',
        'bottom-center',
        'bottom-right',
      ],
      default: 'bottom-center',
    },
  },
  { _id: false }
);

const mediaItemSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    publicId: { type: String, required: true },
    originalName: { type: String, default: '' },
    caption: { type: String, default: '', trim: true, maxlength: 200 },
    aiCaption: { type: String, default: '', trim: true, maxlength: 200 },
    captionStyle: { type: captionStyleSchema, default: () => ({}) },
    description: { type: String, default: '', trim: true, maxlength: 600 },
    mediaType: {
      type: String,
      enum: ['image', 'video', 'audio'],
      default: 'image',
    },
    mimeType: { type: String, default: 'image/jpeg' },
    order: { type: Number, required: true, default: 1 },
    uploadedAt: { type: Date, default: Date.now },
    storageType: {
      type: String,
      enum: ['cloudinary', 'local'],
      default: 'cloudinary',
    },
  },
  { _id: true }
);

const albumSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    albumName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    subtitle: {
      type: String,
      trim: true,
      default: '',
      maxlength: 160,
    },
    eventDate: {
      type: String,
      trim: true,
      default: '',
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    theme: {
      type: String,
      enum: ['classic-ivory', 'midnight-gold', 'rose-blush', 'sage-garden'],
      default: 'classic-ivory',
    },
    status: {
      type: String,
      enum: ['draft', 'published'],
      default: 'draft',
    },
    isPublic: {
      type: Boolean,
      default: true,
    },
    captionsEnabled: {
      type: Boolean,
      default: true,
    },
    isPasswordProtected: {
      type: Boolean,
      default: false,
    },
    passwordHash: {
      type: String,
      default: '',
    },
    coverImage: {
      type: String,
      default: '',
    },
    coverImagePublicId: {
      type: String,
      default: '',
    },
    coverImageStorageType: {
      type: String,
      enum: ['cloudinary', 'local', ''],
      default: '',
    },
    coverConfig: {
      layout: {
        type: String,
        enum: ['classic-framed', 'full-bleed', 'minimal-typo'],
        default: 'classic-framed',
      },
      tag: { type: String, trim: true, default: 'Digital Keepsake', maxlength: 60 },
      title: { type: String, trim: true, default: '', maxlength: 120 },
      subtitle: { type: String, trim: true, default: '', maxlength: 160 },
      bgColor: { type: String, trim: true, default: '' },
      textColor: { type: String, trim: true, default: '' },
    },
    publicSlug: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    publicUrl: {
      type: String,
      required: true,
    },
    qrCode: {
      type: String,
      default: '',
    },
    views: {
      type: Number,
      default: 0,
    },
    images: {
      type: [mediaItemSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('Album', albumSchema);
