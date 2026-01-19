// models/categoryModel.js
import mongoose from 'mongoose';

const categorySchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    unique: true
  },
  slug: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  parentCategory: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Category',
    default: null
  },
  description: {
    type: String,
    required: false,
    trim: true
  },
  image: {
    type: String,
    required: false
  },
  icon: {
    type: String,
    required: false
  },
  level: {
    type: Number,
    required: true,
    default: 1,
    min: 1
  },
  isFeatured: {
    type: Boolean,
    default: false
  },
  isActive: {
    type: Boolean,
    default: true
  },
  metaTitle: {
    type: String,
    required: false
  },
  metaDescription: {
    type: String,
    required: false
  },
  attributes: [{
    name: {
      type: String,
      required: true
    },
    type: {
      type: String,
      enum: ['text', 'number', 'select', 'color', 'size'],
      default: 'text'
    },
    values: [{
      type: String,
      required: false
    }],
    isRequired: {
      type: Boolean,
      default: false
    },
    isFilterable: {
      type: Boolean,
      default: true
    },
    isComparable: {
      type: Boolean,
      default: false
    }
  }]
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Virtual for subcategories
categorySchema.virtual('subcategories', {
  ref: 'Category',
  localField: '_id',
  foreignField: 'parentCategory'
});

// Option 1: Remove the pre-save middleware completely (temporary fix)
// categorySchema.pre('save', async function(next) {
//   // Remove or comment out this entire middleware for now
// });

// Option 2: Fix the middleware with proper function signature
categorySchema.pre('save', async function () {
  if (this.parentCategory) {
    const parent = await mongoose.model('Category').findById(this.parentCategory);
    this.level = parent ? parent.level + 1 : 1;
  } else {
    this.level = 1;
  }

  if (!this.slug) {
    this.slug = this.name
      .toLowerCase()
      .replace(/[^\w\s]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-');
  }
});


export const Category = mongoose.model('Category', categorySchema);