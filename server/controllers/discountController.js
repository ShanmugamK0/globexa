import mongoose from 'mongoose';
import { Discount } from '../models/discountModel.js';

/* =========================
   CREATE DISCOUNT
========================= */
export const createDiscount = async (req, res) => {
  try {
    const { name, type, value, startDate, endDate } = req.body;

    // Validation
    if (!name || !type || value === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Name, type, and value are required'
      });
    }

    if (!['percentage', 'fixed'].includes(type)) {
      return res.status(400).json({
        success: false,
        message: 'Type must be either "percentage" or "fixed"'
      });
    }

    if (value < 0) {
      return res.status(400).json({
        success: false,
        message: 'Value cannot be negative'
      });
    }

    if (type === 'percentage' && value > 100) {
      return res.status(400).json({
        success: false,
        message: 'Percentage value cannot exceed 100%'
      });
    }

    // Validate date range
    if (startDate && endDate) {
      const start = new Date(startDate);
      const end = new Date(endDate);
      
      if (start >= end) {
        return res.status(400).json({
          success: false,
          message: 'Start date must be before end date'
        });
      }

      if (end < new Date()) {
        return res.status(400).json({
          success: false,
          message: 'End date cannot be in the past'
        });
      }
    }

    // Check if discount with same name already exists
    const existingDiscount = await Discount.findOne({
      name: { $regex: new RegExp(`^${name}$`, 'i') }
    });

    if (existingDiscount) {
      return res.status(400).json({
        success: false,
        message: 'Discount with this name already exists'
      });
    }

    // Create discount
    const discount = await Discount.create({
      name,
      type,
      value: parseFloat(value),
      startDate: startDate ? new Date(startDate) : null,
      endDate: endDate ? new Date(endDate) : null,
      isActive: true
    });

    res.status(201).json({
      success: true,
      message: 'Discount created successfully',
      data: discount
    });
  } catch (error) {
    console.error('Create Discount Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create discount'
    });
  }
};

/* =========================
   GET ALL DISCOUNTS
========================= */
export const getAllDiscounts = async (req, res) => {
  try {
    const { 
      page = 1, 
      limit = 20, 
      search = '',
      type,
      isActive,
      status = 'all', // all, active, expired, upcoming
      sortBy = 'createdAt',
      sortOrder = 'desc' 
    } = req.query;

    const query = {};

    // Search functionality
    if (search.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      query.$or = [
        { name: regex },
        { value: !isNaN(search) ? parseFloat(search) : null }
      ].filter(condition => condition.value !== null || condition.name);
    }

    // Filter by type
    if (type && ['percentage', 'fixed'].includes(type)) {
      query.type = type;
    }

    // Filter by active status
    if (isActive !== undefined) {
      query.isActive = isActive === 'true';
    }

    // Filter by status (active/expired/upcoming based on dates)
    const now = new Date();
    if (status === 'active') {
      query.isActive = true;
      query.$or = [
        { startDate: null, endDate: null },
        { startDate: { $lte: now }, endDate: { $gte: now } },
        { startDate: { $lte: now }, endDate: null },
        { startDate: null, endDate: { $gte: now } }
      ];
    } else if (status === 'expired') {
      query.endDate = { $lt: now };
      query.isActive = true;
    } else if (status === 'upcoming') {
      query.startDate = { $gt: now };
      query.isActive = true;
    }

    const skip = (page - 1) * limit;
    const sortDirection = sortOrder === 'desc' ? -1 : 1;

    const discounts = await Discount.find(query)
      .sort({ [sortBy]: sortDirection })
      .skip(skip)
      .limit(Number(limit))
      .lean();

    const total = await Discount.countDocuments(query);

    // Add status field to each discount
    const discountsWithStatus = discounts.map(discount => {
      const discountObj = discount.toObject ? discount.toObject() : discount;
      discountObj.status = getDiscountStatus(discountObj);
      return discountObj;
    });

    res.json({
      success: true,
      data: discountsWithStatus,
      pagination: {
        total,
        page: Number(page),
        limit: Number(limit),
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get Discounts Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch discounts'
    });
  }
};

/* =========================
   GET ACTIVE DISCOUNTS (for dropdowns)
========================= */
export const getActiveDiscounts = async (req, res) => {
  try {
    const now = new Date();

    const discounts = await Discount.find({
      isActive: true,
      $or: [
        { startDate: null, endDate: null },
        { startDate: { $lte: now }, endDate: { $gte: now } },
        { startDate: { $lte: now }, endDate: null },
        { startDate: null, endDate: { $gte: now } }
      ]
    })
      .sort({ name: 1 })
      .select('name type value startDate endDate')
      .lean();

    // Format for dropdown
    const formattedDiscounts = discounts.map(discount => ({
      _id: discount._id,
      label: `${discount.name} (${discount.type === 'percentage' ? `${discount.value}%` : `₹${discount.value}`})`,
      name: discount.name,
      type: discount.type,
      value: discount.value,
      startDate: discount.startDate,
      endDate: discount.endDate
    }));

    res.json({
      success: true,
      data: formattedDiscounts
    });
  } catch (error) {
    console.error('Get Active Discounts Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch active discounts'
    });
  }
};

