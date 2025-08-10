const express = require('express');
const multer = require('multer');
const path = require('path');
const { body, validationResult } = require('express-validator');
const Source = require('../models/Source');
const Notebook = require('../models/Notebook');
const auth = require('../middleware/auth');
const documentProcessor = require('../services/documentProcessor');
const youtubeService = require('../services/youtubeService');

const router = express.Router();

// Configure multer
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, 'uploads/');
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const fileFilter = (req, file, cb) => {
  const allowedTypes = ['pdf', 'docx', 'txt'];
  const fileExt = path.extname(file.originalname).toLowerCase().substring(1);

  if (allowedTypes.includes(fileExt)) {
    cb(null, true);
  } else {
    cb(new Error('Invalid file type. Only PDF, DOCX, and TXT files are allowed.'), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 52428800 } // 50MB
});

// Get sources
router.get('/', auth, async (req, res) => {
  try {
    const { notebookId } = req.query;

    if (!notebookId) {
      return res.status(400).json({
        status: 'error',
        message: 'Notebook ID is required'
      });
    }

    const notebook = await Notebook.findOne({ 
      _id: notebookId, 
      ownerId: req.userId 
    });

    if (!notebook) {
      return res.status(404).json({
        status: 'error',
        message: 'Notebook not found'
      });
    }

    const sources = await Source.find({ notebookId }).sort({ createdAt: -1 });

    res.json({
      status: 'success',
      sources
    });

  } catch (error) {
    console.error('Get sources error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to get sources'
    });
  }
});

// Upload file
router.post('/file', [auth, upload.single('file')], async (req, res) => {
  try {
    const { notebookId } = req.body;

    if (!notebookId) {
      return res.status(400).json({
        status: 'error',
        message: 'Notebook ID is required'
      });
    }

    if (!req.file) {
      return res.status(400).json({
        status: 'error',
        message: 'No file uploaded'
      });
    }

    const notebook = await Notebook.findOne({ 
      _id: notebookId, 
      ownerId: req.userId 
    });

    if (!notebook) {
      return res.status(404).json({
        status: 'error',
        message: 'Notebook not found'
      });
    }

    const fileExt = path.extname(req.file.originalname).toLowerCase().substring(1);

    const source = new Source({
      notebookId,
      type: fileExt,
      title: req.file.originalname,
      originalName: req.file.originalname,
      filePath: req.file.path,
      fileSize: req.file.size,
      processingStatus: 'pending'
    });

    await source.save();

    // Process file asynchronously
    processFileAsync(source._id);

    res.status(201).json({
      status: 'success',
      message: 'File uploaded successfully, processing...',
      sourceId: source._id,
      source
    });

  } catch (error) {
    console.error('File upload error:', error);

    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        status: 'error',
        message: 'File exceeds 50MB limit'
      });
    }

    res.status(500).json({
      status: 'error',
      message: error.message || 'Failed to upload file'
    });
  }
});

// Add URL
router.post('/url', [
  auth,
  body('url').isURL(),
  body('notebookId').notEmpty()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        status: 'error',
        errors: errors.array()
      });
    }

    const { url, notebookId } = req.body;

    const notebook = await Notebook.findOne({ 
      _id: notebookId, 
      ownerId: req.userId 
    });

    if (!notebook) {
      return res.status(404).json({
        status: 'error',
        message: 'Notebook not found'
      });
    }

    const isYoutube = /^https?:\/\/(www\.)?(youtube\.com|youtu\.be)\/.+$/.test(url);
    const sourceType = isYoutube ? 'youtube' : 'web';

    const source = new Source({
      notebookId,
      type: sourceType,
      title: url,
      url,
      processingStatus: 'pending'
    });

    await source.save();

    // Process URL asynchronously
    processUrlAsync(source._id, url, sourceType);

    res.status(201).json({
      status: 'success',
      message: 'URL added successfully, processing...',
      sourceId: source._id,
      source
    });

  } catch (error) {
    console.error('URL add error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to add URL'
    });
  }
});

// Delete source
router.delete('/:id', auth, async (req, res) => {
  try {
    const source = await Source.findById(req.params.id);

    if (!source) {
      return res.status(404).json({
        status: 'error',
        message: 'Source not found'
      });
    }

    const notebook = await Notebook.findOne({ 
      _id: source.notebookId, 
      ownerId: req.userId 
    });

    if (!notebook) {
      return res.status(403).json({
        status: 'error',
        message: 'Access denied'
      });
    }

    if (source.filePath) {
      const fs = require('fs');
      try {
        fs.unlinkSync(source.filePath);
      } catch (err) {
        console.error('Error deleting file:', err);
      }
    }

    await source.deleteOne();

    res.json({
      status: 'success',
      message: 'Source deleted successfully'
    });

  } catch (error) {
    console.error('Delete source error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to delete source'
    });
  }
});

// Async processing functions
async function processFileAsync(sourceId) {
  try {
    const source = await Source.findById(sourceId);
    if (!source) return;

    source.processingStatus = 'processing';
    await source.save();

    const result = await documentProcessor.processFile(source.filePath, source.type);

    source.title = result.title || source.originalName;
    source.metadata = result.metadata;
    await source.addChunks(result.chunks);

  } catch (error) {
    console.error('File processing error:', error);
    const source = await Source.findById(sourceId);
    if (source) {
      await source.markAsFailed(error.message);
    }
  }
}

async function processUrlAsync(sourceId, url, type) {
  try {
    const source = await Source.findById(sourceId);
    if (!source) return;

    source.processingStatus = 'processing';
    await source.save();

    let result;
    if (type === 'youtube') {
      result = await youtubeService.processYouTubeVideo(url);
    } else {
      // Simple web scraping placeholder
      result = {
        title: 'Web Page',
        metadata: { wordCount: 0 },
        chunks: []
      };
    }

    source.title = result.title;
    source.metadata = result.metadata;
    await source.addChunks(result.chunks);

  } catch (error) {
    console.error('URL processing error:', error);
    const source = await Source.findById(sourceId);
    if (source) {
      await source.markAsFailed(error.message);
    }
  }
}

module.exports = router;