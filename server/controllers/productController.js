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
    select: 'name slug parentCategory level' 
  },
  { 
    path: 'parentCategory', 
    select: 'name slug' 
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
   CREATE PRODUCT (WITH CATEGORY HIERARCHY)
========================= */
export const createProduct = async (req, res) => {
  try {
    const data = req.body;

    /* =========================
       PARSE JSON FIELDS WITH ERROR HANDLING
    ========================= */
    try {
      if (typeof data.specifications === 'string') {
        data.specifications = JSON.parse(data.specifications || '{}');
      } else if (!data.specifications) {
        data.specifications = {};
      }
    } catch (err) {
      data.specifications = {};
    }

    try {
      if (typeof data.variants === 'string') {
        data.variants = JSON.parse(data.variants || '[]');
      } else if (!data.variants) {
        data.variants = [];
      }
    } catch (err) {
      data.variants = [];
    }

    try {
      if (typeof data.highlights === 'string') {
        data.highlights = JSON.parse(data.highlights || '[]');
      } else if (!data.highlights) {
        data.highlights = [];
      }
    } catch (err) {
      data.highlights = [];
    }

    try {
      if (typeof data.categoryHierarchy === 'string') {
        data.categoryHierarchy = JSON.parse(data.categoryHierarchy || '[]');
      } else if (!data.categoryHierarchy) {
        data.categoryHierarchy = [];
      }
    } catch (err) {
      data.categoryHierarchy = [];
    }

    try {
      if (typeof data.categoryAttributes === 'string') {
        data.categoryAttributes = JSON.parse(data.categoryAttributes || '{}');
      } else if (!data.categoryAttributes) {
        data.categoryAttributes = {};
      }
    } catch (err) {
      data.categoryAttributes = {};
    }

    /* =========================
       VALIDATE REQUIRED FIELDS
    ========================= */
    const requiredFields = [
      { field: 'title', name: 'Title' },
      { field: 'mainSku', name: 'SKU' },
      { field: 'category', name: 'Category' },
      { field: 'hsnCode', name: 'HSN Code' },
      { field: 'tax', name: 'Tax' },
      { field: 'basePrice', name: 'Base Price' },
      { field: 'sellingPrice', name: 'Selling Price' }
    ];

    const missingFields = [];
    requiredFields.forEach(({ field, name }) => {
      const value = data[field];
      if (value === undefined || value === null || value.toString().trim() === '') {
        missingFields.push(name);
      }
    });

    if (missingFields.length > 0) {
      return res.status(400).json({
        success: false,
        message: `The following fields are required: ${missingFields.join(', ')}`
      });
    }

    /* =========================
       SAFELY CONVERT NUMBER FIELDS
    ========================= */
    const numberFields = ['basePrice', 'sellingPrice', 'stockQuantity'];
    const numberErrors = [];
    
    numberFields.forEach(field => {
      const value = data[field];
      if (value !== undefined && value !== null && value.toString().trim() !== '') {
        const numValue = parseFloat(value);
        if (isNaN(numValue)) {
          numberErrors.push(`${field} must be a valid number`);
        } else if (numValue < 0) {
          numberErrors.push(`${field} must be a positive number`);
        } else {
          data[field] = numValue;
        }
      } else {
        // Set default values
        if (field === 'stockQuantity') {
          data[field] = 0;
        } else {
          numberErrors.push(`${field} is required`);
        }
      }
    });

    // Handle compareAtPrice separately (can be empty or null)
    if (data.compareAtPrice !== undefined && data.compareAtPrice !== null && data.compareAtPrice.toString().trim() !== '') {
      const numValue = parseFloat(data.compareAtPrice);
      if (!isNaN(numValue) && numValue >= 0) {
        data.compareAtPrice = numValue;
      } else {
        data.compareAtPrice = null;
      }
    } else {
      data.compareAtPrice = null;
    }

    if (numberErrors.length > 0) {
      return res.status(400).json({
        success: false,
        message: numberErrors.join(', ')
      });
    }

    /* =========================
       MAIN IMAGE VALIDATION
    ========================= */
    let mainImageUrl = '';
    
    // Check for uploaded file
    if (req.files && req.files.mainImage && req.files.mainImage[0]) {
      mainImageUrl = `/uploads/products/main/${req.files.mainImage[0].filename}`;
    } 
    // Check for URL in body
    else if (data.mainImage && data.mainImage.toString().trim() !== '') {
      mainImageUrl = data.mainImage.toString().trim();
    } else {
      return res.status(400).json({
        success: false,
        message: 'Main image is required (either as file upload or URL)'
      });
    }

    /* =========================
       CATEGORY VALIDATION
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

    /* =========================
       BUILD CATEGORY HIERARCHY
    ========================= */
    if (!data.categoryHierarchy || data.categoryHierarchy.length === 0) {
      const hierarchy = [];
      let currentCategory = category;
      let level = 0;
      
      const buildHierarchy = async (cat) => {
        if (!cat) return;
        
        hierarchy.unshift({
          categoryId: cat._id,
          name: cat.name,
          slug: cat.slug,
          level: level
        });
        level++;
        
        if (cat.parentCategory) {
          const parent = await Category.findById(cat.parentCategory);
          if (parent) {
            await buildHierarchy(parent);
          }
        }
      };
      
      await buildHierarchy(category);
      data.categoryHierarchy = hierarchy;
    }

    // Set parentCategory if not provided
    if (!data.parentCategory && data.categoryHierarchy.length > 1) {
      data.parentCategory = data.categoryHierarchy[data.categoryHierarchy.length - 2].categoryId;
    } else if (!data.parentCategory) {
      data.parentCategory = null;
    }

    /* =========================
       BRAND VALIDATION (OPTIONAL)
    ========================= */
    if (data.brand && data.brand.toString().trim() !== '') {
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
      data.brand = data.brand.toString().trim();
    } else {
      data.brand = null;
    }

    /* =========================
       TAX VALIDATION (REQUIRED)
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
       DISCOUNT VALIDATION (OPTIONAL)
    ========================= */
    if (data.discount && data.discount.toString().trim() !== '') {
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
      data.discount = data.discount.toString().trim();
    } else {
      data.discount = null;
    }

    /* =========================
       SKU UNIQUENESS CHECK
    ========================= */
    const skuExists = await Product.findOne({ 
      mainSku: data.mainSku.toString().trim() 
    });
    
    if (skuExists) {
      return res.status(400).json({
        success: false,
        message: 'Main SKU already exists'
      });
    }

    /* =========================
       PRODUCT TYPE VALIDATION
    ========================= */
    if (!['simple', 'variable'].includes(data.productType)) {
      data.productType = 'simple';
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

      // Check for duplicate variant SKUs
      const variantSkus = data.variants.map(v => v.variantSku).filter(sku => sku && sku.trim() !== '');
      const uniqueSkus = new Set(variantSkus);
      if (variantSkus.length !== uniqueSkus.size) {
        return res.status(400).json({
          success: false,
          message: 'Variant SKUs must be unique'
        });
      }

      for (const variant of data.variants) {
        // Validate required variant fields
        if (!variant.variantSku || variant.variantSku.toString().trim() === '') {
          return res.status(400).json({
            success: false,
            message: 'All variants must have a SKU'
          });
        }

        // Check for existing variant SKUs
        const exists = await Product.findOne({
          'variants.variantSku': variant.variantSku.toString().trim()
        });

        if (exists) {
          return res.status(400).json({
            success: false,
            message: `Variant SKU ${variant.variantSku} already exists`
          });
        }

        // Validate and convert variant prices
        const variantPrice = parseFloat(variant.price);
        if (isNaN(variantPrice) || variantPrice < 0) {
          return res.status(400).json({
            success: false,
            message: `Variant ${variant.variantSku} must have a valid price`
          });
        }
        variant.price = variantPrice;
        
        // Validate and convert variant stock
        const variantStock = parseInt(variant.stockQuantity) || 0;
        variant.stockQuantity = Math.max(0, variantStock);
        
        // Convert discounted price
        if (variant.discountedPrice) {
          const discountedPrice = parseFloat(variant.discountedPrice);
          variant.discountedPrice = isNaN(discountedPrice) ? variant.price : discountedPrice;
        } else {
          variant.discountedPrice = variant.price;
        }
      }
    }

    /* =========================
       GALLERY HANDLING
    ========================= */
    let gallery = [];
    
    // Handle uploaded gallery files
    if (req.files?.gallery) {
      const uploadedGallery = req.files.gallery.map((file, index) => ({
        url: `/uploads/products/gallery/${file.filename}`,
        isFeatured: index === 0,
        sortOrder: index
      }));
      gallery = [...gallery, ...uploadedGallery];
    }
    
    // Handle gallery URLs from body
    if (data.gallery && Array.isArray(data.gallery)) {
      const urlGallery = data.gallery
        .filter(url => url && url.toString().trim() !== '')
        .map((url, index) => ({
          url: url.toString().trim(),
          isFeatured: gallery.length === 0 && index === 0,
          sortOrder: gallery.length + index
        }));
      gallery = [...gallery, ...urlGallery];
    }

    /* =========================
       PREPARE PRODUCT DATA
    ========================= */
    const productData = {
      title: data.title.toString().trim(),
      mainSku: data.mainSku.toString().trim(),
      productType: data.productType,
      category: data.category,
      categoryHierarchy: data.categoryHierarchy,
      parentCategory: data.parentCategory,
      brand: data.brand,
      hsnCode: data.hsnCode.toString().trim(),
      tax: data.tax,
      discount: data.discount,
      basePrice: data.basePrice,
      sellingPrice: data.sellingPrice,
      compareAtPrice: data.compareAtPrice,
      currency: data.currency || 'INR',
      description: (data.description || '').toString().trim(),
      shortDescription: (data.shortDescription || '').toString().trim(),
      highlights: data.highlights || [],
      mainImage: mainImageUrl,
      gallery: gallery,
      manageStock: data.manageStock === 'true' || data.manageStock === true,
      stockQuantity: data.stockQuantity,
      stockStatus: data.stockStatus || 'in_stock',
      isFeatured: data.isFeatured === 'true' || data.isFeatured === true,
      isOnSale: data.isOnSale === 'true' || data.isOnSale === true,
      status: data.status || 'draft',
      createdBy: req.user?._id
    };

    /* =========================
       HANDLE SPECIFICATIONS
    ========================= */
    productData.specifications = {
      weight: data.specifications?.weight || '',
      dimensions: data.specifications?.dimensions || {
        length: '',
        width: '',
        height: ''
      },
      warrantyPeriod: data.specifications?.warrantyPeriod || '1 Year',
      isReturnable: data.specifications?.isReturnable !== false,
      returnWindow: parseInt(data.specifications?.returnWindow) || 7,
      shippingClass: data.specifications?.shippingClass || 'standard'
    };

    /* =========================
       HANDLE CATEGORY ATTRIBUTES
    ========================= */
    if (data.categoryAttributes && Object.keys(data.categoryAttributes).length > 0) {
      productData.categoryAttributes = data.categoryAttributes;
    }

    /* =========================
       HANDLE VARIANTS FOR VARIABLE PRODUCTS
    ========================= */
    if (data.productType === 'variable' && Array.isArray(data.variants)) {
      productData.variants = data.variants.map(variant => ({
        variantSku: variant.variantSku.toString().trim(),
        variantName: (variant.variantName || '').toString().trim(),
        color: (variant.color || '').toString().trim(),
        size: (variant.size || '').toString().trim(),
        storage: (variant.storage || '').toString().trim(),
        ram: (variant.ram || '').toString().trim(),
        material: (variant.material || '').toString().trim(),
        price: variant.price,
        discountedPrice: variant.discountedPrice,
        stockQuantity: variant.stockQuantity,
        images: variant.images || [],
        thumbnail: variant.thumbnail || '',
        isDefault: variant.isDefault === 'true' || variant.isDefault === true,
        isActive: variant.isActive !== false
      }));
    }

    /* =========================
       GENERATE SLUG
    ========================= */
    productData.slug = await generateSlug(productData.title);

    /* =========================
       CREATE PRODUCT
    ========================= */
    const product = await Product.create(productData);

    /* =========================
       RESPONSE
    ========================= */
    const populatedProduct = await Product.findById(product._id)
      .populate(productPopulate);

    res.status(201).json({
      success: true,
      message: 'Product created successfully',
      data: populatedProduct.toObject()
    });
  } catch (error) {
    console.error('Create Product Error:', error);
    
    if (error.code === 11000) {
      const field = Object.keys(error.keyPattern)[0];
      const fieldName = field === 'mainSku' ? 'SKU' : field === 'slug' ? 'Slug' : field;
      return res.status(400).json({
        success: false,
        message: `${fieldName} already exists`
      });
    }
    
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map(err => err.message);
      return res.status(400).json({
        success: false,
        message: messages.join(', ')
      });
    }

    res.status(500).json({
      success: false,
      message: error.message || 'Failed to create product'
    });
  }
};

