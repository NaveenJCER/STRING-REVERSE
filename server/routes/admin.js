const express = require('express');
const { body, validationResult, query } = require('express-validator');
const User = require('../models/User');
const BloodInventory = require('../models/BloodInventory');
const BloodRequest = require('../models/BloodRequest');
const { auth, authorize } = require('../middleware/auth');

const router = express.Router();

// @route   GET /api/admin/dashboard
// @desc    Get admin dashboard statistics
// @access  Private (Admin)
router.get('/dashboard', auth, authorize('admin'), async (req, res) => {
  try {
    // User statistics
    const totalUsers = await User.countDocuments();
    const totalDonors = await User.countDocuments({ role: 'donor', isActive: true });
    const totalStaff = await User.countDocuments({ role: 'staff', isActive: true });
    const newUsersThisMonth = await User.countDocuments({
      createdAt: { $gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1) }
    });

    // Blood inventory statistics
    const totalBloodUnits = await BloodInventory.aggregate([
      { $match: { status: 'available' } },
      { $group: { _id: null, totalQuantity: { $sum: '$quantity' } } }
    ]);

    const bloodTypeDistribution = await BloodInventory.aggregate([
      { $match: { status: 'available' } },
      { $group: { _id: '$bloodType', totalQuantity: { $sum: '$quantity' }, count: { $sum: 1 } } },
      { $sort: { totalQuantity: -1 } }
    ]);

    // Blood request statistics
    const totalRequests = await BloodRequest.countDocuments();
    const pendingRequests = await BloodRequest.countDocuments({ status: 'pending' });
    const approvedRequests = await BloodRequest.countDocuments({ status: 'approved' });
    const fulfilledRequests = await BloodRequest.countDocuments({ status: 'fulfilled' });

    // Recent activity
    const recentDonations = await BloodInventory.find({ status: 'available' })
      .populate('donorId', 'name')
      .populate('collectedBy', 'name')
      .sort({ collectionDate: -1 })
      .limit(5);

    const recentRequests = await BloodRequest.find()
      .populate('requestedBy', 'name')
      .sort({ createdAt: -1 })
      .limit(5);

    // Expiring blood (within 7 days)
    const sevenDaysFromNow = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const expiringBlood = await BloodInventory.find({
      status: 'available',
      expiryDate: { $lte: sevenDaysFromNow }
    }).populate('donorId', 'name');

    // Monthly trends (last 6 months)
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

    const monthlyDonations = await BloodInventory.aggregate([
      { $match: { collectionDate: { $gte: sixMonthsAgo } } },
      {
        $group: {
          _id: {
            year: { $year: '$collectionDate' },
            month: { $month: '$collectionDate' }
          },
          count: { $sum: 1 },
          totalQuantity: { $sum: '$quantity' }
        }
      },
      { $sort: { '_id.year': 1, '_id.month': 1 } }
    ]);

    const monthlyRequests = await BloodRequest.aggregate([
      { $match: { createdAt: { $gte: sixMonthsAgo } } },
      {
        $group: {
          _id: {
            year: { $year: '$createdAt' },
            month: { $month: '$createdAt' }
          },
          count: { $sum: 1 }
        }
      },
      { $sort: { '_id.year': 1, '_id.month': 1 } }
    ]);

    res.json({
      users: {
        total: totalUsers,
        donors: totalDonors,
        staff: totalStaff,
        newThisMonth: newUsersThisMonth
      },
      bloodInventory: {
        totalUnits: totalBloodUnits[0]?.totalQuantity || 0,
        bloodTypeDistribution,
        expiringSoon: expiringBlood.length
      },
      bloodRequests: {
        total: totalRequests,
        pending: pendingRequests,
        approved: approvedRequests,
        fulfilled: fulfilledRequests
      },
      recentActivity: {
        donations: recentDonations,
        requests: recentRequests
      },
      trends: {
        monthlyDonations,
        monthlyRequests
      },
      alerts: {
        expiringBlood: expiringBlood.slice(0, 10), // Top 10 expiring
        urgentRequests: await BloodRequest.find({ 
          status: 'pending', 
          urgency: { $in: ['high', 'critical'] } 
        }).populate('requestedBy', 'name').limit(5)
      }
    });
  } catch (error) {
    console.error('Get dashboard error:', error);
    res.status(500).json({ message: 'Server error while fetching dashboard data' });
  }
});

// @route   GET /api/admin/users
// @desc    Get all users with filtering and pagination
// @access  Private (Admin)
router.get('/users', auth, authorize('admin'), [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
  query('role').optional().isIn(['admin', 'staff', 'donor']).withMessage('Invalid role'),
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
    const filter = {};
    
    if (req.query.role) {
      filter.role = req.query.role;
    }
    
    if (req.query.search) {
      filter.$or = [
        { name: { $regex: req.query.search, $options: 'i' } },
        { email: { $regex: req.query.search, $options: 'i' } },
        { phone: { $regex: req.query.search, $options: 'i' } }
      ];
    }

    const users = await User.find(filter)
      .select('-password')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await User.countDocuments(filter);

    res.json({
      users,
      pagination: {
        currentPage: page,
        totalPages: Math.ceil(total / limit),
        totalUsers: total,
        hasNext: page < Math.ceil(total / limit),
        hasPrev: page > 1
      }
    });
  } catch (error) {
    console.error('Get users error:', error);
    res.status(500).json({ message: 'Server error while fetching users' });
  }
});

