const express = require('express');
const { body, validationResult, query } = require('express-validator');
const BloodRequest = require('../models/BloodRequest');
const BloodInventory = require('../models/BloodInventory');
const { auth, authorize } = require('../middleware/auth');

const router = express.Router();

// @route   GET /api/blood-requests
// @desc    Get blood requests with filtering and pagination
// @access  Private (Admin/Staff)
router.get('/', auth, authorize('admin', 'staff'), [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
  query('status').optional().isIn(['pending', 'approved', 'rejected', 'fulfilled', 'cancelled']).withMessage('Invalid status'),
  query('urgency').optional().isIn(['low', 'medium', 'high', 'critical']).withMessage('Invalid urgency level'),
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

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    // Build filter object
    const filter = {};
    
    if (req.query.status) {
      filter.status = req.query.status;
    }
    
    if (req.query.urgency) {
      filter.urgency = req.query.urgency;
    }
    
    if (req.query.bloodType) {
      filter.bloodType = req.query.bloodType;
    }

    const requests = await BloodRequest.find(filter)
      .populate('requestedBy', 'name email phone')
      .populate('approvedBy', 'name email')
      .populate('assignedInventory.inventoryId')
      .sort({ urgency: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await BloodRequest.countDocuments(filter);

    res.json({
      requests,
      pagination: {
        currentPage: page,
        totalPages: Math.ceil(total / limit),
        totalRequests: total,
        hasNext: page < Math.ceil(total / limit),
        hasPrev: page > 1
      }
    });
  } catch (error) {
    console.error('Get blood requests error:', error);
    res.status(500).json({ message: 'Server error while fetching blood requests' });
  }
});

// @route   POST /api/blood-requests
// @desc    Create a new blood request
// @access  Private (All authenticated users)
router.post('/', auth, [
  body('patientName').trim().isLength({ min: 2, max: 100 }).withMessage('Patient name must be between 2 and 100 characters'),
  body('patientId').trim().notEmpty().withMessage('Patient ID is required'),
  body('bloodType').isIn(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']).withMessage('Invalid blood type'),
  body('quantity').isNumeric().isFloat({ min: 1 }).withMessage('Quantity must be at least 1'),
  body('unit').optional().isIn(['ml', 'units']).withMessage('Unit must be ml or units'),
  body('urgency').optional().isIn(['low', 'medium', 'high', 'critical']).withMessage('Invalid urgency level'),
  body('hospitalName').trim().notEmpty().withMessage('Hospital name is required'),
  body('hospitalAddress').trim().notEmpty().withMessage('Hospital address is required'),
  body('doctorName').trim().notEmpty().withMessage('Doctor name is required'),
  body('doctorContact').matches(/^[\+]?[1-9][\d]{0,15}$/).withMessage('Please provide a valid doctor contact number'),
  body('reason').trim().isLength({ min: 10, max: 500 }).withMessage('Reason must be between 10 and 500 characters')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ 
        message: 'Validation failed', 
        errors: errors.array() 
      });
    }

    const {
      patientName,
      patientId,
      bloodType,
      quantity,
      unit,
      urgency,
      hospitalName,
      hospitalAddress,
      doctorName,
      doctorContact,
      reason,
      notes
    } = req.body;

    const bloodRequest = new BloodRequest({
      patientName,
      patientId,
      bloodType,
      quantity,
      unit: unit || 'ml',
      urgency: urgency || 'medium',
      hospitalName,
      hospitalAddress,
      doctorName,
      doctorContact,
      reason,
      notes,
      requestedBy: req.user._id
    });

    await bloodRequest.save();

    await bloodRequest.populate('requestedBy', 'name email phone');

    res.status(201).json({
      message: 'Blood request created successfully',
      request: bloodRequest
    });
  } catch (error) {
    console.error('Create blood request error:', error);
    res.status(500).json({ message: 'Server error while creating blood request' });
  }
});

// @route   PUT /api/blood-requests/:id/approve
// @desc    Approve a blood request
// @access  Private (Admin/Staff)
router.put('/:id/approve', auth, authorize('admin', 'staff'), [
  body('assignedInventory').optional().isArray().withMessage('Assigned inventory must be an array'),
  body('notes').optional().isLength({ max: 500 }).withMessage('Notes cannot exceed 500 characters')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ 
        message: 'Validation failed', 
        errors: errors.array() 
      });
    }

    const bloodRequest = await BloodRequest.findById(req.params.id);
    
    if (!bloodRequest) {
      return res.status(404).json({ message: 'Blood request not found' });
    }

    if (bloodRequest.status !== 'pending') {
      return res.status(400).json({ message: 'Only pending requests can be approved' });
    }

    // Check if there's enough blood in inventory
    const availableBlood = await BloodInventory.find({
      bloodType: bloodRequest.bloodType,
      status: 'available'
    });

    const totalAvailable = availableBlood.reduce((sum, item) => sum + item.quantity, 0);
    
    if (totalAvailable < bloodRequest.quantity) {
      return res.status(400).json({ 
        message: 'Insufficient blood available in inventory',
        available: totalAvailable,
        required: bloodRequest.quantity
      });
    }

    // Update request status
    bloodRequest.status = 'approved';
    bloodRequest.approvedBy = req.user._id;
    bloodRequest.approvedDate = new Date();
    bloodRequest.notes = req.body.notes || bloodRequest.notes;

    // Assign inventory if provided
    if (req.body.assignedInventory && req.body.assignedInventory.length > 0) {
      bloodRequest.assignedInventory = req.body.assignedInventory;
      
      // Update inventory status to reserved
      for (const assignment of req.body.assignedInventory) {
        await BloodInventory.findByIdAndUpdate(assignment.inventoryId, {
          status: 'reserved'
        });
      }
    }

    await bloodRequest.save();

    await bloodRequest.populate([
      { path: 'requestedBy', select: 'name email phone' },
      { path: 'approvedBy', select: 'name email' },
      { path: 'assignedInventory.inventoryId' }
    ]);

    res.json({
      message: 'Blood request approved successfully',
      request: bloodRequest
    });
  } catch (error) {
    console.error('Approve blood request error:', error);
    res.status(500).json({ message: 'Server error while approving blood request' });
  }
});

