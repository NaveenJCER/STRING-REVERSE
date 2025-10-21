const mongoose = require('mongoose');

const bloodRequestSchema = new mongoose.Schema({
  patientName: {
    type: String,
    required: [true, 'Patient name is required'],
    trim: true,
    maxlength: [100, 'Patient name cannot exceed 100 characters']
  },
  patientId: {
    type: String,
    required: [true, 'Patient ID is required'],
    trim: true
  },
  bloodType: {
    type: String,
    required: [true, 'Blood type is required'],
    enum: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']
  },
  quantity: {
    type: Number,
    required: [true, 'Quantity is required'],
    min: [1, 'Quantity must be at least 1']
  },
  unit: {
    type: String,
    enum: ['ml', 'units'],
    default: 'ml'
  },
  urgency: {
    type: String,
    enum: ['low', 'medium', 'high', 'critical'],
    default: 'medium'
  },
  hospitalName: {
    type: String,
    required: [true, 'Hospital name is required'],
    trim: true
  },
  hospitalAddress: {
    type: String,
    required: [true, 'Hospital address is required'],
    trim: true
  },
  doctorName: {
    type: String,
    required: [true, 'Doctor name is required'],
    trim: true
  },
  doctorContact: {
    type: String,
    required: [true, 'Doctor contact is required'],
    match: [/^[\+]?[1-9][\d]{0,15}$/, 'Please enter a valid contact number']
  },
  reason: {
    type: String,
    required: [true, 'Reason for blood request is required'],
    trim: true,
    maxlength: [500, 'Reason cannot exceed 500 characters']
  },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'fulfilled', 'cancelled'],
    default: 'pending'
  },
  requestedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Requested by is required']
  },
  approvedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  approvedDate: {
    type: Date,
    default: null
  },
  fulfilledDate: {
    type: Date,
    default: null
  },
  assignedInventory: [{
    inventoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BloodInventory'
    },
    quantity: Number
  }],
  notes: {
    type: String,
    maxlength: [500, 'Notes cannot exceed 500 characters']
  },
  rejectionReason: {
    type: String,
    maxlength: [500, 'Rejection reason cannot exceed 500 characters']
  }
}, {
  timestamps: true
});

// Index for efficient queries
bloodRequestSchema.index({ status: 1, urgency: 1 });
bloodRequestSchema.index({ bloodType: 1, status: 1 });
bloodRequestSchema.index({ requestedBy: 1 });
bloodRequestSchema.index({ createdAt: -1 });

// Virtual for days since request
bloodRequestSchema.virtual('daysSinceRequest').get(function() {
  const today = new Date();
  const requestDate = new Date(this.createdAt);
  const diffTime = today - requestDate;
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  return diffDays;
});

// Method to check if request is urgent
bloodRequestSchema.methods.isUrgent = function() {
  return this.urgency === 'high' || this.urgency === 'critical';
};

// Method to check if request is overdue
bloodRequestSchema.methods.isOverdue = function() {
  const daysSinceRequest = this.daysSinceRequest;
  const urgencyDays = {
    'low': 7,
    'medium': 3,
    'high': 1,
    'critical': 0
  };
  return daysSinceRequest > urgencyDays[this.urgency];
};

module.exports = mongoose.model('BloodRequest', bloodRequestSchema);