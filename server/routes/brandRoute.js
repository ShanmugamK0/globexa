// routes/brandRoutes.js
import express from 'express';
import {
  createBrand,
  getAllBrands,
  getBrandById,
  getBrandBySlug,
  updateBrand,
  deleteBrand,
  getFeaturedBrands,
  searchBrands
} from '../controllers/brandController.js';

const router = express.Router();

/**
 * =========================
 * PUBLIC ROUTES
 * =========================
 */

// Get all brands (with pagination, filters, search)
router.get('/', getAllBrands);

// Get featured brands
router.get('/featured', getFeaturedBrands);

// Search brands
router.get('/search', searchBrands);

// Get brand by slug
router.get('/slug/:slug', getBrandBySlug);

// Get brand by ID
router.get('/:id', getBrandById);

/**
 * =========================
 * PROTECTED / ADMIN ROUTES
 * (add auth middleware later)
 * =========================
 */

// Create brand
router.post('/', createBrand);

// Update brand
router.put('/:id', updateBrand);

// Delete brand (soft / hard)
router.delete('/:id', deleteBrand);

export default router;
