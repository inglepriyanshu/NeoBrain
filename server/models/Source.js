const mongoose = require('mongoose');

const chunkSchema = new mongoose.Schema({
  text: {
    type: String,
    required: true
  },
  embedding: {
    type: [Number],
    default: []
  },
  startIndex: {
    type: Number,
    default: 0
  },
  endIndex: {
    type: Number,
    default: 0
  },
  pageNumber: {
    type: Number,
    default: null
  },
  timestamp: {
    type: String,
    default: null
  }
});

const sourceSchema = new mongoose.Schema({
  notebookId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Notebook',
    required: [true, 'Notebook ID is required']
  },
  type: {
    type: String,
    enum: ['pdf', 'docx', 'txt', 'youtube', 'web'],
    required: [true, 'Source type is required']
  },
  title: {
    type: String,
    required: [true, 'Source title is required'],
    trim: true,
    maxLength: [200, 'Title cannot exceed 200 characters']
  },
  originalName: {
    type: String,
    trim: true
  },
  url: {
    type: String,
    trim: true
  },
  filePath: {
    type: String,
    trim: true
  },
  fileSize: {
    type: Number,
    validate: {
      validator: function(size) {
        const maxSize = parseInt(process.env.MAX_FILE_SIZE) || 52428800;
        return !size || size <= maxSize;
      },
      message: 'File exceeds 50MB limit'
    }
  },
  metadata: {
    wordCount: { type: Number, default: 0 },
    characterCount: { type: Number, default: 0 },
    pageCount: { type: Number, default: null },
    duration: { type: String, default: null }
  },
  chunks: [chunkSchema],
  processingStatus: {
    type: String,
    enum: ['pending', 'processing', 'completed', 'failed'],
    default: 'pending'
  },
  processingError: {
    type: String,
    default: null
  }
}, {
  timestamps: true
});

sourceSchema.methods.addChunks = function(chunks) {
  this.chunks = chunks;
  this.processingStatus = 'completed';
  return this.save();
};

sourceSchema.methods.markAsFailed = function(error) {
  this.processingStatus = 'failed';
  this.processingError = error;
  return this.save();
};

module.exports = mongoose.model('Source', sourceSchema);