// @route   POST /api/admin/users
// @desc    Create a new user (Admin/Staff)
// @access  Private (Admin)
router.post('/users', auth, authorize('admin'), [
  body('name').trim().isLength({ min: 2, max: 50 }).withMessage('Name must be between 2 and 50 characters'),
  body('email').isEmail().normalizeEmail().withMessage('Please provide a valid email'),
  body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
  body('phone').matches(/^[\+]?[1-9][\d]{0,15}$/).withMessage('Please provide a valid phone number'),
  body('role').isIn(['admin', 'staff', 'donor']).withMessage('Invalid role'),
  body('bloodType').optional().isIn(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']).withMessage('Invalid blood type'),
  body('dateOfBirth').isISO8601().withMessage('Please provide a valid date of birth')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ 
        message: 'Validation failed', 
        errors: errors.array() 
      });
    }

    const { name, email, password, phone, role, bloodType, dateOfBirth, address } = req.body;

    // Check if user already exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ message: 'User already exists with this email' });
    }

    // Create new user
    const user = new User({
      name,
      email,
      password,
      phone,
      role,
      bloodType,
      dateOfBirth,
      address
    });

    await user.save();

    res.status(201).json({
      message: 'User created successfully',
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        bloodType: user.bloodType,
        isActive: user.isActive
      }
    });
  } catch (error) {
    console.error('Create user error:', error);
    res.status(500).json({ message: 'Server error while creating user' });
  }
});

// @route   PUT /api/admin/users/:id
// @desc    Update user information
// @access  Private (Admin)
router.put('/users/:id', auth, authorize('admin'), [
  body('name').optional().trim().isLength({ min: 2, max: 50 }).withMessage('Name must be between 2 and 50 characters'),
  body('phone').optional().matches(/^[\+]?[1-9][\d]{0,15}$/).withMessage('Please provide a valid phone number'),
  body('role').optional().isIn(['admin', 'staff', 'donor']).withMessage('Invalid role'),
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

    const user = await User.findById(req.params.id);
    
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const updateData = req.body;
    delete updateData.password; // Prevent password updates through this route
    delete updateData.email; // Prevent email updates through this route

    const updatedUser = await User.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true, runValidators: true }
    ).select('-password');

    res.json({
      message: 'User updated successfully',
      user: updatedUser
    });
  } catch (error) {
    console.error('Update user error:', error);
    res.status(500).json({ message: 'Server error while updating user' });
  }
});

// @route   DELETE /api/admin/users/:id
// @desc    Deactivate user account
// @access  Private (Admin)
router.delete('/users/:id', auth, authorize('admin'), async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Prevent admin from deactivating themselves
    if (user._id.toString() === req.user._id.toString()) {
      return res.status(400).json({ message: 'Cannot deactivate your own account' });
    }

    // Soft delete - deactivate account
    user.isActive = false;
    await user.save();

    res.json({ message: 'User account deactivated successfully' });
  } catch (error) {
    console.error('Deactivate user error:', error);
    res.status(500).json({ message: 'Server error while deactivating user' });
  }
});

// @route   GET /api/admin/reports/blood-usage
// @desc    Get blood usage report
// @access  Private (Admin)
router.get('/reports/blood-usage', auth, authorize('admin'), [
  query('startDate').optional().isISO8601().withMessage('Start date must be valid'),
  query('endDate').optional().isISO8601().withMessage('End date must be valid'),
  query('bloodType').optional().isIn(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']).withMessage('Invalid blood type')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ 
        message: 'Validation failed', 
        errors: errors.array() 
      });
    }

    const startDate = req.query.startDate ? new Date(req.query.startDate) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const endDate = req.query.endDate ? new Date(req.query.endDate) : new Date();

    // Build filter
    const filter = {
      collectionDate: { $gte: startDate, $lte: endDate }
    };

    if (req.query.bloodType) {
      filter.bloodType = req.query.bloodType;
    }

    // Blood collection statistics
    const collectionStats = await BloodInventory.aggregate([
      { $match: filter },
      {
        $group: {
          _id: {
            bloodType: '$bloodType',
            status: '$status'
          },
          totalQuantity: { $sum: '$quantity' },
          count: { $sum: 1 }
        }
      },
      { $sort: { '_id.bloodType': 1, '_id.status': 1 } }
    ]);

    // Daily collection trends
    const dailyTrends = await BloodInventory.aggregate([
      { $match: filter },
      {
        $group: {
          _id: {
            date: { $dateToString: { format: '%Y-%m-%d', date: '$collectionDate' } },
            bloodType: '$bloodType'
          },
          totalQuantity: { $sum: '$quantity' },
          count: { $sum: 1 }
        }
      },
      { $sort: { '_id.date': 1 } }
    ]);

    // Blood request statistics
    const requestStats = await BloodRequest.aggregate([
      { 
        $match: { 
          createdAt: { $gte: startDate, $lte: endDate },
          ...(req.query.bloodType && { bloodType: req.query.bloodType })
        } 
      },
      {
        $group: {
          _id: {
            bloodType: '$bloodType',
            status: '$status'
          },
          totalQuantity: { $sum: '$quantity' },
          count: { $sum: 1 }
        }
      },
      { $sort: { '_id.bloodType': 1, '_id.status': 1 } }
    ]);

    res.json({
      period: {
        startDate,
        endDate
      },
      collectionStats,
      dailyTrends,
      requestStats
    });
  } catch (error) {
    console.error('Get blood usage report error:', error);
    res.status(500).json({ message: 'Server error while generating blood usage report' });
  }
});

module.exports = router;