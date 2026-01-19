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

  /* ---------- RELATIONS ---------- */
  brand: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Brand',
    index: true
  },

  category: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Category',
    required: true,
    index: true
  },

  subCategory: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Category',
    validate: {
      validator: async function(value) {
        // If no subcategory or no main category, validation passes
        if (!value || !this.category) return true;
        
        try {
          const Category = mongoose.model('Category');
          const subCat = await Category.findById(value);
          
          // If subcategory doesn't exist, fail validation
          if (!subCat) return false;
          
          // Check if subcategory has parentCategory that matches the main category
          // Your Category model uses parentCategory, not parent
          if (subCat.parentCategory) {
            return subCat.parentCategory.toString() === this.category.toString();
          }
          
          // If no parentCategory, it's a top-level category
          // You can decide whether to allow this or not
          // For now, allow it (return true) or disallow it (return false)
          return true; // Allow top-level categories as subcategories
        } catch (error) {
          console.error('Subcategory validation error:', error);
          return false;
        }
      },
      message: 'Subcategory must be a child of the selected category or a valid category'
    }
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

  // FIXED: Gallery expects objects with url, isFeatured, and sortOrder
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

  // Check if discount is populated and active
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
   STATIC METHODS
====================================================== */
productSchema.statics.findBySlug = function(slug) {
  return this.findOne({ slug }).populate('brand category tax discount');
};

productSchema.statics.findActiveProducts = function() {
  return this.find({ status: 'active' });
};

productSchema.statics.findByCategory = function(categoryId) {
  return this.find({ 
    category: categoryId, 
    status: 'active' 
  }).sort({ createdAt: -1 });
};

/* ======================================================
   INSTANCE METHODS
====================================================== */
productSchema.methods.updateStock = function(quantity, variantId = null) {
  if (this.productType === 'variable' && variantId) {
    const variant = this.variants.id(variantId);
    if (variant) {
      variant.stockQuantity = Math.max(0, variant.stockQuantity + quantity);
    }
  } else {
    this.stockQuantity = Math.max(0, this.stockQuantity + quantity);
  }
  
  // Update stock status
  if (this.manageStock) {
    this.stockStatus = this.stockQuantity > 0 ? 'in_stock' : 'out_of_stock';
  }
  
  return this.save();
};

productSchema.methods.addToGallery = function(imageUrl, isFeatured = false) {
  const sortOrder = this.gallery.length;
  this.gallery.push({ url: imageUrl, isFeatured, sortOrder });
  return this.save();
};

productSchema.methods.removeFromGallery = function(imageUrl) {
  this.gallery = this.gallery.filter(img => img.url !== imageUrl);
  return this.save();
};

/* ======================================================
   INDEXES
====================================================== */
productSchema.index({ title: 'text', description: 'text', 'variants.variantName': 'text' });
productSchema.index({ category: 1, brand: 1, status: 1 });
productSchema.index({ isFeatured: 1, status: 1 });
productSchema.index({ createdAt: -1 });
productSchema.index({ sellingPrice: 1 });
productSchema.index({ stockQuantity: 1 });
productSchema.index({ 'variants.color': 1, 'variants.size': 1 });
productSchema.index({ subCategory: 1 });

/* ======================================================
   MODEL EXPORT
====================================================== */
export const Product = mongoose.model('Product', productSchema);