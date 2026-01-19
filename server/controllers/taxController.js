import mongoose from 'mongoose';
import { Tax } from '../models/taxModel.js';

/* =========================
   CREATE TAX
========================= */
export const createTax = async (req, res) => {
  try {
    const { name, rate, cgst, sgst, igst } = req.body;

    // Validation
    if (!name || !rate || cgst === undefined || sgst === undefined || igst === undefined) {
      return res.status(400).json({
        success: false,
        message: 'All fields are required: name, rate, cgst, sgst, igst'
      });
    }

    // Validate rate percentages
    if (rate < 0 || cgst < 0 || sgst < 0 || igst < 0) {
      return res.status(400).json({
        success: false,
        message: 'Tax rates cannot be negative'
      });
    }

    // Check if tax with same name or rate already exists
    const existingTax = await Tax.findOne({
      $or: [
        { name: { $regex: new RegExp(`^${name}$`, 'i') } },
        { rate: rate }
      ]
    });

    if (existingTax) {
      return res.status(400).json({
        success: false,
        message: 'Tax with same name or rate already exists'
      });
    }

    // Validate CGST + SGST = IGST (for same state vs inter-state)
    const totalStateTax = cgst + sgst;
    if (Math.abs(totalStateTax - igst) > 0.01) { // Allow small floating point differences
      return res.status(400).json({
        success: false,
        message: `CGST (${cgst}%) + SGST (${sgst}%) = ${totalStateTax}% must equal IGST (${igst}%)`
      });
    }

    // Validate CGST and SGST are equal (as per Indian GST rules)
    if (Math.abs(cgst - sgst) > 0.01) {
      return res.status(400).json({
        success: false,
        message: 'CGST and SGST must be equal as per Indian GST rules'
      });
    }

    // Create tax
    const tax = await Tax.create({
      name,
      rate: parseFloat(rate),
      cgst: parseFloat(cgst),
      sgst: parseFloat(sgst),
      igst: parseFloat(igst),
      isActive: true
    });

    res.status(201).json({
      success: true,
      message: 'Tax created successfully',
      data: tax
    });
  } catch (error) {
    console.error('Create Tax Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create tax slab'
    });
  }
};

/* =========================
   GET ALL TAXES
========================= */
export const getAllTaxes = async (req, res) => {
  try {
    const { 
      page = 1, 
      limit = 20, 
      search = '',
      isActive,
      sortBy = 'rate',
      sortOrder = 'asc' 
    } = req.query;

    const query = {};

    // Search functionality
    if (search.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      query.$or = [
        { name: regex },
        { rate: !isNaN(search) ? parseFloat(search) : null }
      ].filter(condition => condition.rate !== null || condition.name);
    }

    // Filter by active status
    if (isActive !== undefined) {
      query.isActive = isActive === 'true';
    }

    const skip = (page - 1) * limit;
    const sortDirection = sortOrder === 'desc' ? -1 : 1;

    const taxes = await Tax.find(query)
      .sort({ [sortBy]: sortDirection })
      .skip(skip)
      .limit(Number(limit))
      .lean();

    const total = await Tax.countDocuments(query);

    res.json({
      success: true,
      data: taxes,
      pagination: {
        total,
        page: Number(page),
        limit: Number(limit),
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get Taxes Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch taxes'
    });
  }
};

/* =========================
   GET ACTIVE TAXES (for dropdowns)
========================= */
export const getActiveTaxes = async (req, res) => {
  try {
    const taxes = await Tax.find({ isActive: true })
      .sort({ rate: 1 })
      .select('name rate cgst sgst igst')
      .lean();

    res.json({
      success: true,
      data: taxes
    });
  } catch (error) {
    console.error('Get Active Taxes Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch active taxes'
    });
  }
};

/* =========================
   GET TAX BY ID
========================= */
export const getTaxById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid tax ID'
      });
    }

    const tax = await Tax.findById(id).lean();

    if (!tax) {
      return res.status(404).json({
        success: false,
        message: 'Tax not found'
      });
    }

    res.json({ success: true, data: tax });
  } catch (error) {
    console.error('Get Tax By ID Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch tax'
    });
  }
};

