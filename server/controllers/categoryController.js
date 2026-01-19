// controllers/categoryController.js
import { Category } from '../models/categoryModel.js';
import mongoose from 'mongoose';

// ========== HELPER FUNCTIONS ==========
const generateSlug = (name) => {
  return name
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
};

const validateAttributes = (attributes) => {
  if (!Array.isArray(attributes)) return true;
  
  for (const attr of attributes) {
    if (!attr.name || typeof attr.name !== 'string') {
      return false;
    }
    if (attr.type && !['text', 'number', 'select', 'color', 'size'].includes(attr.type)) {
      return false;
    }
    if (attr.values && !Array.isArray(attr.values)) {
      return false;
    }
  }
  return true;
};

// ========== CREATE CATEGORY ==========
export const createCategory = async (req, res) => {
  try {
    console.log('Request Body:', req.body);
    const {
      name,
      parentCategory,
      description,
      image,
      icon,
      isFeatured,
      isActive,
      metaTitle,
      metaDescription,
      attributes,
      sortOrder
    } = req.body;

    // Validation
    if (!name || name.trim() === '') {
      return res.status(400).json({
        success: false,
        message: 'Category name is required'
      });
    }

    // Check if category already exists (case-insensitive)
    const existingCategory = await Category.findOne({ 
      name: { $regex: new RegExp(`^${name.trim()}$`, 'i') } 
    });
    
    if (existingCategory) {
      return res.status(400).json({
        success: false,
        message: 'Category with this name already exists'
      });
    }

    // Validate parent category if provided
    let parentCategoryData = null;
    if (parentCategory) {
      if (!mongoose.Types.ObjectId.isValid(parentCategory)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid parent category ID'
        });
      }

      parentCategoryData = await Category.findById(parentCategory);
      if (!parentCategoryData) {
        return res.status(404).json({
          success: false,
          message: 'Parent category not found'
        });
      }

      // Prevent circular reference
      if (parentCategory === req.body._id) {
        return res.status(400).json({
          success: false,
          message: 'Category cannot be its own parent'
        });
      }
    }

    // Validate attributes if provided
    if (attributes && !validateAttributes(attributes)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid attributes format'
      });
    }

    // Generate slug
    const slug = generateSlug(name);

    // Check if slug already exists
    const existingSlug = await Category.findOne({ slug });
    if (existingSlug) {
      return res.status(400).json({
        success: false,
        message: 'Category with this slug already exists'
      });
    }

    // Create category - ancestors will be automatically populated by middleware
    const category = new Category({
      name: name.trim(),
      slug,
      parentCategory: parentCategory || null,
      description: description?.trim(),
      image,
      icon,
      isFeatured: isFeatured || false,
      isActive: isActive !== undefined ? isActive : true,
      metaTitle: metaTitle?.trim(),
      metaDescription: metaDescription?.trim(),
      attributes: attributes || [],
      sortOrder: sortOrder || 0,
      createdBy: req.user?._id // Assuming you have user authentication
    });

    await category.save();

    // Get the category with populated fields
    const populatedCategory = await Category.findById(category._id)
      .populate('parentCategory', 'name slug level')
      .populate('createdBy', 'name email')
      .exec();

    res.status(201).json({
      success: true,
      message: 'Category created successfully',
      data: populatedCategory
    });

  } catch (error) {
    console.error('Create Category Error:', error);
    
    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: 'Category with this name or slug already exists'
      });
    }

    if (error.message.includes('Circular reference')) {
      return res.status(400).json({
        success: false,
        message: error.message
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to create category',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// ========== GET ALL CATEGORIES ==========
export const getAllCategories = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 50,
      sortBy = 'sortOrder',
      sortOrder = 'asc',
      search = '',
      parent = null,
      isActive = null,
      isFeatured = null,
      includeChildren = false,
      level = null
    } = req.query;

    // Build query
    const query = {};
    
    // Search by name, slug, or description
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { slug: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } }
      ];
    }

    // Filter by parent category
    if (parent === 'null' || parent === '') {
      query.parentCategory = null;
    } else if (parent) {
      if (!mongoose.Types.ObjectId.isValid(parent)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid parent category ID'
        });
      }
      query.parentCategory = parent;
    }

    // Filter by level
    if (level !== null && !isNaN(level)) {
      query.level = parseInt(level);
    }

    // Filter by active status
    if (isActive !== null) {
      query.isActive = isActive === 'true';
    }

    // Filter by featured status
    if (isFeatured !== null) {
      query.isFeatured = isFeatured === 'true';
    }

    // Pagination
    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skip = (pageNum - 1) * limitNum;

    // Sorting
    const sort = {};
    sort[sortBy] = sortOrder === 'desc' ? -1 : 1;

    // Execute query
    const categories = await Category.find(query)
      .populate('parentCategory', 'name slug level')
      .populate('createdBy', 'name email')
      .sort(sort)
      .skip(skip)
      .limit(limitNum)
      .lean();

    // Get total count for pagination
    const total = await Category.countDocuments(query);

    // Include children if requested
    let result = categories;
    if (includeChildren === 'true') {
      result = await buildCategoryTreeWithAncestors(categories);
    } else {
      // Add virtual properties for each category
      result = categories.map(cat => ({
        ...cat,
        fullPath: cat.ancestors ? cat.ancestors.map(a => a.name).concat(cat.name).join(' > ') : cat.name,
        childrenCount: 0 // Will be populated if needed
      }));
    }

    res.status(200).json({
      success: true,
      message: 'Categories retrieved successfully',
      data: result,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        pages: Math.ceil(total / limitNum)
      }
    });

  } catch (error) {
    console.error('Get All Categories Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve categories',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// Helper function to build category tree using ancestors
const buildCategoryTreeWithAncestors = async (categories) => {
  const categoryMap = new Map();
  const rootCategories = [];

  // First pass: create map and find root categories
  for (const category of categories) {
    const categoryWithChildren = {
      ...category,
      fullPath: category.ancestors ? category.ancestors.map(a => a.name).concat(category.name).join(' > ') : category.name,
      children: []
    };
    
    categoryMap.set(category._id.toString(), categoryWithChildren);
    
    if (!category.parentCategory) {
      rootCategories.push(categoryWithChildren);
    }
  }

  // Second pass: build tree structure
  for (const category of categoryMap.values()) {
    if (category.parentCategory) {
      const parent = categoryMap.get(category.parentCategory.toString());
      if (parent) {
        parent.children.push(category);
        parent.children.sort((a, b) => a.sortOrder - b.sortOrder);
      } else {
        // Parent not in current query results, add to root
        rootCategories.push(category);
      }
    }
  }

  // Sort root categories
  rootCategories.sort((a, b) => a.sortOrder - b.sortOrder);

  return rootCategories;
};

// ========== GET CATEGORY BY ID ==========
export const getCategoryById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid category ID'
      });
    }

    const category = await Category.findById(id)
      .populate('parentCategory', 'name slug level isActive')
      .populate('createdBy', 'name email')
      .populate('updatedBy', 'name email')
      .lean();

    if (!category) {
      return res.status(404).json({
        success: false,
        message: 'Category not found'
      });
    }

    // Get direct children
    const children = await Category.find({ parentCategory: id })
      .select('name slug level isActive isFeatured image sortOrder productCount')
      .sort({ sortOrder: 1, name: 1 })
      .lean();

    // Get all descendants count
    const descendantsCount = await Category.countDocuments({
      'ancestors.categoryId': id
    });

    // Get sibling categories
    const siblings = await Category.find({
      parentCategory: category.parentCategory,
      _id: { $ne: id }
    })
    .select('name slug level isActive isFeatured')
    .sort({ sortOrder: 1, name: 1 })
    .lean();

    // Add virtual properties
    const categoryWithExtras = {
      ...category,
      fullPath: category.ancestors ? category.ancestors.map(a => a.name).concat(category.name).join(' > ') : category.name,
      slugPath: category.ancestors ? category.ancestors.map(a => a.slug).concat(category.slug).join('/') : category.slug,
      children,
      descendantsCount,
      siblings
    };

    res.status(200).json({
      success: true,
      message: 'Category retrieved successfully',
      data: categoryWithExtras
    });

  } catch (error) {
    console.error('Get Category By ID Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve category',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// ========== GET CATEGORY BY SLUG ==========
export const getCategoryBySlug = async (req, res) => {
  try {
    const { slug } = req.params;

    const category = await Category.findOne({ slug })
      .populate('parentCategory', 'name slug level')
      .populate('createdBy', 'name email')
      .lean();

    if (!category) {
      return res.status(404).json({
        success: false,
        message: 'Category not found'
      });
    }

    // Get direct children
    const children = await Category.find({ parentCategory: category._id })
      .select('name slug level isActive isFeatured image icon sortOrder productCount')
      .sort({ sortOrder: 1, name: 1 })
      .lean();

    // Get category chain (breadcrumbs)
    const breadcrumbs = category.ancestors ? [...category.ancestors] : [];
    breadcrumbs.push({
      categoryId: category._id,
      name: category.name,
      slug: category.slug,
      level: category.level,
      isCurrent: true
    });

    const categoryWithExtras = {
      ...category,
      fullPath: category.ancestors ? category.ancestors.map(a => a.name).concat(category.name).join(' > ') : category.name,
      slugPath: category.ancestors ? category.ancestors.map(a => a.slug).concat(category.slug).join('/') : category.slug,
      breadcrumbs,
      children
    };

    res.status(200).json({
      success: true,
      message: 'Category retrieved successfully',
      data: categoryWithExtras
    });

  } catch (error) {
    console.error('Get Category By Slug Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve category',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// ========== UPDATE CATEGORY ==========
export const updateCategory = async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  
  try {
    const { id } = req.params;
    const updates = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid category ID'
      });
    }

    // Check if category exists
    const category = await Category.findById(id).session(session);
    if (!category) {
      await session.abortTransaction();
      return res.status(404).json({
        success: false,
        message: 'Category not found'
      });
    }

    // Prevent updating to existing name
    if (updates.name && updates.name.trim() !== category.name) {
      const existingName = await Category.findOne({
        name: { $regex: new RegExp(`^${updates.name.trim()}$`, 'i') },
        _id: { $ne: id }
      }).session(session);
      
      if (existingName) {
        await session.abortTransaction();
        return res.status(400).json({
          success: false,
          message: 'Category with this name already exists'
        });
      }
    }

    // Validate parent category
    if (updates.hasOwnProperty('parentCategory')) {
      if (updates.parentCategory === null || updates.parentCategory === '') {
        updates.parentCategory = null;
      } else if (updates.parentCategory) {
        if (!mongoose.Types.ObjectId.isValid(updates.parentCategory)) {
          await session.abortTransaction();
          return res.status(400).json({
            success: false,
            message: 'Invalid parent category ID'
          });
        }

        // Check if parent exists
        const parentExists = await Category.findById(updates.parentCategory).session(session);
        if (!parentExists) {
          await session.abortTransaction();
          return res.status(404).json({
            success: false,
            message: 'Parent category not found'
          });
        }

        // Prevent circular reference
        if (updates.parentCategory === id) {
          await session.abortTransaction();
          return res.status(400).json({
            success: false,
            message: 'Category cannot be its own parent'
          });
        }

        // Use the model method to check circular reference
        const isCircular = await category.checkCircularReference(id, updates.parentCategory);
        if (isCircular) {
          await session.abortTransaction();
          return res.status(400).json({
            success: false,
            message: 'Cannot make a category a child of its descendant'
          });
        }
      }
    }

    // Validate attributes
    if (updates.attributes && !validateAttributes(updates.attributes)) {
      await session.abortTransaction();
      return res.status(400).json({
        success: false,
        message: 'Invalid attributes format'
      });
    }

    // Generate new slug if name changed
    if (updates.name && updates.name.trim() !== category.name) {
      const newSlug = generateSlug(updates.name);
      
      // Check if new slug exists
      const existingSlug = await Category.findOne({
        slug: newSlug,
        _id: { $ne: id }
      }).session(session);
      
      if (existingSlug) {
        await session.abortTransaction();
        return res.status(400).json({
          success: false,
          message: 'Category with this slug already exists'
        });
      }
      
      updates.slug = newSlug;
    }

    // Add updatedBy user
    if (req.user) {
      updates.updatedBy = req.user._id;
    }

    // Trim string fields
    if (updates.name) updates.name = updates.name.trim();
    if (updates.description) updates.description = updates.description.trim();
    if (updates.metaTitle) updates.metaTitle = updates.metaTitle.trim();
    if (updates.metaDescription) updates.metaDescription = updates.metaDescription.trim();

    // Update category
    Object.keys(updates).forEach(key => {
      category[key] = updates[key];
    });

    await category.save({ session });

    // The middleware will automatically update ancestors for this category
    // and all its descendants when parentCategory changes

    await session.commitTransaction();

    // Get updated category with populated fields
    const updatedCategory = await Category.findById(id)
      .populate('parentCategory', 'name slug level')
      .populate('updatedBy', 'name email')
      .exec();

    res.status(200).json({
      success: true,
      message: 'Category updated successfully',
      data: updatedCategory
    });

  } catch (error) {
    console.error('Update Category Error:', error);
    await session.abortTransaction();
    
    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: 'Category with this name or slug already exists'
      });
    }

    if (error.message.includes('Circular reference')) {
      return res.status(400).json({
        success: false,
        message: error.message
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to update category',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  } finally {
    session.endSession();
  }
};

// ========== DELETE CATEGORY ==========
export const deleteCategory = async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  
  try {
    const { id } = req.params;
    const { method = 'soft' } = req.query; // 'soft' or 'hard'

    if (!mongoose.Types.ObjectId.isValid(id)) {
      await session.abortTransaction();
      return res.status(400).json({
        success: false,
        message: 'Invalid category ID'
      });
    }

    // Check if category exists
    const category = await Category.findById(id).session(session);
    if (!category) {
      await session.abortTransaction();
      return res.status(404).json({
        success: false,
        message: 'Category not found'
      });
    }

    // Check if category has children
    const childCount = await Category.countDocuments({ parentCategory: id }).session(session);
    if (childCount > 0) {
      await session.abortTransaction();
      return res.status(400).json({
        success: false,
        message: 'Cannot delete category with subcategories. Please delete subcategories first or reassign them.'
      });
    }

    // Check if category has products
    // Note: You'll need to import Product model
    // const Product = mongoose.model('Product');
    // const productCount = await Product.countDocuments({ category: id }).session(session);
    // if (productCount > 0) {
    //   await session.abortTransaction();
    //   return res.status(400).json({
    //     success: false,
    //     message: 'Cannot delete category with associated products. Please reassign products first.'
    //   });
    // }

    if (method === 'hard') {
      // Hard delete
      await Category.findByIdAndDelete(id).session(session);
      await session.commitTransaction();
      
      res.status(200).json({
        success: true,
        message: 'Category permanently deleted successfully'
      });
    } else {
      // Soft delete
      category.isActive = false;
      category.updatedBy = req.user?._id;
      await category.save({ session });
      await session.commitTransaction();
      
      res.status(200).json({
        success: true,
        message: 'Category deactivated successfully',
        data: category
      });
    }

  } catch (error) {
    console.error('Delete Category Error:', error);
    await session.abortTransaction();
    
    if (error.name === 'ValidationError') {
      return res.status(400).json({
        success: false,
        message: error.message
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to delete category',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  } finally {
    session.endSession();
  }
};

// ========== BULK UPDATE CATEGORIES ==========
export const bulkUpdateCategories = async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  
  try {
    const { ids, updates } = req.body;

    if (!Array.isArray(ids) || ids.length === 0) {
      await session.abortTransaction();
      return res.status(400).json({
        success: false,
        message: 'Category IDs array is required'
      });
    }

    // Validate all IDs
    const invalidIds = ids.filter(id => !mongoose.Types.ObjectId.isValid(id));
    if (invalidIds.length > 0) {
      await session.abortTransaction();
      return res.status(400).json({
        success: false,
        message: `Invalid category IDs: ${invalidIds.join(', ')}`
      });
    }

    // Build update object
    const updateData = {};
    const allowedFields = ['isActive', 'isFeatured', 'sortOrder'];
    
    Object.keys(updates).forEach(key => {
      if (allowedFields.includes(key)) {
        updateData[key] = updates[key];
      }
    });

    // Note: We don't allow bulk parentCategory updates as it requires complex hierarchy updates
    if (updates.parentCategory) {
      await session.abortTransaction();
      return res.status(400).json({
        success: false,
        message: 'Cannot update parentCategory in bulk operation. Please update categories individually.'
      });
    }

    if (Object.keys(updateData).length === 0) {
      await session.abortTransaction();
      return res.status(400).json({
        success: false,
        message: 'No valid fields to update'
      });
    }

    // Add updatedBy if user is authenticated
    if (req.user) {
      updateData.updatedBy = req.user._id;
    }

    // Perform bulk update
    const result = await Category.updateMany(
      { _id: { $in: ids } },
      { $set: updateData },
      { session }
    );

    await session.commitTransaction();

    res.status(200).json({
      success: true,
      message: 'Categories updated successfully',
      data: {
        matchedCount: result.matchedCount,
        modifiedCount: result.modifiedCount
      }
    });

  } catch (error) {
    console.error('Bulk Update Categories Error:', error);
    await session.abortTransaction();
    res.status(500).json({
      success: false,
      message: 'Failed to update categories',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  } finally {
    session.endSession();
  }
};

// ========== GET CATEGORY TREE ==========
export const getCategoryTree = async (req, res) => {
  try {
    const { 
      includeInactive = false,
      maxDepth = 10,
      parentId = null
    } = req.query;

    const options = {
      includeInactive: includeInactive === 'true',
      maxDepth: parseInt(maxDepth) || 10,
      parentId: parentId || null
    };

    const tree = await Category.getTree(options);

    res.status(200).json({
      success: true,
      message: 'Category tree retrieved successfully',
      data: tree
    });

  } catch (error) {
    console.error('Get Category Tree Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve category tree',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// ========== GET HIERARCHY LIST ==========
export const getHierarchyList = async (req, res) => {
  try {
    const list = await Category.getHierarchyList();

    res.status(200).json({
      success: true,
      message: 'Category hierarchy list retrieved successfully',
      data: list
    });

  } catch (error) {
    console.error('Get Hierarchy List Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve hierarchy list',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// ========== GET CATEGORY BY SLUG PATH ==========
export const getCategoryBySlugPath = async (req, res) => {
  try {
    const { slugPath } = req.params;

    const category = await Category.findBySlugPath(slugPath);
    
    if (!category) {
      return res.status(404).json({
        success: false,
        message: 'Category not found'
      });
    }

    res.status(200).json({
      success: true,
      message: 'Category retrieved successfully',
      data: category
    });

  } catch (error) {
    console.error('Get Category By Slug Path Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve category',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// ========== GET BRANCH CATEGORIES ==========
export const getBranchCategories = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid category ID'
      });
    }

    const branchCategories = await Category.getBranchCategories(id);

    res.status(200).json({
      success: true,
      message: 'Branch categories retrieved successfully',
      data: branchCategories
    });

  } catch (error) {
    console.error('Get Branch Categories Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve branch categories',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// ========== MOVE CATEGORY ==========
export const moveCategory = async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  
  try {
    const { id } = req.params;
    const { newParentId } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      await session.abortTransaction();
      return res.status(400).json({
        success: false,
        message: 'Invalid category ID'
      });
    }

    // Check if category exists
    const category = await Category.findById(id).session(session);
    if (!category) {
      await session.abortTransaction();
      return res.status(404).json({
        success: false,
        message: 'Category not found'
      });
    }

    // Use the moveToParent method from the model
    await category.moveToParent(newParentId || null);

    await session.commitTransaction();

    // Get updated category
    const updatedCategory = await Category.findById(id)
      .populate('parentCategory', 'name slug level')
      .populate('updatedBy', 'name email')
      .exec();

    res.status(200).json({
      success: true,
      message: 'Category moved successfully',
      data: updatedCategory
    });

  } catch (error) {
    console.error('Move Category Error:', error);
    await session.abortTransaction();
    
    if (error.message.includes('Circular reference')) {
      return res.status(400).json({
        success: false,
        message: error.message
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to move category',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  } finally {
    session.endSession();
  }
};

// ========== GET FEATURED CATEGORIES ==========
export const getFeaturedCategories = async (req, res) => {
  try {
    const { limit = 10 } = req.query;

    const categories = await Category.find({
      isFeatured: true,
      isActive: true,
      level: 0 // Only show top-level featured categories
    })
    .select('name slug image icon description level productCount')
    .sort({ sortOrder: 1, name: 1 })
    .limit(parseInt(limit))
    .lean();

    // Add full path for each category
    const categoriesWithPath = categories.map(cat => ({
      ...cat,
      fullPath: cat.name
    }));

    res.status(200).json({
      success: true,
      message: 'Featured categories retrieved successfully',
      data: categoriesWithPath
    });

  } catch (error) {
    console.error('Get Featured Categories Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve featured categories',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// ========== SEARCH CATEGORIES ==========
export const searchCategories = async (req, res) => {
  try {
    const { q, limit = 20, includeInactive = false } = req.query;

    if (!q || q.trim() === '') {
      return res.status(400).json({
        success: false,
        message: 'Search query is required'
      });
    }

    const query = {
      $or: [
        { name: { $regex: q, $options: 'i' } },
        { slug: { $regex: q, $options: 'i' } },
        { description: { $regex: q, $options: 'i' } }
      ]
    };

    if (includeInactive !== 'true') {
      query.isActive = true;
    }

    const categories = await Category.find(query)
      .select('name slug level parentCategory isActive isFeatured')
      .populate('parentCategory', 'name slug')
      .limit(parseInt(limit))
      .lean();

    // Add full path
    const categoriesWithPath = categories.map(cat => ({
      ...cat,
      fullPath: cat.ancestors ? cat.ancestors.map(a => a.name).concat(cat.name).join(' > ') : cat.name
    }));

    res.status(200).json({
      success: true,
      message: 'Categories search results',
      data: categoriesWithPath
    });

  } catch (error) {
    console.error('Search Categories Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to search categories',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// ========== GET CATEGORY STATISTICS ==========
export const getCategoryStats = async (req, res) => {
  try {
    const stats = await Category.aggregate([
      {
        $group: {
          _id: null,
          totalCategories: { $sum: 1 },
          activeCategories: {
            $sum: { $cond: [{ $eq: ['$isActive', true] }, 1, 0] }
          },
          featuredCategories: {
            $sum: { $cond: [{ $eq: ['$isFeatured', true] }, 1, 0] }
          },
          maxLevel: { $max: '$level' },
          avgProductCount: { $avg: '$productCount' }
        }
      },
      {
        $project: {
          _id: 0,
          totalCategories: 1,
          activeCategories: 1,
          featuredCategories: 1,
          maxLevel: 1,
          avgProductCount: { $round: ['$avgProductCount', 2] }
        }
      }
    ]);

    // Get level distribution
    const levelDistribution = await Category.aggregate([
      {
        $group: {
          _id: '$level',
          count: { $sum: 1 },
          activeCount: {
            $sum: { $cond: [{ $eq: ['$isActive', true] }, 1, 0] }
          }
        }
      },
      { $sort: { _id: 1 } }
    ]);

    res.status(200).json({
      success: true,
      message: 'Category statistics retrieved successfully',
      data: {
        ...stats[0] || {},
        levelDistribution
      }
    });

  } catch (error) {
    console.error('Get Category Stats Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve category statistics',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};