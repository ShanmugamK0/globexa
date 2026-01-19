import express from 'express';
import {
  createTax,
  getAllTaxes,
  getActiveTaxes,
  getTaxById,
  updateTax,
  deleteTax,
  getTaxStats,
  bulkDeleteTaxes
} from '../controllers/taxController.js';

const router = express.Router();

router.post('/', createTax);
router.get('/', getAllTaxes);
router.get('/active', getActiveTaxes);
router.get('/stats', getTaxStats);
router.get('/:id', getTaxById);
router.put('/:id', updateTax);
router.delete('/:id', deleteTax);
router.post('/bulk-delete', bulkDeleteTaxes);

export default router;