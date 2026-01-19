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
    console.log('Request Body:', req.body); // Add this line
    console.log('Request Headers:', req.headers); // Add this line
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
      attributes
    } = req.body;

    // Validation
    if (!name || name.trim() === '') {
      return res.status(400).json({
        success: false,
        message: 'Category name is required'
      });
    }

    // Check if category already exists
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
    if (parentCategory) {
      if (!mongoose.Types.ObjectId.isValid(parentCategory)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid parent category ID'
        });
      }

      const parentExists = await Category.findById(parentCategory);
      if (!parentExists) {
        return res.status(404).json({
          success: false,
          message: 'Parent category not found'
        });
      }

      // Prevent circular reference (a category cannot be its own parent)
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

    // Create category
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
      attributes: attributes || []
    });

    await category.save();

    // Populate parent category details
    const populatedCategory = await Category.findById(category._id)
      .populate('parentCategory', 'name slug')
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
      sortBy = 'createdAt',
      sortOrder = 'desc',
      search = '',
      parent = null,
      isActive = null,
      isFeatured = null,
      includeSubcategories = false
    } = req.query;

    // Build query
    const query = {};
    
    // Search by name or slug
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { slug: { $regex: search, $options: 'i' } }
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
      .sort(sort)
      .skip(skip)
      .limit(limitNum)
      .lean();

    // Get total count for pagination
    const total = await Category.countDocuments(query);

    // If includeSubcategories is true, build tree structure
    let result = categories;
    if (includeSubcategories === 'true') {
      result = await buildCategoryTree(categories, parent);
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

// Helper function to build category tree
const buildCategoryTree = async (categories, parentId = null) => {
  const tree = [];
  
  for (const category of categories) {
    if (
      (parentId === null && !category.parentCategory) ||
      (category.parentCategory && category.parentCategory._id.toString() === parentId)
    ) {
      const children = await Category.find({ parentCategory: category._id })
        .populate('parentCategory', 'name slug')
        .lean();
      
      const categoryWithChildren = {
        ...category,
        subcategories: await buildCategoryTree(children, category._id.toString())
      };
      
      tree.push(categoryWithChildren);
    }
  }
  
  return tree;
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
      .lean();

    if (!category) {
      return res.status(404).json({
        success: false,
        message: 'Category not found'
      });
    }

    // Get subcategories
    const subcategories = await Category.find({ parentCategory: id })
      .select('name slug level isActive isFeatured')
      .lean();

    // Get parent chain
    const parentChain = await getParentChain(id);

    // Get sibling categories
    const siblings = await Category.find({
      parentCategory: category.parentCategory,
      _id: { $ne: id }
    })
    .select('name slug level isActive')
    .lean();

    res.status(200).json({
      success: true,
      message: 'Category retrieved successfully',
      data: {
        ...category,
        subcategories,
        parentChain,
        siblings
      }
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

// Helper function to get parent chain
const getParentChain = async (categoryId) => {
  const chain = [];
  let currentId = categoryId;

  while (currentId) {
    const category = await Category.findById(currentId)
      .select('name slug parentCategory level')
      .lean();
    
    if (!category) break;
    
    chain.unshift({
      _id: category._id,
      name: category.name,
      slug: category.slug,
      level: category.level
    });
    
    currentId = category.parentCategory;
  }

  return chain;
};

// ========== GET CATEGORY BY SLUG ==========
export const getCategoryBySlug = async (req, res) => {
  try {
    const { slug } = req.params;

    const category = await Category.findOne({ slug })
      .populate('parentCategory', 'name slug level')
      .lean();

    if (!category) {
      return res.status(404).json({
        success: false,
        message: 'Category not found'
      });
    }

    // Get subcategories
    const subcategories = await Category.find({ parentCategory: category._id })
      .select('name slug level isActive isFeatured image')
      .lean();

    res.status(200).json({
      success: true,
      message: 'Category retrieved successfully',
      data: {
        ...category,
        subcategories
      }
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
    const category = await Category.findById(id);
    if (!category) {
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
      });
      
      if (existingName) {
        return res.status(400).json({
          success: false,
          message: 'Category with this name already exists'
        });
      }
    }

    // Validate parent category
    if (updates.parentCategory) {
      if (!mongoose.Types.ObjectId.isValid(updates.parentCategory)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid parent category ID'
        });
      }

      // Check if parent exists
      const parentExists = await Category.findById(updates.parentCategory);
      if (!parentExists) {
        return res.status(404).json({
          success: false,
          message: 'Parent category not found'
        });
      }

      // Prevent circular reference
      if (updates.parentCategory === id) {
        return res.status(400).json({
          success: false,
          message: 'Category cannot be its own parent'
        });
      }

      // Prevent making a child its own grandparent
      const isDescendant = await isDescendantCategory(id, updates.parentCategory);
      if (isDescendant) {
        return res.status(400).json({
          success: false,
          message: 'Cannot make a category a child of its descendant'
        });
      }
    }

    // Validate attributes
    if (updates.attributes && !validateAttributes(updates.attributes)) {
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
      });
      
      if (existingSlug) {
        return res.status(400).json({
          success: false,
          message: 'Category with this slug already exists'
        });
      }
      
      updates.slug = newSlug;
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

    await category.save();

    // Update level for all descendants if parent changed
    if (updates.parentCategory && updates.parentCategory.toString() !== (category.parentCategory?.toString() || '')) {
      await updateDescendantsLevel(category._id);
    }

    // Get updated category with populated fields
    const updatedCategory = await Category.findById(id)
      .populate('parentCategory', 'name slug level')
      .exec();

    res.status(200).json({
      success: true,
      message: 'Category updated successfully',
      data: updatedCategory
    });

  } catch (error) {
    console.error('Update Category Error:', error);
    
    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: 'Category with this name or slug already exists'
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to update category',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// Helper function to check if a category is descendant of another
const isDescendantCategory = async (categoryId, potentialParentId) => {
  let currentId = potentialParentId;
  
  while (currentId) {
    if (currentId.toString() === categoryId.toString()) {
      return true;
    }
    
    const category = await Category.findById(currentId).select('parentCategory');
    if (!category || !category.parentCategory) {
      break;
    }
    
    currentId = category.parentCategory;
  }
  
  return false;
};

// Helper function to update levels of all descendants
const updateDescendantsLevel = async (categoryId) => {
  const category = await Category.findById(categoryId);
  if (!category) return;

  const descendants = await Category.find({ parentCategory: categoryId });
  
  for (const descendant of descendants) {
    descendant.level = category.level + 1;
    await descendant.save();
    
    // Recursively update children
    await updateDescendantsLevel(descendant._id);
  }
};

// ========== DELETE CATEGORY ==========
export const deleteCategory = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid category ID'
      });
    }

    // Check if category exists
    const category = await Category.findById(id);
    if (!category) {
      return res.status(404).json({
        success: false,
        message: 'Category not found'
      });
    }

    // Check if category has subcategories
    const hasSubcategories = await Category.exists({ parentCategory: id });
    if (hasSubcategories) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete category with subcategories. Please delete subcategories first or reassign them.'
      });
    }

    // Check if category has products (you would need to import Product model)
    // const hasProducts = await Product.exists({ category: id });
    // if (hasProducts) {
    //   return res.status(400).json({
    //     success: false,
    //     message: 'Cannot delete category with associated products. Please reassign products first.'
    //   });
    // }

    // Perform soft delete (update isActive to false)
    // Or hard delete based on requirement
    const deleteMethod = req.query.method || 'soft'; // 'soft' or 'hard'
    
    if (deleteMethod === 'hard') {
      // Hard delete
      await Category.findByIdAndDelete(id);
      
      res.status(200).json({
        success: true,
        message: 'Category permanently deleted successfully'
      });
    } else {
      // Soft delete
      category.isActive = false;
      await category.save();
      
      res.status(200).json({
        success: true,
        message: 'Category deactivated successfully',
        data: category
      });
    }

  } catch (error) {
    console.error('Delete Category Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete category',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// ========== BULK UPDATE CATEGORIES ==========
export const bulkUpdateCategories = async (req, res) => {
  try {
    const { ids, updates } = req.body;

    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Category IDs array is required'
      });
    }

    // Validate all IDs
    const invalidIds = ids.filter(id => !mongoose.Types.ObjectId.isValid(id));
    if (invalidIds.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Invalid category IDs: ${invalidIds.join(', ')}`
      });
    }

    // Build update object
    const updateData = {};
    const allowedFields = ['isActive', 'isFeatured', 'parentCategory'];
    
    Object.keys(updates).forEach(key => {
      if (allowedFields.includes(key)) {
        updateData[key] = updates[key];
      }
    });

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No valid fields to update'
      });
    }

    // Perform bulk update
    const result = await Category.updateMany(
      { _id: { $in: ids } },
      { $set: updateData }
    );

    // If parentCategory was updated, update levels
    if (updateData.parentCategory) {
      for (const id of ids) {
        await updateDescendantsLevel(id);
      }
    }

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
    res.status(500).json({
      success: false,
      message: 'Failed to update categories',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// ========== GET CATEGORY TREE ==========
export const getCategoryTree = async (req, res) => {
  try {
    const { includeInactive = false } = req.query;

    const query = {};
    if (includeInactive !== 'true') {
      query.isActive = true;
    }

    const rootCategories = await Category.find({
      ...query,
      parentCategory: null
    })
    .select('name slug level isActive isFeatured image icon description')
    .lean();

    const tree = await buildCompleteCategoryTree(rootCategories);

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

// Helper function to build complete category tree
const buildCompleteCategoryTree = async (categories) => {
  const tree = [];
  
  for (const category of categories) {
    const children = await Category.find({ parentCategory: category._id })
      .select('name slug level isActive isFeatured image icon description')
      .lean();
    
    const categoryWithChildren = {
      ...category,
      subcategories: await buildCompleteCategoryTree(children)
    };
    
    tree.push(categoryWithChildren);
  }
  
  return tree;
};

// ========== GET FEATURED CATEGORIES ==========
export const getFeaturedCategories = async (req, res) => {
  try {
    const { limit = 10 } = req.query;

    const categories = await Category.find({
      isFeatured: true,
      isActive: true
    })
    .select('name slug image icon description')
    .limit(parseInt(limit))
    .lean();

    res.status(200).json({
      success: true,
      message: 'Featured categories retrieved successfully',
      data: categories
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
    const { q, limit = 10 } = req.query;

    if (!q || q.trim() === '') {
      return res.status(400).json({
        success: false,
        message: 'Search query is required'
      });
    }

    const categories = await Category.find({
      $or: [
        { name: { $regex: q, $options: 'i' } },
        { slug: { $regex: q, $options: 'i' } },
        { description: { $regex: q, $options: 'i' } }
      ],
      isActive: true
    })
    .select('name slug level parentCategory')
    .populate('parentCategory', 'name slug')
    .limit(parseInt(limit))
    .lean();

    res.status(200).json({
      success: true,
      message: 'Categories search results',
      data: categories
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