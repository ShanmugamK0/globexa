import express from 'express';
import {
  createUser,
  emailVerification,
  loginUser,
  logoutUser,
  forgotPassword,
  otpVerification,
  changePassword,
  uploadProfileImage
} from '../controllers/userController.js';

import { isAuthenticated } from '../isAuthenticated/isAuthenticated.js';
import { uploadProfileImage as profileUpload } from '../middlewares/profileUpload.js';

const router = express.Router();

/* ============================
   AUTH & USER
============================ */

// ✅ Create user WITH profile image
router.post(
  '/create',
  profileUpload.single('profileImage'), // 👈 ADD THIS
  createUser
);

// Email verification
router.post('/email-verify', emailVerification);

// Login
router.post('/login', loginUser);

// Logout (protected)
router.post('/logout', isAuthenticated, logoutUser);

/* ============================
   PROFILE IMAGE UPDATE (AFTER LOGIN)
============================ */

router.post(
  '/profile-image',
  isAuthenticated,
  profileUpload.single('profileImage'),
  uploadProfileImage
);

/* ============================
   PASSWORD RESET
============================ */

router.post('/forgot-password', forgotPassword);
router.post('/otp-verify/:email', otpVerification);
router.post('/change-password/:email', changePassword);

export default router;
