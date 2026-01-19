import mongoose from 'mongoose';
import { Product } from '../models/productModel.js';
import { Category } from '../models/categoryModel.js';
import { Brand } from '../models/brandModel.js';

/* =========================
   GET DASHBOARD STATISTICS
========================= */
export const getDashboardStats = async (req, res) => {
  try {
    // 1. Product Statistics
    const totalProducts = await Product.countDocuments();
    const activeProducts = await Product.countDocuments({ status: 'active' });
    const inactiveProducts = await Product.countDocuments({ status: 'inactive' });
    const draftProducts = await Product.countDocuments({ status: 'draft' });
    const featuredProducts = await Product.countDocuments({ isFeatured: true });
    
    // Stock statistics
    const lowStockProducts = await Product.countDocuments({ 
      stockQuantity: { $lt: 10, $gt: 0 } 
    });
    
    const outOfStockProducts = await Product.countDocuments({ 
      stockQuantity: { $lte: 0 } 
    });

    const inStockProducts = await Product.countDocuments({ 
      stockQuantity: { $gte: 10 } 
    });

    // 2. Category Statistics
    const totalCategories = await Category.countDocuments();
    
    // Get categories with product counts
    const categoriesWithCounts = await Category.aggregate([
      {
        $lookup: {
          from: 'products',
          localField: '_id',
          foreignField: 'category',
          as: 'products'
        }
      },
      {
        $project: {
          name: 1,
          productCount: { $size: '$products' }
        }
      },
      { $sort: { productCount: -1 } },
      { $limit: 5 }
    ]);

    // 3. Brand Statistics
    const totalBrands = await Brand.countDocuments();
    
    // Get brands with product counts
    const brandsWithCounts = await Brand.aggregate([
      {
        $lookup: {
          from: 'products',
          localField: '_id',
          foreignField: 'brand',
          as: 'products'
        }
      },
      {
        $project: {
          name: 1,
          logo: 1,
          productCount: { $size: '$products' }
        }
      },
      { $sort: { productCount: -1 } },
      { $limit: 5 }
    ]);

    // 4. Recent Products (last 5)
    const recentProducts = await Product.find()
      .populate('brand', 'name')
      .populate('category', 'name')
      .sort({ createdAt: -1 })
      .limit(5)
      .select('title mainSku sellingPrice stockQuantity status isFeatured createdAt')
      .lean();

    // 5. Top Products by Stock Value (sellingPrice * stockQuantity)
    const topStockValueProducts = await Product.aggregate([
      {
        $match: { status: 'active' }
      },
      {
        $project: {
          title: 1,
          mainSku: 1,
          sellingPrice: 1,
          stockQuantity: 1,
          stockValue: { $multiply: ['$sellingPrice', '$stockQuantity'] }
        }
      },
      { $sort: { stockValue: -1 } },
      { $limit: 5 }
    ]);

    // 6. Product Creation Trend (last 6 months)
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

    const productTrend = await Product.aggregate([
      {
        $match: {
          createdAt: { $gte: sixMonthsAgo }
        }
      },
      {
        $group: {
          _id: {
            year: { $year: '$createdAt' },
            month: { $month: '$createdAt' }
          },
          count: { $sum: 1 }
        }
      },
      {
        $sort: { '_id.year': 1, '_id.month': 1 }
      },
      {
        $limit: 6
      }
    ]);

    // Format product trend data
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const formattedProductTrend = productTrend.map(item => ({
      month: `${monthNames[item._id.month - 1]} ${item._id.year}`,
      products: item.count
    }));

    // 7. Price Statistics
    const priceStats = await Product.aggregate([
      {
        $group: {
          _id: null,
          avgPrice: { $avg: '$sellingPrice' },
          maxPrice: { $max: '$sellingPrice' },
          minPrice: { $min: '$sellingPrice' },
          totalStockValue: { 
            $sum: { $multiply: ['$sellingPrice', '$stockQuantity'] } 
          }
        }
      }
    ]);

    // 8. Featured Products List
    const featuredProductsList = await Product.find({ isFeatured: true, status: 'active' })
      .populate('brand', 'name logo')
      .populate('category', 'name')
      .limit(5)
      .select('title mainSku sellingPrice mainImage isFeatured')
      .lean();

    // 9. Status Distribution
    const statusDistribution = [
      { status: 'Active', count: activeProducts, color: '#10b981' },
      { status: 'Inactive', count: inactiveProducts, color: '#ef4444' },
      { status: 'Draft', count: draftProducts, color: '#f59e0b' }
    ];

    // Calculate percentages
    const totalWithStatus = activeProducts + inactiveProducts + draftProducts;
    const statusDistributionWithPercent = statusDistribution.map(item => ({
      ...item,
      percentage: totalWithStatus > 0 ? 
        Math.round((item.count / totalWithStatus) * 100) : 0
    }));

    // 10. Category Product Distribution (for pie chart)
    const categoryDistribution = await Category.aggregate([
      {
        $lookup: {
          from: 'products',
          localField: '_id',
          foreignField: 'category',
          as: 'products'
        }
      },
      {
        $project: {
          name: 1,
          value: { $size: '$products' },
          productCount: { $size: '$products' }
        }
      },
      { $match: { value: { $gt: 0 } } },
      { $sort: { value: -1 } },
      { $limit: 8 }
    ]);

    // Add colors for chart
    const chartColors = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884D8', '#82ca9d', '#ffc658', '#8dd1e1'];
    const categoryDistributionWithColors = categoryDistribution.map((item, index) => ({
      ...item,
      color: chartColors[index % chartColors.length]
    }));

    // 11. Brand Product Count (for bar chart)
    const brandDistribution = await Brand.aggregate([
      {
        $lookup: {
          from: 'products',
          localField: '_id',
          foreignField: 'brand',
          as: 'products'
        }
      },
      {
        $project: {
          name: 1,
          products: { $size: '$products' }
        }
      },
      { $match: { products: { $gt: 0 } } },
      { $sort: { products: -1 } },
      { $limit: 10 }
    ]);

    // Prepare final response
    res.json({
      success: true,
      data: {
        // Basic Stats
        summary: {
          totalProducts,
          activeProducts,
          inactiveProducts,
          draftProducts,
          featuredProducts,
          totalCategories,
          totalBrands
        },
        
        // Stock Statistics
        stock: {
          inStock: inStockProducts,
          lowStock: lowStockProducts,
          outOfStock: outOfStockProducts
        },

        // Price Statistics
        pricing: priceStats[0] || {
          avgPrice: 0,
          maxPrice: 0,
          minPrice: 0,
          totalStockValue: 0
        },

        // Charts Data
        charts: {
          productTrend: formattedProductTrend,
          statusDistribution: statusDistributionWithPercent,
          categoryDistribution: categoryDistributionWithColors,
          brandDistribution
        },

        // Lists
        lists: {
          recentProducts,
          topStockValueProducts,
          featuredProducts: featuredProductsList,
          topCategories: categoriesWithCounts,
          topBrands: brandsWithCounts
        },

        // Timestamps
        lastUpdated: new Date(),
        timeRange: {
          from: sixMonthsAgo,
          to: new Date()
        }
      }
    });

  } catch (error) {
    console.error('Dashboard stats error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch dashboard statistics',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

/* =========================
   GET SALES ANALYTICS (If you add sales later)
========================= */
export const getSalesAnalytics = async (req, res) => {
  try {
    // This endpoint is for future implementation
    // You can add sales/order tracking later
    
    res.json({
      success: true,
      message: 'Sales analytics endpoint - ready for implementation',
      data: {
        monthlySales: [],
        topSellingProducts: [],
        revenueTrend: []
      }
    });
  } catch (error) {
    console.error('Sales analytics error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch sales analytics'
    });
  }
};

/* =========================
   GET INVENTORY ALERTS
========================= */
export const getInventoryAlerts = async (req, res) => {
  try {
    const lowStockThreshold = 10;
    
    // Get low stock products
    const lowStockProducts = await Product.find({
      stockQuantity: { $lt: lowStockThreshold, $gt: 0 },
      status: 'active'
    })
      .populate('brand', 'name')
      .populate('category', 'name')
      .select('title mainSku stockQuantity sellingPrice mainImage')
      .sort({ stockQuantity: 1 })
      .limit(20)
      .lean();

    // Get out of stock products
    const outOfStockProducts = await Product.find({
      stockQuantity: { $lte: 0 },
      status: 'active'
    })
      .populate('brand', 'name')
      .populate('category', 'name')
      .select('title mainSku stockQuantity sellingPrice mainImage')
      .limit(20)
      .lean();

    res.json({
      success: true,
      data: {
        lowStockProducts,
        outOfStockProducts,
        alerts: {
          lowStockCount: lowStockProducts.length,
          outOfStockCount: outOfStockProducts.length,
          totalAlerts: lowStockProducts.length + outOfStockProducts.length,
          threshold: lowStockThreshold
        }
      }
    });
  } catch (error) {
    console.error('Inventory alerts error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch inventory alerts'
    });
  }
};

/* =========================
   GET RECENT ACTIVITIES
========================= */
export const getRecentActivities = async (req, res) => {
  try {
    // Get recent products
    const recentProducts = await Product.find()
      .populate('brand', 'name')
      .populate('category', 'name')
      .sort({ updatedAt: -1 })
      .limit(10)
      .select('title mainSku status updatedAt action')
      .lean();

    // Format activities
    const activities = recentProducts.map(product => ({
      type: 'product_update',
      title: `Product ${product.status === 'active' ? 'activated' : 'updated'}`,
      description: `${product.title} (${product.mainSku})`,
      timestamp: product.updatedAt,
      icon: product.status === 'active' ? 'check-circle' : 'edit',
      color: product.status === 'active' ? 'success' : 'info'
    }));

    // Add sample activities (you can replace with actual activity log)
    const sampleActivities = [
      {
        type: 'system',
        title: 'System Maintenance',
        description: 'Weekly database backup completed',
        timestamp: new Date(Date.now() - 3600000), // 1 hour ago
        icon: 'database',
        color: 'secondary'
      },
      {
        type: 'user',
        title: 'New User Registered',
        description: 'Admin user logged into the system',
        timestamp: new Date(Date.now() - 7200000), // 2 hours ago
        icon: 'user',
        color: 'primary'
      }
    ];

    res.json({
      success: true,
      data: {
        activities: [...activities, ...sampleActivities].sort((a, b) => 
          new Date(b.timestamp) - new Date(a.timestamp)
        ).slice(0, 15), // Limit to 15 most recent
        totalActivities: activities.length + sampleActivities.length
      }
    });
  } catch (error) {
    console.error('Recent activities error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch recent activities'
    });
  }
};