/* =========================
   GET DISCOUNT BY ID
========================= */
export const getDiscountById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid discount ID'
      });
    }

    const discount = await Discount.findById(id).lean();

    if (!discount) {
      return res.status(404).json({
        success: false,
        message: 'Discount not found'
      });
    }

    // Add status field
    discount.status = getDiscountStatus(discount);

    res.json({ success: true, data: discount });
  } catch (error) {
    console.error('Get Discount By ID Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch discount'
    });
  }
};

/* =========================
   UPDATE DISCOUNT
========================= */
export const updateDiscount = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, type, value, startDate, endDate, isActive } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid discount ID'
      });
    }

    const discount = await Discount.findById(id);
    if (!discount) {
      return res.status(404).json({
        success: false,
        message: 'Discount not found'
      });
    }

    // Validate type if provided
    if (type && !['percentage', 'fixed'].includes(type)) {
      return res.status(400).json({
        success: false,
        message: 'Type must be either "percentage" or "fixed"'
      });
    }

    // Validate value if provided
    if (value !== undefined) {
      if (value < 0) {
        return res.status(400).json({
          success: false,
          message: 'Value cannot be negative'
        });
      }

      if (type === 'percentage' && value > 100) {
        return res.status(400).json({
          success: false,
          message: 'Percentage value cannot exceed 100%'
        });
      }
    }

    // Validate date range if provided
    if ((startDate !== undefined || endDate !== undefined)) {
      const newStartDate = startDate !== undefined ? new Date(startDate) : discount.startDate;
      const newEndDate = endDate !== undefined ? new Date(endDate) : discount.endDate;

      if (newStartDate && newEndDate && newStartDate >= newEndDate) {
        return res.status(400).json({
          success: false,
          message: 'Start date must be before end date'
        });
      }

      if (newEndDate && newEndDate < new Date()) {
        return res.status(400).json({
          success: false,
          message: 'End date cannot be in the past'
        });
      }
    }

    // Check if name is being changed to one that already exists
    if (name && name !== discount.name) {
      const existingDiscount = await Discount.findOne({
        name: { $regex: new RegExp(`^${name}$`, 'i') },
        _id: { $ne: id }
      });
      
      if (existingDiscount) {
        return res.status(400).json({
          success: false,
          message: 'Discount with this name already exists'
        });
      }
    }

    // Update discount
    if (name) discount.name = name;
    if (type) discount.type = type;
    if (value !== undefined) discount.value = parseFloat(value);
    if (startDate !== undefined) discount.startDate = startDate ? new Date(startDate) : null;
    if (endDate !== undefined) discount.endDate = endDate ? new Date(endDate) : null;
    if (isActive !== undefined) discount.isActive = isActive;

    await discount.save();

    // Add status field
    const updatedDiscount = discount.toObject();
    updatedDiscount.status = getDiscountStatus(updatedDiscount);

    res.json({
      success: true,
      message: 'Discount updated successfully',
      data: updatedDiscount
    });
  } catch (error) {
    console.error('Update Discount Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update discount'
    });
  }
};

/* =========================
   DELETE DISCOUNT
========================= */
export const deleteDiscount = async (req, res) => {
  try {
    const { id } = req.params;
    const { method = 'soft' } = req.query;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid discount ID'
      });
    }

    const discount = await Discount.findById(id);
    if (!discount) {
      return res.status(404).json({
        success: false,
        message: 'Discount not found'
      });
    }

    // Check if discount is being used by any product
    const Product = mongoose.model('Product');
    const productUsingDiscount = await Product.findOne({ discount: id });
    
    if (productUsingDiscount) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete discount. It is being used by one or more products.'
      });
    }

    if (method === 'hard') {
      await Discount.findByIdAndDelete(id);
      return res.json({
        success: true,
        message: 'Discount permanently deleted'
      });
    }

    // Soft delete (deactivate)
    discount.isActive = false;
    await discount.save();

    res.json({
      success: true,
      message: 'Discount deactivated successfully'
    });
  } catch (error) {
    console.error('Delete Discount Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete discount'
    });
  }
};

