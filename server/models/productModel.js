import mongoose from 'mongoose';

/* ======================================================
   VARIANT SCHEMA
====================================================== */
const variantSchema = new mongoose.Schema({
  variantSku: {
    type: String,
    required: true,
    uppercase: true,
    trim: true,
    index: true
  },

  variantName: {
    type: String,
    trim: true
  },

  color: String,
  size: String,
  storage: String,
  ram: String,
  material: String,

  price: {
    type: Number,
    required: true,
    min: 0
  },

  discountedPrice: {
    type: Number,
    min: 0
  },

  stockQuantity: {
    type: Number,
    default: 0,
    min: 0
  },

  images: [String],
  thumbnail: String,

  isActive: {
    type: Boolean,
    default: true
  },

  isDefault: {
    type: Boolean,
    default: false
  }
}, { timestamps: true });

/* ======================================================
   PRODUCT SCHEMA
====================================================== */
const productSchema = new mongoose.Schema({
  /* ---------- BASIC INFO ---------- */
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 200,
    index: true
  },

  slug: {
    type: String,
    unique: true,
    lowercase: true,
    trim: true,
    index: true
  },

  mainSku: {
    type: String,
    required: true,
    unique: true,
    uppercase: true,
    trim: true,
    index: true
  },

  /* ---------- CATEGORY HIERARCHY ---------- */
  // Store the complete category hierarchy
  category: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Category',
    required: true,
    index: true
  },

  // Store all parent categories in hierarchy (from root to leaf)
  categoryHierarchy: [{
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      required: true
    },
    name: {
      type: String,
      required: true
    },
    slug: {
      type: String,
      required: true
    },
    level: {
      type: Number,
      min: 0,
      required: true
    }
  }],

  // Keep the direct parent reference for compatibility
  parentCategory: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Category'
  },

  /* ---------- BRAND ---------- */
  brand: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Brand',
    index: true
  },

  /* ---------- TAX & HSN ---------- */
  hsnCode: {
    type: String,
    required: true,
    index: true
  },

  tax: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Tax',
    required: true
  },

  /* ---------- DISCOUNT ---------- */
  discount: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Discount',
    validate: {
      validator: async function(value) {
        if (!value) return true;
        try {
          const Discount = mongoose.model('Discount');
          const discount = await Discount.findById(value);
          return discount && discount.isActive;
        } catch (error) {
          console.error('Discount validation error:', error);
          return false;
        }
      },
      message: 'Discount must be active'
    }
  },

  /* ---------- PRICING ---------- */
  basePrice: {
    type: Number,
    required: true,
    min: 0
  },

  sellingPrice: {
    type: Number,
    required: true,
    min: 0,
    validate: {
      validator: function(value) {
        return value <= this.basePrice;
      },
      message: 'Selling price must be less than or equal to base price'
    }
  },

  compareAtPrice: {
    type: Number,
    min: 0,
    validate: {
      validator: function(value) {
        if (!value) return true;
        return value > this.sellingPrice;
      },
      message: 'Compare at price must be greater than selling price'
    }
  },

  currency: {
    type: String,
    enum: ['INR'],
    default: 'INR'
  },

  /* ---------- PRODUCT TYPE ---------- */
  productType: {
    type: String,
    enum: ['simple', 'variable'],
    default: 'simple'
  },

  /* ---------- CONTENT ---------- */
  description: {
    type: String,
    trim: true
  },

  shortDescription: {
    type: String,
    trim: true,
    maxlength: 500
  },

  highlights: [{
    type: String,
    trim: true
  }],

  specifications: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },

  /* ---------- VARIANTS ---------- */
  variants: [variantSchema],

  /* ---------- INVENTORY ---------- */
  stockQuantity: {
    type: Number,
    default: 0,
    min: 0
  },

  manageStock: {
    type: Boolean,
    default: true
  },

  stockStatus: {
    type: String,
    enum: ['in_stock', 'out_of_stock', 'backorder'],
    default: 'in_stock'
  },

  /* ---------- MEDIA ---------- */
  mainImage: {
    type: String,
    required: true
  },

  thumbnail: String,

  gallery: [{
    url: {
      type: String,
      required: true
    },
    isFeatured: {
      type: Boolean,
      default: false
    },
    sortOrder: {
      type: Number,
      default: 0
    }
  }],

  /* ---------- FLAGS ---------- */
  status: {
    type: String,
    enum: ['draft', 'active', 'inactive'],
    default: 'draft',
    index: true
  },

  isFeatured: {
    type: Boolean,
    default: false,
    index: true
  },

  isOnSale: {
    type: Boolean,
    default: false
  },

  /* ---------- SEO ---------- */
  metaTitle: {
    type: String,
    trim: true,
    maxlength: 70
  },

  metaDescription: {
    type: String,
    trim: true,
    maxlength: 160
  },

  /* ---------- STATS ---------- */
  viewCount: {
    type: Number,
    default: 0,
    min: 0
  },

  /* ---------- AUDIT ---------- */
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },

  /* ---------- FLAGS FOR ECOMMERCE ---------- */
  isReturnable: {
    type: Boolean,
    default: true
  },

  returnWindow: {
    type: Number,
    default: 7, // days
    min: 0
  },

  warrantyPeriod: {
    type: String,
    default: '1 Year'
  },

  /* ---------- SHIPPING ---------- */
  weight: {
    type: Number,
    min: 0
  },

  dimensions: {
    length: Number,
    width: Number,
    height: Number
  },

  shippingClass: {
    type: String,
    enum: ['standard', 'express', 'bulk'],
    default: 'standard'
  }

}, {
  timestamps: true,
  toJSON: { 
    virtuals: true,
    transform: function(doc, ret) {
      delete ret.__v;
      return ret;
    }
  },
  toObject: { virtuals: true }
});

