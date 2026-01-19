import mongoose from 'mongoose';
import { Product } from '../models/productModel.js';
import { Category } from '../models/categoryModel.js';
import { Brand } from '../models/brandModel.js';
import { Tax } from '../models/taxModel.js';
import { Discount } from '../models/discountModel.js';

/* =========================
   HELPERS
========================= */
const generateSlug = async (title, excludeId = null) => {
  const baseSlug = title
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
  
  let slug = baseSlug;
  let counter = 1;
  
  while (true) {
    const query = { slug };
    if (excludeId) {
      query._id = { $ne: excludeId };
    }
    
    const existing = await Product.findOne(query);
    if (!existing) break;
    slug = `${baseSlug}-${counter}`;
    counter++;
  }
  
  return slug;
};

/* =========================
   COMMON POPULATE
========================= */
const productPopulate = [
  { 
    path: 'brand', 
    select: 'name logo' 
  },
  { 
    path: 'category', 
    select: 'name slug parent' 
  },
  { 
    path: 'tax', 
    select: 'name rate cgst sgst igst isActive' 
  },
  { 
    path: 'discount', 
    select: 'name type value isActive startDate endDate' 
  }
];

/* =========================
   CREATE PRODUCT (LEAF CATEGORY)
========================= */
export const createProduct = async (req, res) => {
  try {
    const data = req.body;

    /* =========================
       PARSE JSON FIELDS
    ========================= */
    if (typeof data.specifications === 'string') {
      data.specifications = JSON.parse(data.specifications || '{}');
    }

    if (typeof data.variants === 'string') {
      data.variants = JSON.parse(data.variants || '[]');
    }

    if (typeof data.highlights === 'string') {
      data.highlights = JSON.parse(data.highlights || '[]');
    }

    /* =========================
       REQUIRED FIELDS
    ========================= */
    if (
      !data.title ||
      !data.mainSku ||
      !data.category ||
      !data.hsnCode ||
      !data.tax ||
      !data.basePrice ||
      !data.sellingPrice
    ) {
      return res.status(400).json({
        success: false,
        message:
          'Title, SKU, category (leaf), HSN code, tax, base price and selling price are required'
      });
    }

    if (!req.files?.mainImage) {
      return res.status(400).json({
        success: false,
        message: 'Main image is required'
      });
    }

    /* =========================
       CATEGORY (LEAF VALIDATION)
    ========================= */
    if (!mongoose.Types.ObjectId.isValid(data.category)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid category ID'
      });
    }

    const category = await Category.findById(data.category);
    if (!category) {
      return res.status(404).json({
        success: false,
        message: 'Category not found'
      });
    }

    // 🚨 IMPORTANT: leaf check
    const hasChildren = await Category.exists({ parentCategory: data.category });
    if (hasChildren) {
      return res.status(400).json({
        success: false,
        message: 'Please select a leaf category (category with no subcategories)'
      });
    }

    /* =========================
       BRAND (OPTIONAL)
    ========================= */
    if (data.brand) {
      if (!mongoose.Types.ObjectId.isValid(data.brand)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid brand ID'
        });
      }

      const brandExists = await Brand.findById(data.brand);
      if (!brandExists) {
        return res.status(404).json({
          success: false,
          message: 'Brand not found'
        });
      }
    }

    /* =========================
       TAX
    ========================= */
    if (!mongoose.Types.ObjectId.isValid(data.tax)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid tax ID'
      });
    }

    const taxExists = await Tax.findById(data.tax);
    if (!taxExists) {
      return res.status(404).json({
        success: false,
        message: 'Tax slab not found'
      });
    }

    /* =========================
       DISCOUNT (OPTIONAL)
    ========================= */
    if (data.discount) {
      if (!mongoose.Types.ObjectId.isValid(data.discount)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid discount ID'
        });
      }

      const discountExists = await Discount.findById(data.discount);
      if (!discountExists) {
        return res.status(404).json({
          success: false,
          message: 'Discount not found'
        });
      }
    }

    /* =========================
       SKU UNIQUENESS
    ========================= */
    const skuExists = await Product.findOne({ mainSku: data.mainSku });
    if (skuExists) {
      return res.status(400).json({
        success: false,
        message: 'Main SKU already exists'
      });
    }

    /* =========================
       VARIABLE PRODUCT VALIDATION
    ========================= */
    if (data.productType === 'variable') {
      if (!Array.isArray(data.variants) || data.variants.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Variable products must have at least one variant'
        });
      }

      const variantSkus = data.variants.map(v => v.variantSku);
      if (new Set(variantSkus).size !== variantSkus.length) {
        return res.status(400).json({
          success: false,
          message: 'Variant SKUs must be unique'
        });
      }

      for (const variant of data.variants) {
        const exists = await Product.findOne({
          'variants.variantSku': variant.variantSku
        });

        if (exists) {
          return res.status(400).json({
            success: false,
            message: `Variant SKU ${variant.variantSku} already exists`
          });
        }
      }
    }

    /* =========================
       GALLERY
    ========================= */
    const gallery = req.files.gallery
      ? req.files.gallery.map((file, index) => ({
          url: `/uploads/products/gallery/${file.filename}`,
          isFeatured: index === 0,
          sortOrder: index
        }))
      : [];

    /* =========================
       CREATE PRODUCT
    ========================= */
    const product = await Product.create({
      title: data.title,
      mainSku: data.mainSku,
      productType: data.productType || 'simple',

      category: data.category, // 🔥 LEAF CATEGORY ONLY
      brand: data.brand || null,

      hsnCode: data.hsnCode,
      tax: data.tax,
      discount: data.discount || null,

      basePrice: Number(data.basePrice),
      sellingPrice: Number(data.sellingPrice),
      compareAtPrice: data.compareAtPrice
        ? Number(data.compareAtPrice)
        : null,

      currency: data.currency || 'INR',

      description: data.description,
      shortDescription: data.shortDescription,
      highlights: data.highlights || [],
      specifications: data.specifications || {},

      mainImage: `/uploads/products/main/${req.files.mainImage[0].filename}`,
      gallery,

      manageStock: data.manageStock === 'true' || data.manageStock === true,
      stockQuantity: Number(data.stockQuantity || 0),

      isFeatured: data.isFeatured === 'true' || data.isFeatured === true,
      status: data.status || 'active',

      variants:
        data.productType === 'variable'
          ? data.variants.map(v => ({
              ...v,
              price: Number(v.price),
              discountedPrice: Number(v.discountedPrice || v.price),
              stockQuantity: Number(v.stockQuantity || 0),
              isDefault: v.isDefault === 'true' || v.isDefault === true,
              isActive: v.isActive !== false
            }))
          : [],

      createdBy: req.user?._id
    });

    /* =========================
       RESPONSE
    ========================= */
    const populatedProduct = await Product.findById(product._id)
      .populate('brand category tax discount');

    res.status(201).json({
      success: true,
      message: 'Product created successfully',
      data: populatedProduct.toObject()
    });
  } catch (error) {
    console.error('Create Product Error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to create product'
    });
  }
};