/* =========================
   GET DISCOUNT STATISTICS
========================= */
export const getDiscountStats = async (req, res) => {
  try {
    const now = new Date();

    const [
      totalDiscounts,
      activeDiscounts,
      expiredDiscounts,
      upcomingDiscounts,
      percentageDiscounts,
      fixedDiscounts
    ] = await Promise.all([
      Discount.countDocuments(),
      Discount.countDocuments({ 
        isActive: true,
        $or: [
          { startDate: null, endDate: null },
          { startDate: { $lte: now }, endDate: { $gte: now } }
        ]
      }),
      Discount.countDocuments({ 
        isActive: true,
        endDate: { $lt: now }
      }),
      Discount.countDocuments({ 
        isActive: true,
        startDate: { $gt: now }
      }),
      Discount.countDocuments({ type: 'percentage' }),
      Discount.countDocuments({ type: 'fixed' })
    ]);

    // Get average discount values
    const averageValues = await Discount.aggregate([
      {
        $group: {
          _id: '$type',
          averageValue: { $avg: '$value' },
          maxValue: { $max: '$value' },
          minValue: { $min: '$value' },
          count: { $sum: 1 }
        }
      }
    ]);

    res.json({
      success: true,
      data: {
        totalDiscounts,
        activeDiscounts,
        expiredDiscounts,
        upcomingDiscounts,
        percentageDiscounts,
        fixedDiscounts,
        averageValues
      }
    });
  } catch (error) {
    console.error('Get Discount Stats Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch discount statistics'
    });
  }
};

/* =========================
   BULK DELETE DISCOUNTS
========================= */
export const bulkDeleteDiscounts = async (req, res) => {
  try {
    const { discountIds, method = 'soft' } = req.body;

    if (!discountIds || !Array.isArray(discountIds) || discountIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Please provide an array of discount IDs to delete'
      });
    }

    // Validate all IDs
    const invalidIds = discountIds.filter(id => !mongoose.Types.ObjectId.isValid(id));
    if (invalidIds.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Invalid discount IDs: ${invalidIds.join(', ')}`
      });
    }

    // Check if any discount is being used by products
    const Product = mongoose.model('Product');
    const discountsInUse = await Product.find({
      discount: { $in: discountIds }
    }).distinct('discount');

    if (discountsInUse.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot delete discounts that are in use by products. Affected discount IDs: ${discountsInUse.join(', ')}`
      });
    }

    let result;
    if (method === 'hard') {
      result = await Discount.deleteMany({ _id: { $in: discountIds } });
    } else {
      result = await Discount.updateMany(
        { _id: { $in: discountIds } },
        { $set: { isActive: false } }
      );
    }

    res.json({
      success: true,
      message: method === 'hard' 
        ? `Successfully deleted ${result.deletedCount} discount(s)`
        : `Successfully deactivated ${result.modifiedCount} discount(s)`,
      data: {
        affectedCount: result.deletedCount || result.modifiedCount
      }
    });
  } catch (error) {
    console.error('Bulk Delete Discounts Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete discounts'
    });
  }
};

/* =========================
   VALIDATE DISCOUNT (for external use)
========================= */
export const validateDiscount = async (req, res) => {
  try {
    const { discountId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(discountId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid discount ID'
      });
    }

    const discount = await Discount.findById(discountId).lean();

    if (!discount) {
      return res.json({
        success: true,
        valid: false,
        message: 'Discount not found'
      });
    }

    const now = new Date();
    let isValid = discount.isActive;

    // Check date validity
    if (discount.startDate && discount.startDate > now) {
      isValid = false;
    }
    if (discount.endDate && discount.endDate < now) {
      isValid = false;
    }

    res.json({
      success: true,
      valid: isValid,
      discount: isValid ? discount : null,
      message: isValid ? 'Discount is valid' : 'Discount is expired or inactive'
    });
  } catch (error) {
    console.error('Validate Discount Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to validate discount'
    });
  }
};

/* =========================
   HELPER FUNCTION: Get Discount Status
========================= */
const getDiscountStatus = (discount) => {
  if (!discount.isActive) return 'inactive';

  const now = new Date();
  
  if (discount.startDate && discount.startDate > now) {
    return 'upcoming';
  }
  
  if (discount.endDate && discount.endDate < now) {
    return 'expired';
  }
  
  return 'active';
};