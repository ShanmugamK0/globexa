// controllers/brandController.js
import { Brand } from '../models/brandModel.js';
import mongoose from 'mongoose';

// ========= HELPERS =========
const generateSlug = (name) =>
  name
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');

// ========= CREATE BRAND =========
export const createBrand = async (req, res) => {
  try {
    const {
      name,
      description,
      logo,
      bannerImage,
      website,
      countryOfOrigin,
      isFeatured,
      isActive,
      metaTitle,
      metaDescription,
      sortOrder
    } = req.body;

    if (!name || name.trim() === '') {
      return res.status(400).json({ success: false, message: 'Brand name is required' });
    }

    const existing = await Brand.findOne({
      name: { $regex: new RegExp(`^${name.trim()}$`, 'i') }
    });

    if (existing) {
      return res.status(400).json({ success: false, message: 'Brand already exists' });
    }

    const slug = generateSlug(name);
    if (await Brand.findOne({ slug })) {
      return res.status(400).json({ success: false, message: 'Brand slug already exists' });
    }

    const brand = await Brand.create({
      name: name.trim(),
      slug,
      description: description?.trim(),
      logo,
      bannerImage,
      website: website?.trim(),
      countryOfOrigin: countryOfOrigin?.trim(),
      isFeatured: isFeatured || false,
      isActive: isActive !== undefined ? isActive : true,
      metaTitle: metaTitle?.trim(),
      metaDescription: metaDescription?.trim(),
      sortOrder
    });

    res.status(201).json({
      success: true,
      message: 'Brand created successfully',
      data: brand
    });
  } catch (error) {
    console.error('Create Brand Error:', error);
    res.status(500).json({ success: false, message: 'Failed to create brand' });
  }
};

// ========= GET ALL BRANDS =========
export const getAllBrands = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      search = '',
      isActive,
      isFeatured,
      sortBy = 'createdAt',
      sortOrder = 'desc'
    } = req.query;

    const query = {};

    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { slug: { $regex: search, $options: 'i' } }
      ];
    }

    if (isActive !== undefined) query.isActive = isActive === 'true';
    if (isFeatured !== undefined) query.isFeatured = isFeatured === 'true';

    const brands = await Brand.find(query)
      .sort({ [sortBy]: sortOrder === 'desc' ? -1 : 1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .lean();

    const total = await Brand.countDocuments(query);

    res.status(200).json({
      success: true,
      data: brands,
      pagination: {
        total,
        page: Number(page),
        limit: Number(limit),
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get Brands Error:', error);
    res.status(500).json({ success: false, message: 'Failed to get brands' });
  }
};

// ========= GET BRAND BY ID =========
export const getBrandById = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid brand ID' });
    }

    const brand = await Brand.findById(req.params.id).lean();
    if (!brand) {
      return res.status(404).json({ success: false, message: 'Brand not found' });
    }

    res.json({ success: true, data: brand });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to get brand' });
  }
};

// ========= GET BRAND BY SLUG =========
export const getBrandBySlug = async (req, res) => {
  const brand = await Brand.findOne({ slug: req.params.slug }).lean();
  if (!brand) {
    return res.status(404).json({ success: false, message: 'Brand not found' });
  }
  res.json({ success: true, data: brand });
};

// ========= UPDATE BRAND =========
export const updateBrand = async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid brand ID' });
    }

    const brand = await Brand.findById(id);
    if (!brand) {
      return res.status(404).json({ success: false, message: 'Brand not found' });
    }

    if (updates.name && updates.name !== brand.name) {
      const slug = generateSlug(updates.name);
      if (await Brand.findOne({ slug, _id: { $ne: id } })) {
        return res.status(400).json({ success: false, message: 'Brand already exists' });
      }
      updates.slug = slug;
    }

    Object.assign(brand, updates);
    await brand.save();

    res.json({ success: true, message: 'Brand updated', data: brand });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to update brand' });
  }
};

// ========= DELETE BRAND =========
export const deleteBrand = async (req, res) => {
  try {
    const { method = 'soft' } = req.query;
    const brand = await Brand.findById(req.params.id);

    if (!brand) {
      return res.status(404).json({ success: false, message: 'Brand not found' });
    }

    if (method === 'hard') {
      await Brand.findByIdAndDelete(req.params.id);
      return res.json({ success: true, message: 'Brand deleted permanently' });
    }

    brand.isActive = false;
    await brand.save();

    res.json({ success: true, message: 'Brand deactivated', data: brand });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to delete brand' });
  }
};

// ========= FEATURED BRANDS =========
export const getFeaturedBrands = async (req, res) => {
  const brands = await Brand.find({ isFeatured: true, isActive: true })
    .limit(Number(req.query.limit || 10))
    .lean();

  res.json({ success: true, data: brands });
};

// ========= SEARCH BRANDS =========
export const searchBrands = async (req, res) => {
  const { q } = req.query;

  if (!q) {
    return res.status(400).json({ success: false, message: 'Search query required' });
  }

  const brands = await Brand.find({
    name: { $regex: q, $options: 'i' },
    isActive: true
  }).lean();

  res.json({ success: true, data: brands });
};