/* =========================
   UPDATE PRODUCT (FIXED)
========================= */
export const updateProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const data = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID'
      });
    }

    const product = await Product.findById(id);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    // Parse JSON fields if they're strings
    if (typeof data.specifications === 'string') {
      try {
        data.specifications = JSON.parse(data.specifications);
      } catch (err) {
        // Keep existing specifications if parsing fails
        delete data.specifications;
      }
    }

    if (typeof data.variants === 'string') {
      try {
        data.variants = JSON.parse(data.variants);
      } catch (err) {
        // Keep existing variants if parsing fails
        delete data.variants;
      }
    }

    if (typeof data.highlights === 'string') {
      try {
        data.highlights = JSON.parse(data.highlights);
      } catch (err) {
        // Keep existing highlights if parsing fails
        delete data.highlights;
      }
    }

    // Generate new slug if title changed
    if (data.title && data.title !== product.title) {
      data.slug = await generateSlug(data.title, id);
    }

    // Check SKU uniqueness
    if (data.mainSku && data.mainSku !== product.mainSku) {
      const existingSku = await Product.findOne({
        mainSku: data.mainSku,
        _id: { $ne: id }
      });
      
      if (existingSku) {
        return res.status(400).json({
          success: false,
          message: 'SKU already exists'
        });
      }
    }

    // Validate category if provided
    if (data.category) {
      if (!mongoose.Types.ObjectId.isValid(data.category)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid category ID'
        });
      }

      const categoryExists = await Category.findById(data.category);
      if (!categoryExists) {
        return res.status(404).json({
          success: false,
          message: 'Category not found'
        });
      }
    }

    // Validate subcategory if provided
    if (data.subCategory) {
      if (!mongoose.Types.ObjectId.isValid(data.subCategory)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid subcategory ID'
        });
      }

      const subCategoryExists = await Category.findById(data.subCategory);
      if (!subCategoryExists) {
        return res.status(404).json({
          success: false,
          message: 'Subcategory not found'
        });
      }

      // Check if subcategory belongs to the selected category
      const categoryId = data.category || product.category;
      if (subCategoryExists.parent && subCategoryExists.parent.toString() !== categoryId.toString()) {
        return res.status(400).json({
          success: false,
          message: 'Subcategory must belong to the selected category'
        });
      }
    }

    // Validate tax if provided
    if (data.tax) {
      if (!mongoose.Types.ObjectId.isValid(data.tax)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid tax ID'
        });
      }

      const taxExists = await Tax.findById(data.tax);
      if (!taxExists) {
        return res.status(404).json({
          success: false,
          message: 'Tax slab not found'
        });
      }
    }

    // Validate discount if provided
    if (data.discount) {
      if (!mongoose.Types.ObjectId.isValid(data.discount)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid discount ID'
        });
      }

      const discountExists = await Discount.findById(data.discount);
      if (!discountExists) {
        return res.status(404).json({
          success: false,
          message: 'Discount not found'
        });
      }
    }

    // Handle image updates
    if (req.files) {
      if (req.files.mainImage) {
        data.mainImage = `/uploads/products/main/${req.files.mainImage[0].filename}`;
      }
      
      if (req.files.gallery) {
        const newGalleryImages = req.files.gallery.map(file => `/uploads/products/gallery/${file.filename}`);
        // Append to existing gallery
        data.gallery = [...(product.gallery || []), ...newGalleryImages];
      }
    }

    // Handle variants update for variable products
    if (data.productType === 'variable' || product.productType === 'variable') {
      if (data.variants && Array.isArray(data.variants)) {
        // Validate variant SKUs are unique
        const variantSkus = data.variants.map(v => v.variantSku);
        const uniqueSkus = new Set(variantSkus);
        if (variantSkus.length !== uniqueSkus.size) {
          return res.status(400).json({
            success: false,
            message: 'Variant SKUs must be unique'
          });
        }

        // Check for duplicate variant SKUs in other products
        for (const variant of data.variants) {
          const existingVariant = await Product.findOne({
            'variants.variantSku': variant.variantSku,
            _id: { $ne: id }
          });
          
          if (existingVariant) {
            return res.status(400).json({
              success: false,
              message: `Variant SKU ${variant.variantSku} already exists in another product`
            });
          }
        }

        // Process variant data
        data.variants = data.variants.map(variant => ({
          ...variant,
          price: Number(variant.price || 0),
          discountedPrice: Number(variant.discountedPrice || variant.price || 0),
          stockQuantity: Number(variant.stockQuantity || 0),
          isDefault: variant.isDefault === 'true' || variant.isDefault === true,
          isActive: variant.isActive === 'true' || variant.isActive !== false
        }));
      }
    }

    // Convert boolean fields
    if (data.manageStock !== undefined) {
      data.manageStock = data.manageStock === 'true' || data.manageStock === true;
    }

    if (data.isFeatured !== undefined) {
      data.isFeatured = data.isFeatured === 'true' || data.isFeatured === true;
    }

    if (data.isOnSale !== undefined) {
      data.isOnSale = data.isOnSale === 'true' || data.isOnSale === true;
    }

    // Convert number fields
    if (data.sellingPrice !== undefined) {
      data.sellingPrice = Number(data.sellingPrice);
    }

    if (data.basePrice !== undefined) {
      data.basePrice = Number(data.basePrice);
    }

    if (data.compareAtPrice !== undefined) {
      data.compareAtPrice = data.compareAtPrice ? Number(data.compareAtPrice) : null;
    }

    if (data.stockQuantity !== undefined) {
      data.stockQuantity = Number(data.stockQuantity);
    }

    // Update product
    Object.assign(product, data);
    await product.save();

    // Get updated product with population
    const updatedProduct = await Product.findById(id)
      .populate(productPopulate);

    res.json({
      success: true,
      message: 'Product updated successfully',
      data: updatedProduct.toObject()
    });
  } catch (error) {
    console.error('Update Product Error:', error);
    
    // Handle duplicate key errors
    if (error.code === 11000) {
      const field = Object.keys(error.keyPattern)[0];
      return res.status(400).json({
        success: false,
        message: `${field === 'slug' ? 'Slug' : 'SKU'} already exists`
      });
    }

    // Handle validation errors
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map(err => err.message);
      return res.status(400).json({
        success: false,
        message: messages.join(', ')
      });
    }

    res.status(500).json({
      success: false,
      message: error.message || 'Failed to update product'
    });
  }
};

