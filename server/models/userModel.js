import mongoose from 'mongoose';

const permissionSchema = new mongoose.Schema({
  view: { type: Boolean, default: true },
  create: { type: Boolean, default: false },
  update: { type: Boolean, default: false },
  delete: { type: Boolean, default: false }
}, { _id: false });

const userSchema = new mongoose.Schema({
  // 🔹 Basic Info
  firstName: {
    type: String,
    trim: true
  },
  lastName: {
    type: String,
    trim: true
  },
  username: {
    type: String,
    required: true,
    trim: true
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true
  },
  password: {
    type: String,
    required: true
  },

  // 🔹 Profile
  profileImage: {
    type: String, // image path or URL
    default: null
  },

  // 🔹 Role Based Access
  role: {
    type: String,
    enum: ['super admin', 'admin', 'user'],
    default: 'user'
  },
  permissions: {
    type: permissionSchema,
    default: () => ({})
  },

  // 🔹 Auth State
  isVerified: {
    type: Boolean,
    default: false
  },
  isLoggedIn: {
    type: Boolean,
    default: false
  },

  // 🔹 Tokens & OTP
  token: {
    type: String,
    default: null
  },
  otp: {
    type: String,
    default: null
  },
  otpExpiry: {
    type: Date,
    default: null
  }

}, { timestamps: true });

export const User = mongoose.model("User", userSchema);
