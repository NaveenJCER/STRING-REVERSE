const express = require('express');
const { body, validationResult, query } = require('express-validator');
const User = require('../models/User');
const BloodInventory = require('../models/BloodInventory');
const { auth, authorize } = require('../middleware/auth');

const router = express.Router();

// @route   GET /api/donors
// @desc    Get all donors with filtering and pagination
// @access  Private (Admin/Staff)
router.get('/', auth, authorize('admin', 'staff'), [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
  query('bloodType').optional().isIn(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']).withMessage('Invalid blood type'),
  query('search').optional().isLength({ min: 1, max: 100 }).withMessage('Search term must be between 1 and 100 characters')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ 
        message: 'Validation failed', 
        errors: errors.array() 
      });
    }

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    // Build filter object
    const filter = { role: 'donor' };
    
    if (req.query.bloodType) {
      filter.bloodType = req.query.bloodType;
    }
    
    if (req.query.search) {
      filter.$or = [
        { name: { $regex: req.query.search, $options: 'i' } },
        { email: { $regex: req.query.search, $options: 'i' } },
        { phone: { $regex: req.query.search, $options: 'i' } }
      ];
    }

    const donors = await User.find(filter)
      .select('-password')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await User.countDocuments(filter);

    res.json({
      donors,
      pagination: {
        currentPage: page,
        totalPages: Math.ceil(total / limit),
        totalDonors: total,
        hasNext: page < Math.ceil(total / limit),
        hasPrev: page > 1
      }
    });
  } catch (error) {
    console.error('Get donors error:', error);
    res.status(500).json({ message: 'Server error while fetching donors' });
  }
});

// @route   GET /api/donors/:id
// @desc    Get donor by ID
// @access  Private (Admin/Staff)
router.get('/:id', auth, authorize('admin', 'staff'), async (req, res) => {
  try {
    const donor = await User.findById(req.params.id).select('-password');
    
    if (!donor || donor.role !== 'donor') {
      return res.status(404).json({ message: 'Donor not found' });
    }

    // Get donation history
    const donations = await BloodInventory.find({ donorId: donor._id })
      .populate('collectedBy', 'name email')
      .sort({ collectionDate: -1 });

    res.json({
      donor,
      donations
    });
  } catch (error) {
    console.error('Get donor error:', error);
    res.status(500).json({ message: 'Server error while fetching donor' });
  }
});

// @route   PUT /api/donors/:id
// @desc    Update donor information
// @access  Private (Admin/Staff)
router.put('/:id', auth, authorize('admin', 'staff'), [
  body('name').optional().trim().isLength({ min: 2, max: 50 }).withMessage('Name must be between 2 and 50 characters'),
  body('phone').optional().matches(/^[\+]?[1-9][\d]{0,15}$/).withMessage('Please provide a valid phone number'),
  body('bloodType').optional().isIn(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']).withMessage('Invalid blood type'),
  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ 
        message: 'Validation failed', 
        errors: errors.array() 
      });
    }

    const donor = await User.findById(req.params.id);
    
    if (!donor || donor.role !== 'donor') {
      return res.status(404).json({ message: 'Donor not found' });
    }

    const updateData = req.body;
    delete updateData.password; // Prevent password updates through this route
    delete updateData.email; // Prevent email updates through this route

    const updatedDonor = await User.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true, runValidators: true }
    ).select('-password');

    res.json({
      message: 'Donor updated successfully',
      donor: updatedDonor
    });
  } catch (error) {
    console.error('Update donor error:', error);
    res.status(500).json({ message: 'Server error while updating donor' });
  }
});

// @route   DELETE /api/donors/:id
// @desc    Deactivate donor account
// @access  Private (Admin)
router.delete('/:id', auth, authorize('admin'), async (req, res) => {
  try {
    const donor = await User.findById(req.params.id);
    
    if (!donor || donor.role !== 'donor') {
      return res.status(404).json({ message: 'Donor not found' });
    }

    // Soft delete - deactivate account
    donor.isActive = false;
    await donor.save();

    res.json({ message: 'Donor account deactivated successfully' });
  } catch (error) {
    console.error('Deactivate donor error:', error);
    res.status(500).json({ message: 'Server error while deactivating donor' });
  }
});

// @route   GET /api/donors/:id/donations
// @desc    Get donor's donation history
// @access  Private (Admin/Staff)
router.get('/:id/donations', auth, authorize('admin', 'staff'), async (req, res) => {
  try {
    const donor = await User.findById(req.params.id);
    
    if (!donor || donor.role !== 'donor') {
      return res.status(404).json({ message: 'Donor not found' });
    }

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const donations = await BloodInventory.find({ donorId: donor._id })
      .populate('collectedBy', 'name email')
      .populate('testedBy', 'name email')
      .sort({ collectionDate: -1 })
      .skip(skip)
      .limit(limit);

    const total = await BloodInventory.countDocuments({ donorId: donor._id });

    res.json({
      donations,
      pagination: {
        currentPage: page,
        totalPages: Math.ceil(total / limit),
        totalDonations: total,
        hasNext: page < Math.ceil(total / limit),
        hasPrev: page > 1
      }
    });
  } catch (error) {
    console.error('Get donor donations error:', error);
    res.status(500).json({ message: 'Server error while fetching donations' });
  }
});

// @route   GET /api/donors/stats/overview
// @desc    Get donor statistics overview
// @access  Private (Admin/Staff)
router.get('/stats/overview', auth, authorize('admin', 'staff'), async (req, res) => {
  try {
    const totalDonors = await User.countDocuments({ role: 'donor', isActive: true });
    const newDonorsThisMonth = await User.countDocuments({
      role: 'donor',
      isActive: true,
      createdAt: { $gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1) }
    });

    // Blood type distribution
    const bloodTypeStats = await User.aggregate([
      { $match: { role: 'donor', isActive: true, bloodType: { $exists: true } } },
      { $group: { _id: '$bloodType', count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    ]);

    // Recent donations
    const recentDonations = await BloodInventory.countDocuments({
      collectionDate: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) }
    });

    res.json({
      totalDonors,
      newDonorsThisMonth,
      bloodTypeStats,
      recentDonations
    });
  } catch (error) {
    console.error('Get donor stats error:', error);
    res.status(500).json({ message: 'Server error while fetching donor statistics' });
  }
});

module.exports = router;