/* ======================================================
   VIRTUALS
====================================================== */

// Full category path
productSchema.virtual('categoryPath').get(function () {
  if (this.categoryHierarchy && this.categoryHierarchy.length > 0) {
    return this.categoryHierarchy.map(cat => cat.name).join(' > ');
  }
  return '';
});

// Root category
productSchema.virtual('rootCategory').get(function () {
  if (this.categoryHierarchy && this.categoryHierarchy.length > 0) {
    const root = this.categoryHierarchy.find(cat => cat.level === 0);
    return root || null;
  }
  return null;
});

// Parent category
productSchema.virtual('parentCategoryObj').get(function () {
  if (this.categoryHierarchy && this.categoryHierarchy.length > 1) {
    return this.categoryHierarchy[this.categoryHierarchy.length - 2] || null;
  }
  return null;
});

// All parent categories (excluding leaf)
productSchema.virtual('parentCategories').get(function () {
  if (this.categoryHierarchy && this.categoryHierarchy.length > 1) {
    return this.categoryHierarchy.slice(0, -1);
  }
  return [];
});

// Stock check
productSchema.virtual('inStock').get(function () {
  if (this.productType === 'variable') {
    return this.variants.some(v => v.stockQuantity > 0);
  }
  return this.stockQuantity > 0;
});

// Final price after discount
productSchema.virtual('finalPrice').get(function () {
  let price = this.sellingPrice;

  if (this.discount && typeof this.discount === 'object' && this.discount.isActive) {
    if (this.discount.type === 'percentage') {
      price -= (price * this.discount.value) / 100;
    } else {
      price -= this.discount.value;
    }
  }

  return Math.max(price, 0);
});

// GST amount
productSchema.virtual('gstAmount').get(function () {
  if (!this.tax || typeof this.tax !== 'object' || !this.tax.rate) return 0;
  return (this.finalPrice * this.tax.rate) / 100;
});

// Price including GST
productSchema.virtual('priceWithTax').get(function () {
  return this.finalPrice + this.gstAmount;
});

// Variable product price range
productSchema.virtual('priceRange').get(function () {
  if (this.productType === 'variable' && this.variants.length > 0) {
    const prices = this.variants.map(v => v.discountedPrice || v.price);
    return {
      min: Math.min(...prices),
      max: Math.max(...prices),
      hasRange: prices.length > 1
    };
  }

  return {
    min: this.sellingPrice,
    max: this.sellingPrice,
    hasRange: false
  };
});