/* =========================
   GET ALL PRODUCTS
========================= */
export const getAllProducts = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      search = '',
      category,
      subCategory,
      brand,
      status,
      isFeatured,
      minPrice,
      maxPrice,
      inStock,
      sortBy = 'createdAt',
      sortOrder = 'desc'
    } = req.query;

    const query = {};

    // Text search
    if (search.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      query.$or = [
        { title: regex },
        { mainSku: regex },
        { description: regex },
        { 'variants.variantName': regex }
      ];
    }

    // Filter by category
    if (category && mongoose.Types.ObjectId.isValid(category)) {
      query.category = category;
    }

    // Filter by subcategory
    if (subCategory && mongoose.Types.ObjectId.isValid(subCategory)) {
      query.subCategory = subCategory;
    }

    // Filter by brand
    if (brand && mongoose.Types.ObjectId.isValid(brand)) {
      query.brand = brand;
    }

    // Filter by status
    if (status) {
      query.status = status;
    }

    // Filter by featured
    if (isFeatured !== undefined) {
      query.isFeatured = isFeatured === 'true';
    }

    // Price range filter
    if (minPrice || maxPrice) {
      query.sellingPrice = {};
      if (minPrice) query.sellingPrice.$gte = Number(minPrice);
      if (maxPrice) query.sellingPrice.$lte = Number(maxPrice);
    }

    // Stock filter
    if (inStock !== undefined) {
      if (inStock === 'true') {
        query.$or = [
          { stockQuantity: { $gt: 0 } },
          { 'variants.stockQuantity': { $gt: 0 } }
        ];
      } else {
        query.$and = [
          { stockQuantity: { $lte: 0 } },
          { $or: [
            { productType: 'simple' },
            { 'variants.stockQuantity': { $lte: 0 } }
          ]}
        ];
      }
    }

    const skip = (Number(page) - 1) * Number(limit);
    const sortDirection = sortOrder === 'desc' ? -1 : 1;

    // Build sort object
    let sort = {};
    if (sortBy === 'price') {
      sort = { sellingPrice: sortDirection };
    } else if (sortBy === 'name') {
      sort = { title: sortDirection };
    } else if (sortBy === 'viewCount') {
      sort = { viewCount: sortDirection };
    } else if (sortBy === 'stock') {
      sort = { stockQuantity: sortDirection };
    } else {
      sort = { [sortBy]: sortDirection };
    }

    // Execute query
    const products = await Product.find(query)
      .populate(productPopulate)
      .sort(sort)
      .skip(skip)
      .limit(Number(limit));

    const total = await Product.countDocuments(query);

    // Convert to objects with virtuals
    const productsWithVirtuals = products.map(product => product.toObject());

    res.json({
      success: true,
      data: productsWithVirtuals,
      pagination: {
        total,
        page: Number(page),
        limit: Number(limit),
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get Products Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch products'
    });
  }
};

