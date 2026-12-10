const mongoose = require('mongoose');

const ALLOWED_CATEGORIES = [
  'Birthday',
  'Wedding',
  'Family',
  'Friends',
  'Travel',
  'Nature',
  'Celebration',
  'Events',
  'Festivals',
  'Other',
];

const photoAISchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    albumId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Album',
      required: true,
      index: true,
    },
    photoId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    category: {
      type: String,
      enum: ALLOWED_CATEGORIES,
      default: 'Other',
    },
    caption: {
      type: String,
      trim: true,
      default: '',
      maxlength: 250,
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: 600,
    },
    tags: {
      type: [String],
      default: [],
    },
    suggestedLayout: {
      type: String,
      default: '',
    },
    background: {
      type: String,
      default: '',
    },
    captionPosition: {
      type: String,
      default: '',
    },
    provider: {
      type: String,
      required: true,
    },
    model: {
      type: String,
      required: true,
    },
    aiProcessed: {
      type: Boolean,
      default: true,
    },
    approved: {
      type: Boolean,
      default: false,
    },
    processingStatus: {
      type: String,
      enum: ['pending', 'completed', 'failed'],
      default: 'completed',
    },
    usage: {
      promptTokens: { type: Number, default: 0 },
      completionTokens: { type: Number, default: 0 },
      totalTokens: { type: Number, default: 0 },
      durationMs: { type: Number, default: 0 },
    },
  },
  {
    timestamps: true,
  }
);

photoAISchema.index({ ownerId: 1, albumId: 1, photoId: 1 }, { unique: true });

module.exports = {
  PhotoAI: mongoose.model('PhotoAI', photoAISchema),
  ALLOWED_CATEGORIES,
};
