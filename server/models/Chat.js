const mongoose = require('mongoose');

const citationSchema = new mongoose.Schema({
  sourceId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Source',
    required: true
  },
  label: {
    type: String,
    required: true
  },
  type: {
    type: String,
    enum: ['pdf', 'docx', 'txt', 'youtube', 'web'],
    required: true
  },
  location: {
    type: String,
    default: null
  },
  timestamp: {
    type: String,
    default: null
  },
  snippet: {
    type: String,
    default: null
  }
});

const messageSchema = new mongoose.Schema({
  role: {
    type: String,
    enum: ['user', 'assistant'],
    required: true
  },
  content: {
    type: String,
    required: true,
    maxLength: [10000, 'Message content too long']
  },
  citations: [citationSchema],
  timestamp: {
    type: Date,
    default: Date.now
  }
});

const chatSchema = new mongoose.Schema({
  notebookId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Notebook',
    required: [true, 'Notebook ID is required']
  },
  messages: [messageSchema]
}, {
  timestamps: true
});

chatSchema.methods.addMessage = function(message) {
  this.messages.push(message);
  return this.save();
};

chatSchema.methods.getRecentMessages = function(limit = 50) {
  return this.messages.slice(-limit);
};

module.exports = mongoose.model('Chat', chatSchema);