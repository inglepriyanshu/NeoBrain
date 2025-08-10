// NeoBrain MVP - Enhanced Chat Route with Debugging
const express = require('express');
const { body, validationResult } = require('express-validator');
const Chat = require('../models/Chat');
const Source = require('../models/Source');
const Notebook = require('../models/Notebook');
const auth = require('../middleware/auth');
const geminiService = require('../services/geminiService');

const router = express.Router();

// Send chat message
router.post('/', [
  auth,
  body('notebookId').notEmpty(),
  body('query').trim().notEmpty().isLength({ max: 2000 })
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        status: 'error',
        message: 'Query cannot be empty'
      });
    }

    const { notebookId, query } = req.body;

    console.log(`💬 Processing chat query: "${query}"`);

    // Verify notebook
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

    // Get sources
    const sources = await Source.find({ 
      notebookId,
      processingStatus: 'completed'
    });

    console.log(`📚 Found ${sources.length} completed sources for notebook`);

    // DEBUG: Detailed source information
    sources.forEach((source, index) => {
      console.log(`📄 Source ${index + 1}: "${source.title}" (${source.type})`);
      console.log(`   Status: ${source.processingStatus}`);
      console.log(`   Chunks: ${source.chunks?.length || 0}`);
      console.log(`   File: ${source.originalName || 'N/A'}`);
      console.log(`   Created: ${source.createdAt}`);

      if (source.chunks && source.chunks.length > 0) {
        console.log(`   First chunk preview: "${source.chunks[0].text.substring(0, 100)}..."`);
        console.log(`   Last chunk preview: "${source.chunks[source.chunks.length - 1].text.substring(0, 100)}..."`);
      } else {
        console.log(`   ⚠️  No chunks available for this source!`);
      }
      console.log('   ---');
    });

    if (sources.length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'No completed sources found. Please upload and process some documents first.'
      });
    }

    // Get all chunks with proper source references
    const allChunks = [];
    sources.forEach(source => {
      if (source.chunks && source.chunks.length > 0) {
        source.chunks.forEach(chunk => {
          allChunks.push({
            ...chunk.toObject(),
            sourceTitle: source.title,
            sourceType: source.type,
            sourceId: source._id.toString(),
            source: source // Add full source object
          });
        });
      }
    });

    console.log(`🔍 Total chunks available for search: ${allChunks.length}`);

    if (allChunks.length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'No searchable content found. Documents may still be processing or failed to process.'
      });
    }

    // DEBUG: Show sample chunks
    console.log(`📝 Sample chunks for query matching:`);
    allChunks.slice(0, 3).forEach((chunk, i) => {
      console.log(`   Chunk ${i + 1} (${chunk.sourceTitle}): "${chunk.text.substring(0, 80)}..."`);
    });

    // Take first few chunks for simplicity (in production, use vector similarity)
    const relevantChunks = allChunks.slice(0, Math.min(8, allChunks.length));
    console.log(`🎯 Using ${relevantChunks.length} chunks for AI generation`);

    // Generate AI response
    console.log(`🤖 Generating AI response with Gemini...`);
    const aiResponse = await geminiService.generateResponse(query, relevantChunks);
    console.log(`✅ AI response generated: ${aiResponse.answer?.substring(0, 100)}...`);

    // Create citations with proper sourceId
    const citations = [];
    if (aiResponse.citations && aiResponse.citations.length > 0) {
      aiResponse.citations.forEach(citation => {
        // Find the source for this citation
        const sourceForCitation = sources.find(s => 
          s._id.toString() === citation.id || 
          s.title === citation.title ||
          s._id.toString() === citation.sourceId
        );

        if (sourceForCitation) {
          citations.push({
            sourceId: sourceForCitation._id.toString(),
            label: citation.label || `[${citations.length + 1}]`,
            type: sourceForCitation.type,
            location: citation.location || 'document',
            snippet: citation.snippet || ''
          });
        }
      });
    } else {
      // Create default citations from the sources used
      relevantChunks.slice(0, 3).forEach((chunk, i) => {
        if (!citations.find(c => c.sourceId === chunk.sourceId)) {
          citations.push({
            sourceId: chunk.sourceId,
            label: `[${citations.length + 1}]`,
            type: chunk.sourceType,
            location: 'document',
            snippet: chunk.text.substring(0, 50) + '...'
          });
        }
      });
    }

    console.log(`📎 Created ${citations.length} citations`);

    // Save to chat
    let chat = await Chat.findOne({ notebookId });
    if (!chat) {
      chat = new Chat({ notebookId });
    }

    await chat.addMessage({
      role: 'user',
      content: query,
      citations: []
    });

    await chat.addMessage({
      role: 'assistant',
      content: aiResponse.answer,
      citations: citations
    });

    console.log(`💾 Chat messages saved successfully`);

    res.json({
      status: 'success',
      answer: aiResponse.answer,
      citations: citations
    });

  } catch (error) {
    console.error('❌ Chat error:', error);
    res.status(500).json({
      status: 'error',
      message: error.message || 'Failed to process chat message'
    });
  }
});

// Get chat history
router.get('/:notebookId', auth, async (req, res) => {
  try {
    const { notebookId } = req.params;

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

    const chat = await Chat.findOne({ notebookId });

    res.json({
      status: 'success',
      messages: chat ? chat.getRecentMessages(50) : []
    });

  } catch (error) {
    console.error('❌ Get chat history error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to get chat history'
    });
  }
});

module.exports = router;