/* =========================
   GET PRODUCT BY ID
========================= */
export const getProductById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID'
      });
    }

    const product = await Product.findById(id).populate(productPopulate);

    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    // Increment view count
    product.viewCount += 1;
    await product.save();

    res.json({ 
      success: true, 
      data: product.toObject()
    });
  } catch (error) {
    console.error('Get Product By ID Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch product'
    });
  }
};

/* =========================
   GET PRODUCT BY SLUG
========================= */
export const getProductBySlug = async (req, res) => {
  try {
    const { slug } = req.params;

    const product = await Product.findOne({ slug })
      .populate(productPopulate);

    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    // Increment view count
    product.viewCount += 1;
    await product.save();

    res.json({ 
      success: true, 
      data: product.toObject()
    });
  } catch (error) {
    console.error('Get Product By Slug Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch product'
    });
  }
};

/* =========================
   DELETE PRODUCT
========================= */
export const deleteProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const { method = 'soft' } = req.query;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID'
      });
    }

    const product = await Product.findById(id);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    if (method === 'hard') {
      await Product.findByIdAndDelete(id);
      return res.json({
        success: true,
        message: 'Product permanently deleted'
      });
    }

    // Soft delete (deactivate)
    product.status = 'inactive';
    await product.save();

    res.json({
      success: true,
      message: 'Product deactivated successfully'
    });
  } catch (error) {
    console.error('Delete Product Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete product'
    });
  }
};

/* =========================
   RESTORE PRODUCT
========================= */
export const restoreProduct = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID'
      });
    }

    const product = await Product.findById(id);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    product.status = 'active';
    await product.save();

    res.json({
      success: true,
      message: 'Product restored successfully'
    });
  } catch (error) {
    console.error('Restore Product Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to restore product'
    });
  }
};

/* =========================
   FEATURED PRODUCTS
========================= */
export const getFeaturedProducts = async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 10;
    const page = parseInt(req.query.page) || 1;
    const skip = (page - 1) * limit;

    const query = {
      isFeatured: true,
      status: 'active'
    };

    const products = await Product.find(query)
      .populate(productPopulate)
      .skip(skip)
      .limit(limit)
      .sort({ createdAt: -1 });

    const total = await Product.countDocuments(query);

    const productsWithVirtuals = products.map(product => product.toObject());

    res.json({
      success: true,
      data: productsWithVirtuals,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get Featured Products Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch featured products'
    });
  }
};

/* =========================
   NEW ARRIVALS
========================= */
export const getNewArrivals = async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 10;
    const days = parseInt(req.query.days) || 7;

    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - days);

    const products = await Product.find({
      status: 'active',
      createdAt: { $gte: cutoffDate }
    })
      .populate(productPopulate)
      .limit(limit)
      .sort({ createdAt: -1 });

    const productsWithVirtuals = products.map(product => product.toObject());

    res.json({
      success: true,
      data: productsWithVirtuals
    });
  } catch (error) {
    console.error('Get New Arrivals Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch new arrivals'
    });
  }
};

