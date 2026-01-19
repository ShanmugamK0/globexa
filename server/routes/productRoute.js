import express from 'express';
import {
  createProduct,
  getAllProducts,
  getProductById,
  getProductBySlug,
  updateProduct,
  deleteProduct,
  getFeaturedProducts,
  searchProducts,
  bulkDeleteProducts
} from '../controllers/productController.js';
import { uploadProductImages } from '../config/multerConfig.js';

const router = express.Router();

/**
 * PUBLIC ROUTES
 */
router.get('/', getAllProducts);
router.get('/featured', getFeaturedProducts);
router.get('/search', searchProducts);
router.get('/slug/:slug', getProductBySlug);
router.get('/:id', getProductById);

/**
 * ADMIN ROUTES
 */
router.post(
  '/',
  uploadProductImages, // This handles both mainImage and gallery
  createProduct
);

router.put(
  '/:id',
  uploadProductImages,
  updateProduct
);

router.delete('/:id', deleteProduct);
router.delete('/bulk', bulkDeleteProducts);

export default router;
