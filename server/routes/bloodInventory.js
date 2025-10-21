const express = require('express');
const { body, validationResult, query } = require('express-validator');
const BloodInventory = require('../models/BloodInventory');
const User = require('../models/User');
const { auth, authorize } = require('../middleware/auth');

const router = express.Router();

// @route   GET /api/blood-inventory
// @desc    Get blood inventory with filtering and pagination
// @access  Private (Admin/Staff)
router.get('/', auth, authorize('admin', 'staff'), [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
  query('bloodType').optional().isIn(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']).withMessage('Invalid blood type'),
  query('status').optional().isIn(['available', 'reserved', 'used', 'expired', 'discarded']).withMessage('Invalid status')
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
    
    if (req.query.bloodType) {
      filter.bloodType = req.query.bloodType;
    }
    
    if (req.query.status) {
      filter.status = req.query.status;
    }

    const inventory = await BloodInventory.find(filter)
      .populate('donorId', 'name email bloodType')
      .populate('collectedBy', 'name email')
      .populate('testedBy', 'name email')
      .sort({ collectionDate: -1 })
      .skip(skip)
      .limit(limit);

    const total = await BloodInventory.countDocuments(filter);

    res.json({
      inventory,
      pagination: {
        currentPage: page,
        totalPages: Math.ceil(total / limit),
        totalItems: total,
        hasNext: page < Math.ceil(total / limit),
        hasPrev: page > 1
      }
    });
  } catch (error) {
    console.error('Get inventory error:', error);
    res.status(500).json({ message: 'Server error while fetching inventory' });
  }
});

// @route   POST /api/blood-inventory
// @desc    Add new blood to inventory
// @access  Private (Admin/Staff)
router.post('/', auth, authorize('admin', 'staff'), [
  body('bloodType').isIn(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']).withMessage('Invalid blood type'),
  body('quantity').isNumeric().isFloat({ min: 0.1 }).withMessage('Quantity must be a positive number'),
  body('unit').optional().isIn(['ml', 'units']).withMessage('Unit must be ml or units'),
  body('donorId').isMongoId().withMessage('Valid donor ID is required'),
  body('expiryDate').isISO8601().withMessage('Valid expiry date is required'),
  body('location').trim().notEmpty().withMessage('Storage location is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ 
        message: 'Validation failed', 
        errors: errors.array() 
      });
    }

    const { bloodType, quantity, unit, donorId, expiryDate, location, notes } = req.body;

    // Verify donor exists
    const donor = await User.findById(donorId);
    if (!donor || donor.role !== 'donor') {
      return res.status(400).json({ message: 'Invalid donor ID' });
    }

    // Create new inventory entry
    const inventoryItem = new BloodInventory({
      bloodType,
      quantity,
      unit: unit || 'ml',
      donorId,
      collectedBy: req.user._id,
      expiryDate: new Date(expiryDate),
      location,
      notes
    });

    await inventoryItem.save();

    // Populate the response
    await inventoryItem.populate([
      { path: 'donorId', select: 'name email bloodType' },
      { path: 'collectedBy', select: 'name email' }
    ]);

    res.status(201).json({
      message: 'Blood added to inventory successfully',
      inventory: inventoryItem
    });
  } catch (error) {
    console.error('Add inventory error:', error);
    res.status(500).json({ message: 'Server error while adding to inventory' });
  }
});