/* =========================
   SEARCH PRODUCTS
========================= */
export const searchProducts = async (req, res) => {
  try {
    const { q, limit = 20, category, minPrice, maxPrice, sortBy = 'relevance' } = req.query;

    if (!q || q.trim() === '') {
      return res.status(400).json({
        success: false,
        message: 'Search query is required'
      });
    }

    const searchRegex = new RegExp(q.trim(), 'i');

    const query = {
      $or: [
        { title: { $regex: searchRegex } },
        { description: { $regex: searchRegex } },
        { 'variants.variantName': { $regex: searchRegex } },
        { highlights: { $regex: searchRegex } }
      ],
      status: 'active'
    };

    // Filter by category
    if (category && mongoose.Types.ObjectId.isValid(category)) {
      query.category = category;
    }

    // Price range filter
    if (minPrice || maxPrice) {
      query.sellingPrice = {};
      if (minPrice) query.sellingPrice.$gte = Number(minPrice);
      if (maxPrice) query.sellingPrice.$lte = Number(maxPrice);
    }

    // Build sort
    let sort = {};
    switch (sortBy) {
      case 'price_low':
        sort = { sellingPrice: 1 };
        break;
      case 'price_high':
        sort = { sellingPrice: -1 };
        break;
      case 'newest':
        sort = { createdAt: -1 };
        break;
      case 'popular':
        sort = { viewCount: -1 };
        break;
      default: // relevance
        sort = { score: { $meta: 'textScore' } };
    }

    const products = await Product.find(query)
      .populate(productPopulate)
      .limit(parseInt(limit))
      .sort(sort);

    const productsWithVirtuals = products.map(product => product.toObject());

    res.json({
      success: true,
      data: productsWithVirtuals,
      count: products.length
    });
  } catch (error) {
    console.error('Search Products Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to search products'
    });
  }
};

/* =========================
   GET PRODUCT STATISTICS
========================= */
export const getProductStats = async (req, res) => {
  try {
    const [
      totalProducts,
      activeProducts,
      featuredProducts,
      lowStockProducts,
      draftProducts,
      variableProducts
    ] = await Promise.all([
      Product.countDocuments(),
      Product.countDocuments({ status: 'active' }),
      Product.countDocuments({ isFeatured: true }),
      Product.countDocuments({
        $or: [
          { stockQuantity: { $lt: 10 } },
          { 'variants.stockQuantity': { $lt: 10 } }
        ],
        status: 'active'
      }),
      Product.countDocuments({ status: 'draft' }),
      Product.countDocuments({ productType: 'variable' })
    ]);

    // Calculate total inventory value
    const totalValueResult = await Product.aggregate([
      { $match: { status: 'active' } },
      {
        $group: {
          _id: null,
          totalValue: {
            $sum: {
              $multiply: ['$sellingPrice', '$stockQuantity']
            }
          }
        }
      }
    ]);

    // Get products by status distribution
    const statusDistribution = await Product.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 }
        }
      }
    ]);

    // Get top viewed products
    const topViewed = await Product.find({ status: 'active' })
      .populate('category', 'name')
      .populate('subCategory', 'name')
      .sort({ viewCount: -1 })
      .limit(5)
      .select('title viewCount sellingPrice mainImage');

    res.json({
      success: true,
      data: {
        totalProducts,
        activeProducts,
        featuredProducts,
        lowStockProducts,
        draftProducts,
        variableProducts,
        totalInventoryValue: totalValueResult[0]?.totalValue || 0,
        statusDistribution,
        topViewed
      }
    });
  } catch (error) {
    console.error('Get Product Stats Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch product statistics'
    });
  }
};

