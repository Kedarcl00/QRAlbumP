const mongoose = require('mongoose');

const cloudinaryConfigSchema = new mongoose.Schema(
  {
    cloudName: { type: String, trim: true, default: '' },
    apiKey: { type: String, trim: true, default: '' },
    apiSecretEncrypted: { type: String, default: '' },
    enabled: { type: Boolean, default: false },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      default: 'Album Creator',
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    role: {
      type: String,
      enum: ['customer', 'admin'],
      default: 'customer',
    },
    otpHash: {
      type: String,
      default: null,
    },
    otpExpiresAt: {
      type: Date,
      default: null,
    },
    cloudinaryConfig: {
      type: cloudinaryConfigSchema,
      default: () => ({}),
    },
  },
  {
    timestamps: true,
  }
);

userSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    isVerified: this.isVerified,
    role: this.role,
    cloudinaryConfigured: Boolean(
      this.cloudinaryConfig?.enabled &&
        this.cloudinaryConfig?.cloudName &&
        this.cloudinaryConfig?.apiKey &&
        this.cloudinaryConfig?.apiSecretEncrypted
    ),
    cloudinaryCloudName: this.cloudinaryConfig?.cloudName || '',
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.model('User', userSchema);
