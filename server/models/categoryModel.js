// models/categoryModel.js
import mongoose from 'mongoose';

const attributeSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  type: {
    type: String,
    enum: ['text', 'number', 'select', 'color', 'size'],
    default: 'text'
  },
  values: [{
    type: String,
    trim: true
  }],
  isRequired: {
    type: Boolean,
    default: false
  },
  sortOrder: {
    type: Number,
    default: 0
  }
});

const categorySchema = new mongoose.Schema({
  // Basic Information
  name: {
    type: String,
    required: true,
    trim: true,
    index: true
  },
  
  slug: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    index: true
  },
  
  description: {
    type: String,
    trim: true
  },
  
  image: {
    type: String
  },
  
  icon: {
    type: String
  },
  
  // Hierarchy Management
  parentCategory: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Category',
    default: null,
    index: true
  },
  
  level: {
    type: Number,
    default: 0,
    min: 0,
    index: true
  },
  
  // Store complete ancestry chain for efficient querying
  ancestors: [{
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category'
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
      required: true,
      min: 0
    }
  }],
  
  // Category Attributes
  attributes: [attributeSchema],
  
  // Status Flags
  isFeatured: {
    type: Boolean,
    default: false,
    index: true
  },
  
  isActive: {
    type: Boolean,
    default: true,
    index: true
  },
  
  // SEO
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
  
  // Display Order
  sortOrder: {
    type: Number,
    default: 0,
    index: true
  },
  
  // Statistics
  productCount: {
    type: Number,
    default: 0,
    min: 0
  },
  
  // Audit
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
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

// Full path name (e.g., "Electronics > Mobile Phones > Smartphones")
categorySchema.virtual('fullPath').get(function() {
  if (this.ancestors && this.ancestors.length > 0) {
    const names = this.ancestors.map(ancestor => ancestor.name);
    names.push(this.name);
    return names.join(' > ');
  }
  return this.name;
});

// Full slug path for URLs
categorySchema.virtual('slugPath').get(function() {
  if (this.ancestors && this.ancestors.length > 0) {
    const slugs = this.ancestors.map(ancestor => ancestor.slug);
    slugs.push(this.slug);
    return slugs.join('/');
  }
  return this.slug;
});

// Direct children count
categorySchema.virtual('childrenCount', {
  ref: 'Category',
  localField: '_id',
  foreignField: 'parentCategory',
  count: true
});

// All descendants count (direct + indirect children)
categorySchema.virtual('descendantsCount', {
  ref: 'Category',
  localField: '_id',
  foreignField: 'ancestors.categoryId',
  count: true
});

// Direct children
categorySchema.virtual('children', {
  ref: 'Category',
  localField: '_id',
  foreignField: 'parentCategory'
});

// All descendants
categorySchema.virtual('descendants', {
  ref: 'Category',
  localField: '_id',
  foreignField: 'ancestors.categoryId'
});

// Breadcrumbs for UI
categorySchema.virtual('breadcrumbs').get(function() {
  const breadcrumbs = [];
  
  if (this.ancestors && this.ancestors.length > 0) {
    breadcrumbs.push(...this.ancestors.map(ancestor => ({
      _id: ancestor.categoryId,
      name: ancestor.name,
      slug: ancestor.slug,
      level: ancestor.level
    })));
  }
  
  breadcrumbs.push({
    _id: this._id,
    name: this.name,
    slug: this.slug,
    level: this.level,
    isCurrent: true
  });
  
  return breadcrumbs;
});

/* ======================================================
   MIDDLEWARE
====================================================== */

