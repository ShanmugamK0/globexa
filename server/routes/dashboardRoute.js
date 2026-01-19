import express from 'express';
import {
  getDashboardStats,
  getSalesAnalytics,
  getInventoryAlerts,
  getRecentActivities
} from '../controllers/dashboardController.js';

const router = express.Router();

// Dashboard statistics
router.get('/stats', getDashboardStats);

// Sales analytics (for future implementation)
router.get('/sales-analytics', getSalesAnalytics);

// Inventory alerts
router.get('/inventory-alerts', getInventoryAlerts);

// Recent activities
router.get('/recent-activities', getRecentActivities);

export default router;