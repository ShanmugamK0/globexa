import mongoose from 'mongoose';

const taxSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true // GST 5%, GST 12%, GST 18%
  },

  rate: {
    type: Number,
    required: true,
    min: 0
  },

  cgst: {
    type: Number,
    required: true,
    min: 0
  },

  sgst: {
    type: Number,
    required: true,
    min: 0
  },

  igst: {
    type: Number,
    required: true,
    min: 0
  },

  isActive: {
    type: Boolean,
    default: true
  }
}, { timestamps: true });

export const Tax = mongoose.model('Tax', taxSchema);