/* =========================
   BULK DELETE PRODUCTS
========================= */
export const bulkDeleteProducts = async (req, res) => {
  try {
    const { productIds, method = 'soft' } = req.body;

    if (!productIds || !Array.isArray(productIds) || productIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Please provide an array of product IDs to delete'
      });
    }

    // Validate all IDs
    const invalidIds = productIds.filter(id => !mongoose.Types.ObjectId.isValid(id));
    if (invalidIds.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Invalid product IDs: ${invalidIds.join(', ')}`
      });
    }

    let result;
    if (method === 'hard') {
      // Hard delete
      result = await Product.deleteMany({
        _id: { $in: productIds }
      });
    } else {
      // Soft delete (deactivate)
      result = await Product.updateMany(
        { _id: { $in: productIds } },
        { $set: { status: 'inactive' } }
      );
    }

    res.json({
      success: true,
      message: method === 'hard' 
        ? `Successfully deleted ${result.deletedCount || result.modifiedCount} product(s)`
        : `Successfully deactivated ${result.modifiedCount} product(s)`,
      data: {
        affectedCount: result.deletedCount || result.modifiedCount
      }
    });
  } catch (error) {
    console.error('Bulk Delete Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete products'
    });
  }
};

/* =========================
   BULK UPDATE PRODUCTS
========================= */
export const bulkUpdateProducts = async (req, res) => {
  try {
    const { productIds, updateData } = req.body;

    if (!productIds || !Array.isArray(productIds) || productIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Please provide an array of product IDs'
      });
    }

    if (!updateData || typeof updateData !== 'object') {
      return res.status(400).json({
        success: false,
        message: 'Please provide update data'
      });
    }

    // Validate all IDs
    const invalidIds = productIds.filter(id => !mongoose.Types.ObjectId.isValid(id));
    if (invalidIds.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Invalid product IDs: ${invalidIds.join(', ')}`
      });
    }

    // Remove fields that shouldn't be bulk updated
    const allowedFields = ['status', 'isFeatured', 'isOnSale', 'stockQuantity', 'sellingPrice', 'category', 'brand', 'subCategory'];
    const filteredUpdate = {};
    
    for (const key in updateData) {
      if (allowedFields.includes(key)) {
        filteredUpdate[key] = updateData[key];
      }
    }

    if (Object.keys(filteredUpdate).length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No valid fields to update'
      });
    }

    // Convert boolean fields
    if (filteredUpdate.isFeatured !== undefined) {
      filteredUpdate.isFeatured = filteredUpdate.isFeatured === 'true' || filteredUpdate.isFeatured === true;
    }

    if (filteredUpdate.isOnSale !== undefined) {
      filteredUpdate.isOnSale = filteredUpdate.isOnSale === 'true' || filteredUpdate.isOnSale === true;
    }

    // Convert number fields
    if (filteredUpdate.stockQuantity !== undefined) {
      filteredUpdate.stockQuantity = Number(filteredUpdate.stockQuantity);
    }

    if (filteredUpdate.sellingPrice !== undefined) {
      filteredUpdate.sellingPrice = Number(filteredUpdate.sellingPrice);
    }

    // Perform bulk update
    const result = await Product.updateMany(
      { _id: { $in: productIds } },
      { $set: filteredUpdate }
    );

    res.json({
      success: true,
      message: `Successfully updated ${result.modifiedCount} product(s)`,
      data: {
        modifiedCount: result.modifiedCount
      }
    });
  } catch (error) {
    console.error('Bulk Update Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update products'
    });
  }
};

/* =========================
   GET RELATED PRODUCTS
========================= */
export const getRelatedProducts = async (req, res) => {
  try {
    const { id } = req.params;
    const limit = parseInt(req.query.limit) || 4;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID'
      });
    }

    const product = await Product.findById(id).select('category brand subCategory');
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    const relatedProducts = await Product.find({
      _id: { $ne: id },
      status: 'active',
      $or: [
        { category: product.category },
        { brand: product.brand },
        { subCategory: product.subCategory }
      ]
    })
      .populate(productPopulate)
      .limit(limit)
      .sort({ createdAt: -1 });

    const productsWithVirtuals = relatedProducts.map(p => p.toObject());

    res.json({
      success: true,
      data: productsWithVirtuals
    });
  } catch (error) {
    console.error('Get Related Products Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch related products'
    });
  }
};

/* =========================
   UPDATE PRODUCT STOCK
========================= */
export const updateProductStock = async (req, res) => {
  try {
    const { id } = req.params;
    const { stockQuantity, operation = 'set', variantId } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID'
      });
    }

    if (stockQuantity === undefined || isNaN(stockQuantity) || stockQuantity < 0) {
      return res.status(400).json({
        success: false,
        message: 'Valid stock quantity is required'
      });
    }

    const product = await Product.findById(id);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    const parsedStockQuantity = Number(stockQuantity);

    if (product.productType === 'variable' && variantId) {
      // Update variant stock
      const variant = product.variants.id(variantId);
      if (!variant) {
        return res.status(404).json({
          success: false,
          message: 'Variant not found'
        });
      }

      if (operation === 'set') {
        variant.stockQuantity = parsedStockQuantity;
      } else if (operation === 'increment') {
        variant.stockQuantity += parsedStockQuantity;
      } else if (operation === 'decrement') {
        variant.stockQuantity = Math.max(0, variant.stockQuantity - parsedStockQuantity);
      }
    } else if (product.productType === 'simple') {
      // Update simple product stock
      if (operation === 'set') {
        product.stockQuantity = parsedStockQuantity;
      } else if (operation === 'increment') {
        product.stockQuantity += parsedStockQuantity;
      } else if (operation === 'decrement') {
        product.stockQuantity = Math.max(0, product.stockQuantity - parsedStockQuantity);
      }
    } else {
      return res.status(400).json({
        success: false,
        message: variantId ? 'Variant not found' : 'This is a variable product, please specify variantId'
      });
    }

    // Recalculate overall stock status
    if (product.manageStock) {
      if (product.productType === 'variable') {
        const totalStock = product.variants.reduce((sum, v) => sum + v.stockQuantity, 0);
        product.stockStatus = totalStock > 0 ? 'in_stock' : 'out_of_stock';
      } else {
        product.stockStatus = product.stockQuantity > 0 ? 'in_stock' : 'out_of_stock';
      }
    }

    await product.save();

    // Get updated product with population
    const updatedProduct = await Product.findById(id)
      .populate(productPopulate);

    res.json({
      success: true,
      message: 'Stock updated successfully',
      data: updatedProduct.toObject()
    });
  } catch (error) {
    console.error('Update Stock Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update stock'
    });
  }
};

