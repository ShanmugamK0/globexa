import express from 'express';
import {
  createDiscount,
  getAllDiscounts,
  getActiveDiscounts,
  getDiscountById,
  updateDiscount,
  deleteDiscount,
  getDiscountStats,
  bulkDeleteDiscounts,
  validateDiscount
} from '../controllers/discountController.js';

const router = express.Router();

router.post('/', createDiscount);
router.get('/', getAllDiscounts);
router.get('/active', getActiveDiscounts);
router.get('/stats', getDiscountStats);
router.get('/:id', getDiscountById);
router.get('/validate/:discountId', validateDiscount);
router.put('/:id', updateDiscount);
router.delete('/:id', deleteDiscount);
router.post('/bulk-delete', bulkDeleteDiscounts);

export default router;