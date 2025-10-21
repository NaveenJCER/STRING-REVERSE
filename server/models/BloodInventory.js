const mongoose = require('mongoose');

const bloodInventorySchema = new mongoose.Schema({
  bloodType: {
    type: String,
    required: [true, 'Blood type is required'],
    enum: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']
  },
  quantity: {
    type: Number,
    required: [true, 'Quantity is required'],
    min: [0, 'Quantity cannot be negative']
  },
  unit: {
    type: String,
    enum: ['ml', 'units'],
    default: 'ml'
  },
  collectionDate: {
    type: Date,
    required: [true, 'Collection date is required'],
    default: Date.now
  },
  expiryDate: {
    type: Date,
    required: [true, 'Expiry date is required']
  },
  donorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Donor ID is required']
  },
  collectedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Collected by is required']
  },
  status: {
    type: String,
    enum: ['available', 'reserved', 'used', 'expired', 'discarded'],
    default: 'available'
  },
  location: {
    type: String,
    required: [true, 'Storage location is required']
  },
  notes: {
    type: String,
    maxlength: [500, 'Notes cannot exceed 500 characters']
  },
  testResults: {
    hiv: {
      type: String,
      enum: ['negative', 'positive', 'pending'],
      default: 'pending'
    },
    hepatitisB: {
      type: String,
      enum: ['negative', 'positive', 'pending'],
      default: 'pending'
    },
    hepatitisC: {
      type: String,
      enum: ['negative', 'positive', 'pending'],
      default: 'pending'
    },
    syphilis: {
      type: String,
      enum: ['negative', 'positive', 'pending'],
      default: 'pending'
    }
  },
  isTested: {
    type: Boolean,
    default: false
  },
  testedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  testedDate: {
    type: Date,
    default: null
  }
}, {
  timestamps: true
});

// Index for efficient queries
bloodInventorySchema.index({ bloodType: 1, status: 1 });
bloodInventorySchema.index({ expiryDate: 1 });
bloodInventorySchema.index({ collectionDate: 1 });

// Virtual for days until expiry
bloodInventorySchema.virtual('daysUntilExpiry').get(function() {
  const today = new Date();
  const expiry = new Date(this.expiryDate);
  const diffTime = expiry - today;
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  return diffDays;
});

// Method to check if blood is expired
bloodInventorySchema.methods.isExpired = function() {
  return new Date() > this.expiryDate;
};

// Method to check if blood is safe for use
bloodInventorySchema.methods.isSafeForUse = function() {
  return this.isTested && 
         this.testResults.hiv === 'negative' &&
         this.testResults.hepatitisB === 'negative' &&
         this.testResults.hepatitisC === 'negative' &&
         this.testResults.syphilis === 'negative' &&
         !this.isExpired();
};

module.exports = mongoose.model('BloodInventory', bloodInventorySchema);