/* =========================
   UPDATE TAX
========================= */
export const updateTax = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, rate, cgst, sgst, igst, isActive } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid tax ID'
      });
    }

    const tax = await Tax.findById(id);
    if (!tax) {
      return res.status(404).json({
        success: false,
        message: 'Tax not found'
      });
    }

    // If updating rate values, validate them
    if (rate !== undefined || cgst !== undefined || sgst !== undefined || igst !== undefined) {
      const newRate = rate !== undefined ? parseFloat(rate) : tax.rate;
      const newCgst = cgst !== undefined ? parseFloat(cgst) : tax.cgst;
      const newSgst = sgst !== undefined ? parseFloat(sgst) : tax.sgst;
      const newIgst = igst !== undefined ? parseFloat(igst) : tax.igst;

      // Validate values
      if (newRate < 0 || newCgst < 0 || newSgst < 0 || newIgst < 0) {
        return res.status(400).json({
          success: false,
          message: 'Tax rates cannot be negative'
        });
      }

      // Validate CGST + SGST = IGST
      const totalStateTax = newCgst + newSgst;
      if (Math.abs(totalStateTax - newIgst) > 0.01) {
        return res.status(400).json({
          success: false,
          message: `CGST (${newCgst}%) + SGST (${newSgst}%) = ${totalStateTax}% must equal IGST (${newIgst}%)`
        });
      }

      // Validate CGST and SGST are equal
      if (Math.abs(newCgst - newSgst) > 0.01) {
        return res.status(400).json({
          success: false,
          message: 'CGST and SGST must be equal'
        });
      }

      // Check if rate is being changed to one that already exists
      if (rate !== undefined && rate !== tax.rate) {
        const existingTax = await Tax.findOne({
          rate: newRate,
          _id: { $ne: id }
        });
        
        if (existingTax) {
          return res.status(400).json({
            success: false,
            message: `Tax with rate ${newRate}% already exists`
          });
        }
      }
    }

    // Check if name is being changed to one that already exists
    if (name && name !== tax.name) {
      const existingName = await Tax.findOne({
        name: { $regex: new RegExp(`^${name}$`, 'i') },
        _id: { $ne: id }
      });
      
      if (existingName) {
        return res.status(400).json({
          success: false,
          message: 'Tax with this name already exists'
        });
      }
    }

    // Update tax
    if (name) tax.name = name;
    if (rate !== undefined) tax.rate = parseFloat(rate);
    if (cgst !== undefined) tax.cgst = parseFloat(cgst);
    if (sgst !== undefined) tax.sgst = parseFloat(sgst);
    if (igst !== undefined) tax.igst = parseFloat(igst);
    if (isActive !== undefined) tax.isActive = isActive;

    await tax.save();

    res.json({
      success: true,
      message: 'Tax updated successfully',
      data: tax
    });
  } catch (error) {
    console.error('Update Tax Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update tax'
    });
  }
};

/* =========================
   DELETE TAX
========================= */
export const deleteTax = async (req, res) => {
  try {
    const { id } = req.params;
    const { method = 'soft' } = req.query;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid tax ID'
      });
    }

    const tax = await Tax.findById(id);
    if (!tax) {
      return res.status(404).json({
        success: false,
        message: 'Tax not found'
      });
    }

    // Check if tax is being used by any product
    const Product = mongoose.model('Product');
    const productUsingTax = await Product.findOne({ tax: id });
    
    if (productUsingTax) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete tax. It is being used by one or more products.'
      });
    }

    if (method === 'hard') {
      await Tax.findByIdAndDelete(id);
      return res.json({
        success: true,
        message: 'Tax permanently deleted'
      });
    }

    // Soft delete (deactivate)
    tax.isActive = false;
    await tax.save();

    res.json({
      success: true,
      message: 'Tax deactivated successfully'
    });
  } catch (error) {
    console.error('Delete Tax Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete tax'
    });
  }
};

/* =========================
   GET TAX STATISTICS
========================= */
export const getTaxStats = async (req, res) => {
  try {
    const totalTaxes = await Tax.countDocuments();
    const activeTaxes = await Tax.countDocuments({ isActive: true });
    const inactiveTaxes = await Tax.countDocuments({ isActive: false });

    // Get tax rate distribution
    const rateDistribution = await Tax.aggregate([
      {
        $group: {
          _id: '$rate',
          count: { $sum: 1 },
          names: { $push: '$name' }
        }
      },
      { $sort: { '_id': 1 } }
    ]);

    res.json({
      success: true,
      data: {
        totalTaxes,
        activeTaxes,
        inactiveTaxes,
        rateDistribution
      }
    });
  } catch (error) {
    console.error('Get Tax Stats Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch tax statistics'
    });
  }
};

/* =========================
   BULK DELETE TAXES
========================= */
export const bulkDeleteTaxes = async (req, res) => {
  try {
    const { taxIds, method = 'soft' } = req.body;

    if (!taxIds || !Array.isArray(taxIds) || taxIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Please provide an array of tax IDs to delete'
      });
    }

    // Validate all IDs
    const invalidIds = taxIds.filter(id => !mongoose.Types.ObjectId.isValid(id));
    if (invalidIds.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Invalid tax IDs: ${invalidIds.join(', ')}`
      });
    }

    // Check if any tax is being used by products
    const Product = mongoose.model('Product');
    const taxesInUse = await Product.find({
      tax: { $in: taxIds }
    }).distinct('tax');

    if (taxesInUse.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot delete taxes that are in use by products. Affected tax IDs: ${taxesInUse.join(', ')}`
      });
    }

    let result;
    if (method === 'hard') {
      result = await Tax.deleteMany({ _id: { $in: taxIds } });
    } else {
      result = await Tax.updateMany(
        { _id: { $in: taxIds } },
        { $set: { isActive: false } }
      );
    }

    res.json({
      success: true,
      message: method === 'hard' 
        ? `Successfully deleted ${result.deletedCount} tax(es)`
        : `Successfully deactivated ${result.modifiedCount} tax(es)`,
      data: {
        affectedCount: result.deletedCount || result.modifiedCount
      }
    });
  } catch (error) {
    console.error('Bulk Delete Taxes Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete taxes'
    });
  }
};