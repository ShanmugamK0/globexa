import { User } from '../models/userModel.js';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { emailVerify, otpVerify } from '../verification/emailVerification.js';
import { Session } from '../models/sessionModel.js';
import { rolePermissions } from '../utils/rolePermissions.js';
import fs from 'fs';

/* ============================
   CREATE USER
============================ */
export const createUser = async (req, res) => {
  try {
    const {
      firstName,
      lastName,
      username,
      email,
      password,
      role = 'user'
    } = req.body;

    if (!username || !email || !password) {
      return res.status(400).json({
        success: false,
        message: 'All fields required'
      });
    }

    const existUser = await User.findOne({ email });
    if (existUser) {
      return res.status(422).json({
        success: false,
        message: 'Email already exists'
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await User.create({
      firstName,
      lastName,
      username,
      email,
      password: hashedPassword,
      role,
      permissions: rolePermissions[role],
      profileImage: req.file ? req.file.path : null // 👈 HERE
    });

    const token = jwt.sign(
      { id: user._id },
      process.env.SECRET_KEY,
      { expiresIn: '10m' }
    );

    emailVerify(token, email);
    user.token = token;
    await user.save();

    return res.status(201).json({
      success: true,
      message: 'User created successfully'
    });
  } catch (e) {
    return res.status(500).json({
      success: false,
      message: e.message
    });
  }
};


/* ============================
   EMAIL VERIFICATION
============================ */
export const emailVerification = async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(400).json({
        success: false,
        message: 'Token missing or invalid'
      });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.SECRET_KEY);

    const user = await User.findById(decoded.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    user.isVerified = true;
    user.token = null;
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Email verified successfully'
    });
  } catch (e) {
    return res.status(500).json({
      success: false,
      message: e.message
    });
  }
};

/* ============================
   LOGIN USER
============================ */
export const loginUser = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'All fields required'
      });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({
        success: false,
        message: 'Invalid credentials'
      });
    }

    await Session.deleteMany({ userId: user._id });

    const accessToken = jwt.sign(
      { id: user._id },
      process.env.SECRET_KEY,
      { expiresIn: '10d' }
    );

    const refreshToken = jwt.sign(
      { id: user._id },
      process.env.SECRET_KEY,
      { expiresIn: '30d' }
    );

    user.isLoggedIn = true;
    await user.save();
    await Session.create({ userId: user._id });

    return res.status(200).json({
      success: true,
      message: 'Login successful',
      data: {
        id: user._id,
        firstName: user.firstName,
        lastName: user.lastName,
        username: user.username,
        email: user.email,
        role: user.role,
        permissions: user.permissions,
        profileImage: user.profileImage
      },
      accessToken,
      refreshToken
    });
  } catch (e) {
    return res.status(500).json({
      success: false,
      message: e.message
    });
  }
};

/* ============================
   LOGOUT USER
============================ */
export const logoutUser = async (req, res) => {
  try {
    const userId = req.userId;

    await Session.deleteMany({ userId });
    await User.findByIdAndUpdate(userId, { isLoggedIn: false });

    return res.status(200).json({
      success: true,
      message: 'Logout successful'
    });
  } catch (e) {
    return res.status(500).json({
      success: false,
      message: e.message
    });
  }
};

/* ============================
   UPLOAD / UPDATE PROFILE IMAGE
============================ */
export const uploadProfileImage = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No image uploaded'
      });
    }

    const user = await User.findById(req.userId);

    // Delete old image if exists
    if (user.profileImage && fs.existsSync(user.profileImage)) {
      fs.unlinkSync(user.profileImage);
    }

    user.profileImage = req.file.path;
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Profile image updated',
      data: {
        profileImage: user.profileImage
      }
    });
  } catch (e) {
    return res.status(500).json({
      success: false,
      message: e.message
    });
  }
};

/* ============================
   FORGOT PASSWORD
============================ */
export const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    user.otp = otp;
    user.otpExpiry = new Date(Date.now() + 10 * 60 * 1000);

    otpVerify(otp, email);
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'OTP sent to email'
    });
  } catch (e) {
    return res.status(500).json({
      success: false,
      message: e.message
    });
  }
};

/* ============================
   OTP VERIFICATION
============================ */
export const otpVerification = async (req, res) => {
  try {
    const { email } = req.params;
    const { otp } = req.body;

    const user = await User.findOne({ email });
    if (!user || user.otp !== otp) {
      return res.status(400).json({
        success: false,
        message: 'Invalid OTP'
      });
    }

    if (user.otpExpiry < new Date()) {
      return res.status(400).json({
        success: false,
        message: 'OTP expired'
      });
    }

    user.otp = null;
    user.otpExpiry = null;
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'OTP verified'
    });
  } catch (e) {
    return res.status(500).json({
      success: false,
      message: e.message
    });
  }
};

/* ============================
   CHANGE PASSWORD
============================ */
export const changePassword = async (req, res) => {
  try {
    const { email } = req.params;
    const { password, confirmPassword } = req.body;

    if (password !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'Passwords do not match'
      });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    user.password = await bcrypt.hash(password, 10);
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Password updated successfully'
    });
  } catch (e) {
    return res.status(500).json({
      success: false,
      message: e.message
    });
  }
};