// @route   PUT /api/blood-requests/:id/reject
// @desc    Reject a blood request
// @access  Private (Admin/Staff)
router.put('/:id/reject', auth, authorize('admin', 'staff'), [
  body('rejectionReason').trim().isLength({ min: 10, max: 500 }).withMessage('Rejection reason must be between 10 and 500 characters')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ 
        message: 'Validation failed', 
        errors: errors.array() 
      });
    }

    const bloodRequest = await BloodRequest.findById(req.params.id);
    
    if (!bloodRequest) {
      return res.status(404).json({ message: 'Blood request not found' });
    }

    if (bloodRequest.status !== 'pending') {
      return res.status(400).json({ message: 'Only pending requests can be rejected' });
    }

    bloodRequest.status = 'rejected';
    bloodRequest.approvedBy = req.user._id;
    bloodRequest.approvedDate = new Date();
    bloodRequest.rejectionReason = req.body.rejectionReason;

    await bloodRequest.save();

    res.json({
      message: 'Blood request rejected successfully',
      request: bloodRequest
    });
  } catch (error) {
    console.error('Reject blood request error:', error);
    res.status(500).json({ message: 'Server error while rejecting blood request' });
  }
});

// @route   PUT /api/blood-requests/:id/fulfill
// @desc    Mark blood request as fulfilled
// @access  Private (Admin/Staff)
router.put('/:id/fulfill', auth, authorize('admin', 'staff'), async (req, res) => {
  try {
    const bloodRequest = await BloodRequest.findById(req.params.id);
    
    if (!bloodRequest) {
      return res.status(404).json({ message: 'Blood request not found' });
    }

    if (bloodRequest.status !== 'approved') {
      return res.status(400).json({ message: 'Only approved requests can be fulfilled' });
    }

    // Update inventory status to used
    for (const assignment of bloodRequest.assignedInventory) {
      await BloodInventory.findByIdAndUpdate(assignment.inventoryId, {
        status: 'used'
      });
    }

    bloodRequest.status = 'fulfilled';
    bloodRequest.fulfilledDate = new Date();

    await bloodRequest.save();

    res.json({
      message: 'Blood request marked as fulfilled successfully',
      request: bloodRequest
    });
  } catch (error) {
    console.error('Fulfill blood request error:', error);
    res.status(500).json({ message: 'Server error while fulfilling blood request' });
  }
});

// @route   GET /api/blood-requests/stats/overview
// @desc    Get blood request statistics
// @access  Private (Admin/Staff)
router.get('/stats/overview', auth, authorize('admin', 'staff'), async (req, res) => {
  try {
    // Status distribution
    const statusStats = await BloodRequest.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    ]);

    // Urgency distribution
    const urgencyStats = await BloodRequest.aggregate([
      { $group: { _id: '$urgency', count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    ]);

    // Blood type distribution
    const bloodTypeStats = await BloodRequest.aggregate([
      { $group: { _id: '$bloodType', count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    ]);

    // Recent requests (last 30 days)
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const recentRequests = await BloodRequest.countDocuments({
      createdAt: { $gte: thirtyDaysAgo }
    });

    // Pending requests
    const pendingRequests = await BloodRequest.countDocuments({ status: 'pending' });

    res.json({
      statusStats,
      urgencyStats,
      bloodTypeStats,
      recentRequests,
      pendingRequests
    });
  } catch (error) {
    console.error('Get blood request stats error:', error);
    res.status(500).json({ message: 'Server error while fetching blood request statistics' });
  }
});

// @route   GET /api/blood-requests/:id
// @desc    Get blood request by ID
// @access  Private (Admin/Staff)
router.get('/:id', auth, authorize('admin', 'staff'), async (req, res) => {
  try {
    const bloodRequest = await BloodRequest.findById(req.params.id)
      .populate('requestedBy', 'name email phone')
      .populate('approvedBy', 'name email')
      .populate('assignedInventory.inventoryId');
    
    if (!bloodRequest) {
      return res.status(404).json({ message: 'Blood request not found' });
    }

    res.json({ request: bloodRequest });
  } catch (error) {
    console.error('Get blood request error:', error);
    res.status(500).json({ message: 'Server error while fetching blood request' });
  }
});

module.exports = router;