/* =========================
   GET PRODUCTS BY CATEGORY
========================= */
export const getProductsByCategory = async (req, res) => {
  try {
    const { categoryId } = req.params;
    const { page = 1, limit = 20, sortBy = 'createdAt', sortOrder = 'desc' } = req.query;

    if (!mongoose.Types.ObjectId.isValid(categoryId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid category ID'
      });
    }

    const category = await Category.findById(categoryId);
    if (!category) {
      return res.status(404).json({
        success: false,
        message: 'Category not found'
      });
    }

    const skip = (page - 1) * limit;
    const sortDirection = sortOrder === 'desc' ? -1 : 1;

    const query = {
      category: categoryId,
      status: 'active'
    };

    const products = await Product.find(query)
      .populate(productPopulate)
      .sort({ [sortBy]: sortDirection })
      .skip(skip)
      .limit(Number(limit));

    const total = await Product.countDocuments(query);

    const productsWithVirtuals = products.map(product => product.toObject());

    res.json({
      success: true,
      data: productsWithVirtuals,
      category: {
        name: category.name,
        slug: category.slug
      },
      pagination: {
        total,
        page: Number(page),
        limit: Number(limit),
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get Products By Category Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch products by category'
    });
  }
};

/* =========================
   REMOVE GALLERY IMAGE
========================= */
export const removeGalleryImage = async (req, res) => {
  try {
    const { id } = req.params;
    const { imageUrl } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID'
      });
    }

    if (!imageUrl) {
      return res.status(400).json({
        success: false,
        message: 'Image URL is required'
      });
    }

    const product = await Product.findById(id);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    // Remove the image from gallery array
    product.gallery = product.gallery.filter(img => img !== imageUrl);
    await product.save();

    // Get updated product
    const updatedProduct = await Product.findById(id)
      .populate(productPopulate);

    res.json({
      success: true,
      message: 'Image removed successfully',
      data: updatedProduct.toObject()
    });
  } catch (error) {
    console.error('Remove Gallery Image Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to remove gallery image'
    });
  }
};

/* =========================
   TOGGLE PRODUCT FEATURE
========================= */
export const toggleProductFeature = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID'
      });
    }

    const product = await Product.findById(id);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    product.isFeatured = !product.isFeatured;
    await product.save();

    res.json({
      success: true,
      message: `Product ${product.isFeatured ? 'featured' : 'unfeatured'} successfully`,
      data: {
        isFeatured: product.isFeatured
      }
    });
  } catch (error) {
    console.error('Toggle Product Feature Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to toggle product feature'
    });
  }
};

/* =========================
   GET PRODUCT VARIANT BY SKU
========================= */
export const getProductVariantBySku = async (req, res) => {
  try {
    const { variantSku } = req.params;

    if (!variantSku) {
      return res.status(400).json({
        success: false,
        message: 'Variant SKU is required'
      });
    }

    const product = await Product.findOne({
      'variants.variantSku': variantSku
    }).populate(productPopulate);

    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Variant not found'
      });
    }

    // Find the specific variant
    const variant = product.variants.find(v => v.variantSku === variantSku);
    if (!variant) {
      return res.status(404).json({
        success: false,
        message: 'Variant not found'
      });
    }

    // Create response with product and variant details
    const response = {
      product: {
        _id: product._id,
        title: product.title,
        slug: product.slug,
        mainSku: product.mainSku,
        brand: product.brand,
        category: product.category,
        tax: product.tax,
        discount: product.discount,
        description: product.description,
        mainImage: product.mainImage
      },
      variant: variant.toObject()
    };

    res.json({
      success: true,
      data: response
    });
  } catch (error) {
    console.error('Get Product Variant By SKU Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch variant'
    });
  }
};