/* =========================
   UPDATE PRODUCT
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

    /* =========================
       PARSE JSON FIELDS
    ========================= */
    try {
      if (typeof data.specifications === 'string') {
        data.specifications = JSON.parse(data.specifications || '{}');
      } else if (!data.specifications) {
        data.specifications = {};
      }
    } catch (err) {
      // Keep existing specifications if parsing fails
      delete data.specifications;
    }

    try {
      if (typeof data.variants === 'string') {
        data.variants = JSON.parse(data.variants || '[]');
      } else if (!data.variants) {
        data.variants = [];
      }
    } catch (err) {
      delete data.variants;
    }

    try {
      if (typeof data.highlights === 'string') {
        data.highlights = JSON.parse(data.highlights || '[]');
      } else if (!data.highlights) {
        data.highlights = [];
      }
    } catch (err) {
      delete data.highlights;
    }

    try {
      if (typeof data.categoryHierarchy === 'string') {
        data.categoryHierarchy = JSON.parse(data.categoryHierarchy || '[]');
      } else if (!data.categoryHierarchy) {
        data.categoryHierarchy = [];
      }
    } catch (err) {
      delete data.categoryHierarchy;
    }

    /* =========================
       GENERATE NEW SLUG IF TITLE CHANGED
    ========================= */
    if (data.title && data.title !== product.title) {
      data.slug = await generateSlug(data.title, id);
    }

    /* =========================
       CHECK SKU UNIQUENESS
    ========================= */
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

    /* =========================
       VALIDATE CATEGORY IF PROVIDED
    ========================= */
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

      // Build category hierarchy if category changed
      if (data.category !== product.category.toString()) {
        const hierarchy = [];
        let currentCategory = categoryExists;
        let level = 0;
        
        const buildHierarchy = async (cat) => {
          if (!cat) return;
          
          hierarchy.unshift({
            categoryId: cat._id,
            name: cat.name,
            slug: cat.slug,
            level: level
          });
          level++;
          
          if (cat.parentCategory) {
            const parent = await Category.findById(cat.parentCategory);
            if (parent) {
              await buildHierarchy(parent);
            }
          }
        };
        
        await buildHierarchy(categoryExists);
        data.categoryHierarchy = hierarchy;
        
        // Set parentCategory
        if (hierarchy.length > 1) {
          data.parentCategory = hierarchy[hierarchy.length - 2].categoryId;
        } else {
          data.parentCategory = null;
        }
      }
    }

    /* =========================
       VALIDATE TAX IF PROVIDED
    ========================= */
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

    /* =========================
       VALIDATE DISCOUNT IF PROVIDED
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
       HANDLE IMAGE UPDATES
    ========================= */
    if (req.files) {
      if (req.files.mainImage && req.files.mainImage[0]) {
        data.mainImage = `/uploads/products/main/${req.files.mainImage[0].filename}`;
      }
      
      if (req.files.gallery) {
        const newGalleryImages = req.files.gallery.map((file, index) => ({
          url: `/uploads/products/gallery/${file.filename}`,
          isFeatured: false,
          sortOrder: (product.gallery?.length || 0) + index
        }));
        
        // Append to existing gallery
        data.gallery = [...(product.gallery || []), ...newGalleryImages];
      }
    }

    /* =========================
       HANDLE VARIANTS UPDATE FOR VARIABLE PRODUCTS
    ========================= */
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

    /* =========================
       CONVERT BOOLEAN FIELDS
    ========================= */
    if (data.manageStock !== undefined) {
      data.manageStock = data.manageStock === 'true' || data.manageStock === true;
    }

    if (data.isFeatured !== undefined) {
      data.isFeatured = data.isFeatured === 'true' || data.isFeatured === true;
    }

    if (data.isOnSale !== undefined) {
      data.isOnSale = data.isOnSale === 'true' || data.isOnSale === true;
    }

    /* =========================
       SAFELY CONVERT NUMBER FIELDS
    ========================= */
    if (data.sellingPrice !== undefined) {
      const numValue = parseFloat(data.sellingPrice);
      data.sellingPrice = isNaN(numValue) ? product.sellingPrice : numValue;
    }

    if (data.basePrice !== undefined) {
      const numValue = parseFloat(data.basePrice);
      data.basePrice = isNaN(numValue) ? product.basePrice : numValue;
    }

    if (data.compareAtPrice !== undefined) {
      if (data.compareAtPrice === '' || data.compareAtPrice === null) {
        data.compareAtPrice = null;
      } else {
        const numValue = parseFloat(data.compareAtPrice);
        data.compareAtPrice = isNaN(numValue) ? product.compareAtPrice : numValue;
      }
    }

    if (data.stockQuantity !== undefined) {
      const numValue = parseFloat(data.stockQuantity);
      data.stockQuantity = isNaN(numValue) ? product.stockQuantity : numValue;
    }

    /* =========================
       UPDATE PRODUCT
    ========================= */
    Object.assign(product, data);
    await product.save();

    /* =========================
       RESPONSE
    ========================= */
    const updatedProduct = await Product.findById(id)
      .populate(productPopulate);

    res.json({
      success: true,
      message: 'Product updated successfully',
      data: updatedProduct.toObject()
    });
  } catch (error) {
    console.error('Update Product Error:', error);
    
    if (error.code === 11000) {
      const field = Object.keys(error.keyPattern)[0];
      return res.status(400).json({
        success: false,
        message: `${field === 'slug' ? 'Slug' : 'SKU'} already exists`
      });
    }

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
   GET ALL PRODUCTS (WITH CATEGORY FILTERING)
========================= */
export const getAllProducts = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      search = '',
      category,
      brand,
      status,
      isFeatured,
      minPrice,
      maxPrice,
      inStock,
      includeDescendants = 'true',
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

    // Filter by category (with or without descendants)
    if (category && mongoose.Types.ObjectId.isValid(category)) {
      if (includeDescendants === 'true') {
        // Use the static method to find products in category and its descendants
        const products = await Product.findByCategory(category, true);
        const productIds = products.map(p => p._id);
        query._id = { $in: productIds };
      } else {
        query.category = category;
      }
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

    await Product.findByIdAndDelete(id);
    return res.json({
      success: true,
      message: 'Product permanently deleted'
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

    // Filter by category if provided
    if (req.query.category && mongoose.Types.ObjectId.isValid(req.query.category)) {
      const includeDescendants = req.query.includeDescendants === 'true';
      const products = await Product.findByCategory(req.query.category, includeDescendants);
      const productIds = products.map(p => p._id);
      query._id = { $in: productIds };
    }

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

    const query = {
      status: 'active',
      createdAt: { $gte: cutoffDate }
    };

    // Filter by category if provided
    if (req.query.category && mongoose.Types.ObjectId.isValid(req.query.category)) {
      query.category = req.query.category;
    }

    const products = await Product.find(query)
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

    // Get products by category distribution
    const categoryDistribution = await Product.aggregate([
      { $match: { status: 'active' } },
      {
        $lookup: {
          from: 'categories',
          localField: 'category',
          foreignField: '_id',
          as: 'categoryInfo'
        }
      },
      { $unwind: '$categoryInfo' },
      {
        $group: {
          _id: '$categoryInfo.name',
          count: { $sum: 1 }
        }
      },
      { $sort: { count: -1 } },
      { $limit: 10 }
    ]);

    // Get top viewed products
    const topViewed = await Product.find({ status: 'active' })
      .populate('category', 'name')
      .populate('parentCategory', 'name')
      .sort({ viewCount: -1 })
      .limit(5)
      .select('title viewCount sellingPrice mainImage categoryPath');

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
        categoryDistribution,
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

    result = await Product.deleteMany({
      _id: { $in: productIds }
    });

    res.status(200).json({
      success: true,
      message: `Successfully deleted ${result.deletedCount} product(s)`,
      data: {
        deletedCount: result.deletedCount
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
    const allowedFields = ['status', 'isFeatured', 'isOnSale', 'stockQuantity', 'sellingPrice', 'category', 'brand'];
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

    // Convert number fields safely
    if (filteredUpdate.stockQuantity !== undefined) {
      const numValue = parseFloat(filteredUpdate.stockQuantity);
      filteredUpdate.stockQuantity = isNaN(numValue) ? 0 : numValue;
    }

    if (filteredUpdate.sellingPrice !== undefined) {
      const numValue = parseFloat(filteredUpdate.sellingPrice);
      filteredUpdate.sellingPrice = isNaN(numValue) ? 0 : numValue;
    }

    // If category is being updated, skip for bulk update (handle individually)
    if (filteredUpdate.category) {
      delete filteredUpdate.category;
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

    const product = await Product.findById(id).select('category brand parentCategory');
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    // Use category hierarchy for better related products
    let categoryFilter = { category: product.category };
    
    // If product has parent category, also include products from same parent category
    if (product.parentCategory) {
      categoryFilter = {
        $or: [
          { category: product.category },
          { parentCategory: product.parentCategory }
        ]
      };
    }

    const relatedProducts = await Product.find({
      _id: { $ne: id },
      status: 'active',
      $or: [
        categoryFilter,
        { brand: product.brand }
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

    const parsedStockQuantity = parseFloat(stockQuantity);
    if (isNaN(parsedStockQuantity) || parsedStockQuantity < 0) {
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
        product.stockQuantity = totalStock;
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
   GET PRODUCTS BY CATEGORY (WITH HIERARCHY SUPPORT)
========================= */
export const getProductsByCategory = async (req, res) => {
  try {
    const { categoryId } = req.params;
    const { 
      page = 1, 
      limit = 20, 
      sortBy = 'createdAt', 
      sortOrder = 'desc',
      includeDescendants = 'true'
    } = req.query;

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

    // Use the static method to find products
    const products = includeDescendants === 'true'
      ? await Product.findByCategory(categoryId, true)
      : await Product.findByCategory(categoryId, false);

    // Get product IDs and then fetch with pagination
    const productIds = products.map(p => p._id);
    
    const paginatedProducts = await Product.find({ _id: { $in: productIds } })
      .populate(productPopulate)
      .sort({ [sortBy]: sortDirection })
      .skip(skip)
      .limit(Number(limit));

    const total = productIds.length;

    const productsWithVirtuals = paginatedProducts.map(product => product.toObject());

    res.json({
      success: true,
      data: productsWithVirtuals,
      category: {
        name: category.name,
        slug: category.slug,
        level: category.level,
        parentCategory: category.parentCategory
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
    product.gallery = product.gallery.filter(img => img.url !== imageUrl);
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
        mainImage: product.mainImage,
        categoryPath: product.categoryPath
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

    // Convert number fields safely
    if (data.price !== undefined) {
      const numValue = parseFloat(data.price);
      variant.price = isNaN(numValue) ? variant.price : numValue;
    }
    
    if (data.discountedPrice !== undefined) {
      const numValue = parseFloat(data.discountedPrice);
      variant.discountedPrice = isNaN(numValue) ? variant.discountedPrice : numValue;
    }
    
    if (data.stockQuantity !== undefined) {
      const numValue = parseFloat(data.stockQuantity);
      variant.stockQuantity = isNaN(numValue) ? variant.stockQuantity : numValue;
    }
    
    // Convert boolean fields
    if (data.isDefault !== undefined) variant.isDefault = data.isDefault === 'true' || data.isDefault === true;
    if (data.isActive !== undefined) variant.isActive = data.isActive === 'true' || data.isActive === true;

    // Recalculate product stock
    if (product.productType === 'variable') {
      product.stockQuantity = product.variants.reduce(
        (sum, v) => sum + (v.stockQuantity || 0),
        0
      );
    }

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

    // Create new variant with safe conversions
    const newVariant = {
      variantSku: data.variantSku.toString().trim(),
      variantName: (data.variantName || '').toString().trim(),
      color: (data.color || '').toString().trim(),
      size: (data.size || '').toString().trim(),
      storage: (data.storage || '').toString().trim(),
      ram: (data.ram || '').toString().trim(),
      material: (data.material || '').toString().trim(),
      price: parseFloat(data.price) || 0,
      discountedPrice: parseFloat(data.discountedPrice) || parseFloat(data.price) || 0,
      stockQuantity: parseInt(data.stockQuantity) || 0,
      images: data.images || [],
      thumbnail: data.thumbnail || '',
      isDefault: data.isDefault === 'true' || data.isDefault === true,
      isActive: data.isActive !== false
    };

    product.variants.push(newVariant);
    
    // Recalculate product stock
    product.stockQuantity = product.variants.reduce(
      (sum, v) => sum + (v.stockQuantity || 0),
      0
    );
    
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

    // Check if this is the last variant
    if (product.variants.length === 1) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete the last variant. Consider changing product type to simple.'
      });
    }

    // If deleting default variant, set another as default
    if (variant.isDefault) {
      const otherVariant = product.variants.find(v => v._id.toString() !== variantId);
      if (otherVariant) {
        otherVariant.isDefault = true;
      }
    }

    // Remove variant
    product.variants.pull(variantId);
    
    // Recalculate product stock
    product.stockQuantity = product.variants.reduce(
      (sum, v) => sum + (v.stockQuantity || 0),
      0
    );
    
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
   GET PRODUCTS BY CATEGORY HIERARCHY
========================= */
export const getProductsByCategoryHierarchy = async (req, res) => {
  try {
    const { categoryIds } = req.body;
    const { 
      page = 1, 
      limit = 20, 
      sortBy = 'createdAt', 
      sortOrder = 'desc' 
    } = req.query;

    if (!categoryIds || !Array.isArray(categoryIds) || categoryIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Category IDs array is required'
      });
    }

    // Validate all category IDs
    const invalidIds = categoryIds.filter(id => !mongoose.Types.ObjectId.isValid(id));
    if (invalidIds.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Invalid category IDs: ${invalidIds.join(', ')}`
      });
    }

    const skip = (page - 1) * limit;
    const sortDirection = sortOrder === 'desc' ? -1 : 1;

    // Use the static method to find products by category hierarchy
    const products = await Product.findByCategoryHierarchy(categoryIds);

    // Get product IDs and then fetch with pagination
    const productIds = products.map(p => p._id);
    
    const paginatedProducts = await Product.find({ _id: { $in: productIds } })
      .populate(productPopulate)
      .sort({ [sortBy]: sortDirection })
      .skip(skip)
      .limit(Number(limit));

    const total = productIds.length;

    const productsWithVirtuals = paginatedProducts.map(product => product.toObject());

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
    console.error('Get Products By Category Hierarchy Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch products by category hierarchy'
    });
  }
};

/* =========================
   GET PRODUCTS BY CATEGORY PATH
========================= */
export const getProductsByCategoryPath = async (req, res) => {
  try {
    const { pathArray } = req.body;
    const { 
      page = 1, 
      limit = 20, 
      sortBy = 'createdAt', 
      sortOrder = 'desc' 
    } = req.query;

    if (!pathArray || !Array.isArray(pathArray) || pathArray.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Category path array is required'
      });
    }

    const skip = (page - 1) * limit;
    const sortDirection = sortOrder === 'desc' ? -1 : 1;

    // Use the static method to find products by category path
    const products = await Product.findByCategoryPath(pathArray);

    // Get product IDs and then fetch with pagination
    const productIds = products.map(p => p._id);
    
    const paginatedProducts = await Product.find({ _id: { $in: productIds } })
      .populate(productPopulate)
      .sort({ [sortBy]: sortDirection })
      .skip(skip)
      .limit(Number(limit));

    const total = productIds.length;

    const productsWithVirtuals = paginatedProducts.map(product => product.toObject());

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
    console.error('Get Products By Category Path Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch products by category path'
    });
  }
};