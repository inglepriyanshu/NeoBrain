const express = require('express');
const { body, validationResult } = require('express-validator');
const Notebook = require('../models/Notebook');
const Source = require('../models/Source');
const Chat = require('../models/Chat');
const auth = require('../middleware/auth');

const router = express.Router();

// Get all notebooks
router.get('/', auth, async (req, res) => {
  try {
    const notebooks = await Notebook.find({ ownerId: req.userId })
      .sort({ isDefault: -1, updatedAt: -1 });

    res.json({
      status: 'success',
      notebooks
    });

  } catch (error) {
    console.error('Get notebooks error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to get notebooks'
    });
  }
});

// Create notebook
router.post('/', [
  auth,
  body('title').trim().notEmpty().isLength({ max: 100 }),
  body('description').optional().trim().isLength({ max: 500 })
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        status: 'error',
        errors: errors.array()
      });
    }

    const { title, description } = req.body;

    const notebook = new Notebook({
      title,
      description: description || '',
      ownerId: req.userId
    });

    await notebook.save();

    res.status(201).json({
      status: 'success',
      message: 'Notebook created successfully',
      notebook
    });

  } catch (error) {
    console.error('Create notebook error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to create notebook'
    });
  }
});

module.exports = router;