/* =========================
   UPDATE VARIANT
========================= */
export const updateVariant = async (req, res) => {
  try {
    const { id, variantId } = req.params;
    const data = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID'
      });
    }

    if (!variantId) {
      return res.status(400).json({
        success: false,
        message: 'Variant ID is required'
      });
    }

    const product = await Product.findById(id);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    const variant = product.variants.id(variantId);
    if (!variant) {
      return res.status(404).json({
        success: false,
        message: 'Variant not found'
      });
    }

    // Check SKU uniqueness if changing
    if (data.variantSku && data.variantSku !== variant.variantSku) {
      const existingVariant = await Product.findOne({
        'variants.variantSku': data.variantSku,
        _id: { $ne: id }
      });
      
      if (existingVariant) {
        return res.status(400).json({
          success: false,
          message: `Variant SKU ${data.variantSku} already exists in another product`
        });
      }
    }

    // Update variant fields
    Object.assign(variant, data);

    // Convert number fields
    if (data.price !== undefined) variant.price = Number(data.price);
    if (data.discountedPrice !== undefined) variant.discountedPrice = Number(data.discountedPrice);
    if (data.stockQuantity !== undefined) variant.stockQuantity = Number(data.stockQuantity);
    
    // Convert boolean fields
    if (data.isDefault !== undefined) variant.isDefault = data.isDefault === 'true' || data.isDefault === true;
    if (data.isActive !== undefined) variant.isActive = data.isActive === 'true' || data.isActive === true;

    await product.save();

    // Get updated product
    const updatedProduct = await Product.findById(id)
      .populate(productPopulate);

    res.json({
      success: true,
      message: 'Variant updated successfully',
      data: updatedProduct.toObject()
    });
  } catch (error) {
    console.error('Update Variant Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update variant'
    });
  }
};

/* =========================
   ADD NEW VARIANT
========================= */
export const addVariant = async (req, res) => {
  try {
    const { id } = req.params;
    const data = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID'
      });
    }

    const product = await Product.findById(id);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    if (product.productType !== 'variable') {
      return res.status(400).json({
        success: false,
        message: 'Only variable products can have variants'
      });
    }

    // Check SKU uniqueness
    if (data.variantSku) {
      const existingVariant = await Product.findOne({
        'variants.variantSku': data.variantSku,
        _id: { $ne: id }
      });
      
      if (existingVariant) {
        return res.status(400).json({
          success: false,
          message: `Variant SKU ${data.variantSku} already exists in another product`
        });
      }
    }

    // Create new variant
    const newVariant = {
      ...data,
      price: Number(data.price || 0),
      discountedPrice: Number(data.discountedPrice || data.price || 0),
      stockQuantity: Number(data.stockQuantity || 0),
      isDefault: data.isDefault === 'true' || data.isDefault === true,
      isActive: data.isActive === 'true' || data.isActive !== false
    };

    product.variants.push(newVariant);
    await product.save();

    // Get updated product
    const updatedProduct = await Product.findById(id)
      .populate(productPopulate);

    res.status(201).json({
      success: true,
      message: 'Variant added successfully',
      data: updatedProduct.toObject()
    });
  } catch (error) {
    console.error('Add Variant Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to add variant'
    });
  }
};

/* =========================
   DELETE VARIANT
========================= */
export const deleteVariant = async (req, res) => {
  try {
    const { id, variantId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID'
      });
    }

    if (!variantId) {
      return res.status(400).json({
        success: false,
        message: 'Variant ID is required'
      });
    }

    const product = await Product.findById(id);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    // Check if variant exists
    const variant = product.variants.id(variantId);
    if (!variant) {
      return res.status(404).json({
        success: false,
        message: 'Variant not found'
      });
    }

    // Remove variant
    product.variants.pull(variantId);
    await product.save();

    // Get updated product
    const updatedProduct = await Product.findById(id)
      .populate(productPopulate);

    res.json({
      success: true,
      message: 'Variant deleted successfully',
      data: updatedProduct.toObject()
    });
  } catch (error) {
    console.error('Delete Variant Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete variant'
    });
  }
};

/* =========================
   TEST PRODUCT VIRTUALS
========================= */
export const testProductVirtuals = async (req, res) => {
  try {
    const product = await Product.findOne({ status: 'active' })
      .populate(productPopulate);
    
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'No active product found for testing'
      });
    }

    const productObj = product.toObject();
    
    res.json({
      success: true,
      data: {
        product: {
          title: productObj.title,
          sellingPrice: productObj.sellingPrice,
          finalPrice: productObj.finalPrice,
          gstAmount: productObj.gstAmount,
          priceWithTax: productObj.priceWithTax,
          priceRange: productObj.priceRange,
          inStock: productObj.inStock
        },
        tax: productObj.tax,
        discount: productObj.discount
      }
    });
  } catch (error) {
    console.error('Test Virtuals Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to test virtuals'
    });
  }
};