// Pre-save middleware to update slug, level, and ancestors
categorySchema.pre('save', async function () {
  // Generate slug from name
  if (this.isModified('name')) {
    const baseSlug = this.name
      .toLowerCase()
      .replace(/[^\w\s]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-');

    let slug = baseSlug;
    let counter = 1;

    while (await mongoose.models.Category.findOne({
      slug,
      _id: { $ne: this._id }
    })) {
      slug = `${baseSlug}-${counter++}`;
    }

    this.slug = slug;
  }

  if (this.isModified('parentCategory') || this.isNew) {
    if (this.parentCategory) {
      const parent = await mongoose.models.Category.findById(this.parentCategory);
      if (!parent) {
        throw new Error('Parent category not found');
      }

      const isCircular = await this.checkCircularReference(
        this._id,
        this.parentCategory
      );
      if (isCircular) {
        throw new Error('Circular reference detected');
      }

      this.level = parent.level + 1;
      this.ancestors = [
        ...parent.ancestors,
        {
          categoryId: parent._id,
          name: parent.name,
          slug: parent.slug,
          level: parent.level
        }
      ];
    } else {
      this.level = 0;
      this.ancestors = [];
    }
  }

  if (!this.metaTitle && this.name) {
    this.metaTitle = this.name.substring(0, 70);
  }

  if (!this.metaDescription && this.description) {
    this.metaDescription = this.description.substring(0, 160);
  }
});

// Post-save middleware to update descendants' ancestors
categorySchema.post('save', async function(doc) {
  try {
    // If this category's parent or ancestors changed, update all descendants
    if (doc.isModified('parentCategory') || doc.isModified('ancestors')) {
      await updateDescendantsAncestors(doc);
    }
  } catch (error) {
    console.error('Error updating descendants:', error);
  }
});

// Pre-remove middleware to handle category deletion
categorySchema.pre('save', async function () {
  // Generate slug from name
  if (this.isModified('name')) {
    const baseSlug = this.name
      .toLowerCase()
      .replace(/[^\w\s]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-');

    let slug = baseSlug;
    let counter = 1;

    while (await mongoose.models.Category.findOne({
      slug,
      _id: { $ne: this._id }
    })) {
      slug = `${baseSlug}-${counter++}`;
    }

    this.slug = slug;
  }

  if (this.isModified('parentCategory') || this.isNew) {
    if (this.parentCategory) {
      const parent = await mongoose.models.Category.findById(this.parentCategory);
      if (!parent) {
        throw new Error('Parent category not found');
      }

      const isCircular = await this.checkCircularReference(
        this._id,
        this.parentCategory
      );
      if (isCircular) {
        throw new Error('Circular reference detected');
      }

      this.level = parent.level + 1;
      this.ancestors = [
        ...parent.ancestors,
        {
          categoryId: parent._id,
          name: parent.name,
          slug: parent.slug,
          level: parent.level
        }
      ];
    } else {
      this.level = 0;
      this.ancestors = [];
    }
  }

  if (!this.metaTitle && this.name) {
    this.metaTitle = this.name.substring(0, 70);
  }

  if (!this.metaDescription && this.description) {
    this.metaDescription = this.description.substring(0, 160);
  }
});


/* ======================================================
   METHODS
====================================================== */

// Method to check for circular references
categorySchema.methods.checkCircularReference = async function(categoryId, parentId) {
  if (categoryId.toString() === parentId.toString()) {
    return true;
  }

  let currentId = parentId;
  while (currentId) {
    const category = await mongoose.models.Category.findById(currentId).select('parentCategory');
    if (!category || !category.parentCategory) {
      break;
    }
    
    if (category.parentCategory.toString() === categoryId.toString()) {
      return true;
    }
    
    currentId = category.parentCategory;
  }
  
  return false;
};

// Method to get all descendant IDs
categorySchema.methods.getAllDescendantIds = async function() {
  const descendantIds = [];
  
  const getDescendants = async (parentId) => {
    const children = await mongoose.models.Category.find({ parentCategory: parentId }).select('_id');
    
    for (const child of children) {
      descendantIds.push(child._id);
      await getDescendants(child._id);
    }
  };
  
  await getDescendants(this._id);
  return descendantIds;
};

// Method to move category and its descendants to a new parent
categorySchema.methods.moveToParent = async function(newParentId) {
  const session = await mongoose.startSession();
  session.startTransaction();
  
  try {
    const newParent = newParentId ? await mongoose.models.Category.findById(newParentId).session(session) : null;
    
    if (newParentId && !newParent) {
      throw new Error('New parent category not found');
    }

    // Check for circular reference
    if (newParentId) {
      const isCircular = await this.checkCircularReference(this._id, newParentId);
      if (isCircular) {
        throw new Error('Circular reference detected: Cannot move category to its descendant');
      }
    }

    // Update this category
    this.parentCategory = newParentId;
    await this.save({ session });

    // Update all descendants
    await updateDescendantsAncestors(this, session);
    
    await session.commitTransaction();
    
    return this;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

// Method to get category chain (breadcrumbs)
categorySchema.methods.getCategoryChain = async function() {
  const chain = [...this.ancestors];
  
  chain.push({
    categoryId: this._id,
    name: this.name,
    slug: this.slug,
    level: this.level
  });
  
  return chain;
};

/* ======================================================
   STATIC METHODS
====================================================== */

// Get category tree (nested structure)
categorySchema.statics.getTree = async function(options = {}) {
  const {
    includeInactive = false,
    maxDepth = 10,
    parentId = null
  } = options;

  const query = {};
  if (!includeInactive) {
    query.isActive = true;
  }
  
  if (parentId) {
    query.parentCategory = parentId;
  } else {
    query.parentCategory = null;
  }

  const buildTree = async (parentId, currentDepth = 0) => {
    if (currentDepth >= maxDepth) return [];

    const categories = await this.find({
      ...query,
      parentCategory: parentId
    })
    .select('name slug level isActive isFeatured image icon description attributes sortOrder productCount')
    .sort({ sortOrder: 1, name: 1 })
    .lean();

    const tree = [];

    for (const category of categories) {
      const children = await buildTree(category._id, currentDepth + 1);
      
      tree.push({
        ...category,
        children: children.length > 0 ? children : undefined
      });
    }

    return tree;
  };

  return await buildTree(parentId);
};

// Get flat list with hierarchy indicator
categorySchema.statics.getHierarchyList = async function() {
  const categories = await this.find({ isActive: true })
    .select('name slug level parentCategory')
    .sort({ level: 1, sortOrder: 1, name: 1 })
    .lean();

  return categories.map(cat => ({
    ...cat,
    displayName: '— '.repeat(cat.level) + cat.name
  }));
};

// Find by slug path (e.g., "electronics/mobile-phones/smartphones")
categorySchema.statics.findBySlugPath = async function(slugPath) {
  const slugs = slugPath.split('/');
  
  let currentCategory = null;
  for (const slug of slugs) {
    const query = { slug };
    if (currentCategory) {
      query.parentCategory = currentCategory._id;
    } else {
      query.parentCategory = null;
    }
    
    currentCategory = await this.findOne(query);
    if (!currentCategory) {
      return null;
    }
  }
  
  return currentCategory;
};

// Get all categories within a branch (including the branch root)
categorySchema.statics.getBranchCategories = async function(categoryId) {
  const category = await this.findById(categoryId);
  if (!category) return [];

  const branchCategories = [
    {
      _id: category._id,
      name: category.name,
      slug: category.slug,
      level: category.level,
      isBranchRoot: true
    }
  ];

  const getDescendants = async (parentId, level) => {
    const children = await this.find({ parentCategory: parentId })
      .select('name slug level')
      .lean();

    for (const child of children) {
      branchCategories.push({
        _id: child._id,
        name: child.name,
        slug: child.slug,
        level: child.level,
        parentId: parentId
      });
      
      await getDescendants(child._id, level + 1);
    }
  };

  await getDescendants(categoryId, category.level + 1);
  return branchCategories;
};

/* ======================================================
   HELPER FUNCTIONS
====================================================== */

// Helper function to update descendants' ancestors
const updateDescendantsAncestors = async (category, session = null) => {
  const children = await mongoose.models.Category.find({ 
    parentCategory: category._id 
  }).session(session || null);

  for (const child of children) {
    // Update child's ancestors
    child.ancestors = [
      ...category.ancestors,
      {
        categoryId: category._id,
        name: category.name,
        slug: category.slug,
        level: category.level
      }
    ];
    
    child.level = category.level + 1;
    
    // Save with session if provided
    if (session) {
      await child.save({ session });
    } else {
      await child.save();
    }
    
    // Recursively update grandchildren
    await updateDescendantsAncestors(child, session);
  }
};

/* ======================================================
   INDEXES
====================================================== */
categorySchema.index({ slug: 1 });
categorySchema.index({ parentCategory: 1, level: 1 });
categorySchema.index({ 'ancestors.categoryId': 1 });
categorySchema.index({ level: 1, sortOrder: 1 });
categorySchema.index({ isActive: 1, isFeatured: 1 });
categorySchema.index({ name: 'text', description: 'text' });

export const Category = mongoose.model('Category', categorySchema);