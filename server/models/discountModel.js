import mongoose from 'mongoose';

const discountSchema = new mongoose.Schema({
  name: String,

  type: {
    type: String,
    enum: ['percentage', 'fixed'],
    required: true
  },

  value: {
    type: Number,
    required: true,
    min: 0
  },

  startDate: Date,
  endDate: Date,

  isActive: {
    type: Boolean,
    default: true
  }
}, { timestamps: true });

export const Discount = mongoose.model('Discount', discountSchema);