// @route   PUT /api/blood-inventory/:id/test-results
// @desc    Update test results for blood inventory
// @access  Private (Admin/Staff)
router.put('/:id/test-results', auth, authorize('admin', 'staff'), [
  body('hiv').optional().isIn(['negative', 'positive', 'pending']).withMessage('Invalid HIV test result'),
  body('hepatitisB').optional().isIn(['negative', 'positive', 'pending']).withMessage('Invalid Hepatitis B test result'),
  body('hepatitisC').optional().isIn(['negative', 'positive', 'pending']).withMessage('Invalid Hepatitis C test result'),
  body('syphilis').optional().isIn(['negative', 'positive', 'pending']).withMessage('Invalid Syphilis test result')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ 
        message: 'Validation failed', 
        errors: errors.array() 
      });
    }

    const inventoryItem = await BloodInventory.findById(req.params.id);
    
    if (!inventoryItem) {
      return res.status(404).json({ message: 'Inventory item not found' });
    }

    const { hiv, hepatitisB, hepatitisC, syphilis } = req.body;

    // Update test results
    if (hiv) inventoryItem.testResults.hiv = hiv;
    if (hepatitisB) inventoryItem.testResults.hepatitisB = hepatitisB;
    if (hepatitisC) inventoryItem.testResults.hepatitisC = hepatitisC;
    if (syphilis) inventoryItem.testResults.syphilis = syphilis;

    // Mark as tested if all results are available
    const allResults = [hiv, hepatitisB, hepatitisC, syphilis].filter(Boolean);
    if (allResults.length > 0) {
      inventoryItem.isTested = true;
      inventoryItem.testedBy = req.user._id;
      inventoryItem.testedDate = new Date();
    }

    await inventoryItem.save();

    res.json({
      message: 'Test results updated successfully',
      inventory: inventoryItem
    });
  } catch (error) {
    console.error('Update test results error:', error);
    res.status(500).json({ message: 'Server error while updating test results' });
  }
});

// @route   PUT /api/blood-inventory/:id/status
// @desc    Update blood inventory status
// @access  Private (Admin/Staff)
router.put('/:id/status', auth, authorize('admin', 'staff'), [
  body('status').isIn(['available', 'reserved', 'used', 'expired', 'discarded']).withMessage('Invalid status')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ 
        message: 'Validation failed', 
        errors: errors.array() 
      });
    }

    const inventoryItem = await BloodInventory.findById(req.params.id);
    
    if (!inventoryItem) {
      return res.status(404).json({ message: 'Inventory item not found' });
    }

    inventoryItem.status = req.body.status;
    await inventoryItem.save();

    res.json({
      message: 'Status updated successfully',
      inventory: inventoryItem
    });
  } catch (error) {
    console.error('Update status error:', error);
    res.status(500).json({ message: 'Server error while updating status' });
  }
});

// @route   GET /api/blood-inventory/stats/overview
// @desc    Get blood inventory statistics
// @access  Private (Admin/Staff)
router.get('/stats/overview', auth, authorize('admin', 'staff'), async (req, res) => {
  try {
    // Total inventory by blood type
    const bloodTypeStats = await BloodInventory.aggregate([
      { $match: { status: 'available' } },
      { $group: { _id: '$bloodType', totalQuantity: { $sum: '$quantity' }, count: { $sum: 1 } } },
      { $sort: { totalQuantity: -1 } }
    ]);

    // Status distribution
    const statusStats = await BloodInventory.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    ]);

    // Expiring soon (within 7 days)
    const sevenDaysFromNow = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const expiringSoon = await BloodInventory.countDocuments({
      status: 'available',
      expiryDate: { $lte: sevenDaysFromNow }
    });

    // Total available blood
    const totalAvailable = await BloodInventory.aggregate([
      { $match: { status: 'available' } },
      { $group: { _id: null, totalQuantity: { $sum: '$quantity' } } }
    ]);

    res.json({
      bloodTypeStats,
      statusStats,
      expiringSoon,
      totalAvailable: totalAvailable[0]?.totalQuantity || 0
    });
  } catch (error) {
    console.error('Get inventory stats error:', error);
    res.status(500).json({ message: 'Server error while fetching inventory statistics' });
  }
});

// @route   DELETE /api/blood-inventory/:id
// @desc    Remove blood from inventory
// @access  Private (Admin)
router.delete('/:id', auth, authorize('admin'), async (req, res) => {
  try {
    const inventoryItem = await BloodInventory.findById(req.params.id);
    
    if (!inventoryItem) {
      return res.status(404).json({ message: 'Inventory item not found' });
    }

    await BloodInventory.findByIdAndDelete(req.params.id);

    res.json({ message: 'Blood removed from inventory successfully' });
  } catch (error) {
    console.error('Delete inventory error:', error);
    res.status(500).json({ message: 'Server error while removing from inventory' });
  }
});

module.exports = router;