// Discount percentage
productSchema.virtual('discountPercentage').get(function () {
  if (!this.compareAtPrice || this.compareAtPrice <= this.sellingPrice) return 0;
  return Math.round(((this.compareAtPrice - this.sellingPrice) / this.compareAtPrice) * 100);
});

// Total stock value
productSchema.virtual('stockValue').get(function () {
  if (this.productType === 'variable') {
    return this.variants.reduce((total, variant) => {
      return total + (variant.price * (variant.stockQuantity || 0));
    }, 0);
  }
  return this.sellingPrice * (this.stockQuantity || 0);
});

/* ======================================================
   MIDDLEWARE
====================================================== */
productSchema.pre('save', async function () {
  /* ---------- SLUG ---------- */
  if (!this.slug || this.isModified('title')) {
    const baseSlug = this.title
      .toLowerCase()
      .replace(/[^\w\s]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-');

    let slug = baseSlug;
    let counter = 1;

    while (true) {
      const existing = await mongoose.models.Product.findOne({
        slug,
        _id: { $ne: this._id }
      });
      if (!existing) break;
      slug = `${baseSlug}-${counter++}`;
    }

    this.slug = slug;
  }

  /* ---------- CATEGORY HIERARCHY VALIDATION ---------- */
  // If category is provided but hierarchy is empty, populate it
  if (this.category && (!this.categoryHierarchy || this.categoryHierarchy.length === 0)) {
    await this.populateCategoryHierarchy();
  }

  // If categoryHierarchy is provided, set parentCategory from it
  if (this.categoryHierarchy && this.categoryHierarchy.length > 1) {
    const parent = this.categoryHierarchy[this.categoryHierarchy.length - 2];
    this.parentCategory = parent.categoryId;
  }

  /* ---------- SALE FLAG ---------- */
  this.isOnSale = !!this.compareAtPrice && this.compareAtPrice > this.sellingPrice;

  /* ---------- VARIABLE PRODUCT STOCK ---------- */
  if (this.productType === 'variable') {
    this.stockQuantity = this.variants.reduce(
      (sum, v) => sum + (v.stockQuantity || 0),
      0
    );

    const defaults = this.variants.filter(v => v.isDefault);

    if (defaults.length === 0 && this.variants.length > 0) {
      this.variants[0].isDefault = true;
    }

    if (defaults.length > 1) {
      this.variants.forEach((v, i) => {
        v.isDefault = i === 0;
      });
    }
  }

  /* ---------- STOCK STATUS ---------- */
  if (this.manageStock) {
    this.stockStatus = this.stockQuantity > 0 ? 'in_stock' : 'out_of_stock';
  }

  /* ---------- SEO FALLBACK ---------- */
  if (!this.metaTitle && this.title) {
    this.metaTitle = this.title.substring(0, 70);
  }

  if (!this.metaDescription && this.shortDescription) {
    this.metaDescription = this.shortDescription.substring(0, 160);
  }

  /* ---------- THUMBNAIL ---------- */
  if (!this.thumbnail && this.mainImage) {
    this.thumbnail = this.mainImage;
  }
});

/* ======================================================
   METHODS
====================================================== */

// Method to populate category hierarchy
productSchema.methods.populateCategoryHierarchy = async function() {
  if (!this.category) return;

  const Category = mongoose.model('Category');
  let currentCategory = await Category.findById(this.category).lean();
  
  if (!currentCategory) return;

  const hierarchy = [];
  let level = 0;
  
  // Build hierarchy array
  const buildHierarchy = async (catId, level) => {
    const cat = await Category.findById(catId).lean();
    if (!cat) return null;

    hierarchy.unshift({
      categoryId: cat._id,
      name: cat.name,
      slug: cat.slug,
      level: level
    });

    if (cat.parentCategory) {
      return await buildHierarchy(cat.parentCategory, level + 1);
    }
    
    return null;
  };

  await buildHierarchy(this.category, 0);
  
  // Reverse to get root to leaf order
  this.categoryHierarchy = hierarchy;
  
  // Set parentCategory
  if (hierarchy.length > 1) {
    this.parentCategory = hierarchy[hierarchy.length - 2].categoryId;
  }
};

// Method to get category chain as array of objects
productSchema.methods.getCategoryChain = async function() {
  if (this.categoryHierarchy && this.categoryHierarchy.length > 0) {
    return this.categoryHierarchy;
  }
  
  await this.populateCategoryHierarchy();
  return this.categoryHierarchy;
};

// Method to check if product belongs to a category or any of its descendants
productSchema.methods.isInCategory = async function(categoryId, includeDescendants = true) {
  if (this.category.toString() === categoryId.toString()) {
    return true;
  }

  if (!includeDescendants) {
    return false;
  }

  // Check if categoryId is in hierarchy
  if (this.categoryHierarchy) {
    return this.categoryHierarchy.some(cat => 
      cat.categoryId.toString() === categoryId.toString()
    );
  }

  // If hierarchy not populated, check recursively
  const Category = mongoose.model('Category');
  const isDescendant = async (catId, targetId) => {
    const category = await Category.findById(catId);
    if (!category) return false;
    
    if (category.parentCategory) {
      if (category.parentCategory.toString() === targetId.toString()) {
        return true;
      }
      return await isDescendant(category.parentCategory, targetId);
    }
    return false;
  };

  return await isDescendant(this.category, categoryId);
};

/* ======================================================
   STATIC METHODS
====================================================== */

productSchema.statics.findBySlug = function(slug) {
  return this.findOne({ slug }).populate('brand category tax discount');
};

productSchema.statics.findActiveProducts = function() {
  return this.find({ status: 'active' });
};

// Find products by category (including descendants)
productSchema.statics.findByCategory = async function(categoryId, includeDescendants = true) {
  const Category = mongoose.model('Category');
  
  if (!includeDescendants) {
    return this.find({ 
      category: categoryId, 
      status: 'active' 
    }).sort({ createdAt: -1 });
  }

  // Get all descendant category IDs
  const getDescendantIds = async (catId) => {
    const descendants = [];
    const queue = [catId];
    
    while (queue.length > 0) {
      const currentId = queue.shift();
      const children = await Category.find({ parentCategory: currentId }).select('_id');
      
      children.forEach(child => {
        descendants.push(child._id);
        queue.push(child._id);
      });
    }
    
    return descendants;
  };

  const descendantIds = await getDescendantIds(categoryId);
  const allCategoryIds = [categoryId, ...descendantIds];

  return this.find({ 
    category: { $in: allCategoryIds }, 
    status: 'active' 
  }).sort({ createdAt: -1 });
};

// Find products by category hierarchy
productSchema.statics.findByCategoryHierarchy = function(categoryIds = []) {
  const query = { status: 'active' };
  
  if (categoryIds.length > 0) {
    query['categoryHierarchy.categoryId'] = { $all: categoryIds };
  }
  
  return this.find(query).sort({ createdAt: -1 });
};

// Find products with specific category path
productSchema.statics.findByCategoryPath = function(pathArray = []) {
  const query = { status: 'active' };
  
  if (pathArray.length > 0) {
    // Match products where categoryHierarchy names match the path
    query['categoryHierarchy.name'] = { $all: pathArray };
  }
  
  return this.find(query).sort({ createdAt: -1 });
};

/* ======================================================
   INDEXES
====================================================== */
productSchema.index({ title: 'text', description: 'text', 'variants.variantName': 'text' });
productSchema.index({ category: 1, brand: 1, status: 1 });
productSchema.index({ 'categoryHierarchy.categoryId': 1 });
productSchema.index({ 'categoryHierarchy.level': 1 });
productSchema.index({ parentCategory: 1 });
productSchema.index({ isFeatured: 1, status: 1 });
productSchema.index({ createdAt: -1 });
productSchema.index({ sellingPrice: 1 });
productSchema.index({ stockQuantity: 1 });
productSchema.index({ 'variants.color': 1, 'variants.size': 1 });

/* ======================================================
   MODEL EXPORT
====================================================== */
export const Product = mongoose.model('Product', productSchema);