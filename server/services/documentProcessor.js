// NeoBrain MVP - REAL PDF Document Processor with Enhanced Title Extraction
const fs = require('fs').promises;
const path = require('path');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');

class DocumentProcessor {
  constructor() {
    this.maxFileSize = parseInt(process.env.MAX_FILE_SIZE) || 52428800; // 50MB
  }

  async processFile(filePath, fileType) {
    try {
      console.log(`📄 Processing ${fileType} file: ${path.basename(filePath)}`);

      // Check file exists and size
      const stats = await fs.stat(filePath);
      if (stats.size > this.maxFileSize) {
        throw new Error('File exceeds 50MB limit');
      }

      let extractedText = '';
      let metadata = {
        wordCount: 0,
        characterCount: 0,
        pageCount: null
      };
      let firstPageText = null;

      // REAL file processing
      switch (fileType) {
        case 'pdf':
          const pdfResult = await this.extractPDFText(filePath);
          extractedText = pdfResult.text;
          firstPageText = pdfResult.firstPageText;
          metadata.pageCount = pdfResult.pageCount;
          console.log(`📖 Extracted ${extractedText.length} characters from PDF`);
          break;

        case 'docx':
          extractedText = await this.extractDOCXText(filePath);
          console.log(`📝 Extracted ${extractedText.length} characters from DOCX`);
          break;

        case 'txt':
          extractedText = await this.extractTXTText(filePath);
          console.log(`📃 Extracted ${extractedText.length} characters from TXT`);
          break;

        default:
          throw new Error(`Unsupported file type: ${fileType}`);
      }

      // Clean and validate text
      extractedText = this.cleanText(extractedText);

      if (!extractedText || extractedText.trim().length === 0) {
        throw new Error('No readable text found in the document');
      }

      // Update metadata
      metadata.characterCount = extractedText.length;
      metadata.wordCount = extractedText.split(/\s+/).filter(word => word.length > 0).length;

      console.log(`📊 Metadata: ${metadata.wordCount} words, ${metadata.characterCount} chars`);

      // Create chunks with proper text processing
      const chunks = this.createIntelligentChunks(extractedText);
      console.log(`✅ Created ${chunks.length} intelligent chunks`);

      // Generate proper title using enhanced extraction
      const properTitle = this.generateTitle(extractedText, path.basename(filePath, path.extname(filePath)), firstPageText);
      console.log(`🏷️  Final title: "${properTitle}"`);

      return {
        title: properTitle,
        text: extractedText,
        metadata,
        chunks: chunks
      };

    } catch (error) {
      console.error('❌ Document processing error:', error.message);
      throw error;
    }
  }

  async extractPDFText(filePath) {
    try {
      console.log(`🔍 Parsing PDF with pdf-parse...`);
      const dataBuffer = await fs.readFile(filePath);
      const data = await pdfParse(dataBuffer, {
        // Options for better text extraction
        normalizeWhitespace: true,
        disableCombineTextItems: false
      });

      if (!data.text || data.text.trim().length === 0) {
        throw new Error('PDF contains no readable text');
      }

      console.log(`📄 PDF has ${data.numpages} pages`);

      // Get first page text for better title extraction
      const firstPageText = data.text.split('\n').slice(0, 30).join('\n');
      console.log(`📖 First page preview: "${firstPageText.substring(0, 200)}..."`);

      return {
        text: data.text,
        pageCount: data.numpages,
        firstPageText: firstPageText
      };
    } catch (error) {
      console.error('PDF parsing error:', error.message);
      throw new Error(`Failed to extract PDF text: ${error.message}`);
    }
  }

  async extractDOCXText(filePath) {
    try {
      console.log(`🔍 Parsing DOCX with mammoth...`);
      const result = await mammoth.extractRawText({ path: filePath });

      if (!result.value || result.value.trim().length === 0) {
        throw new Error('DOCX contains no readable text');
      }

      return result.value;
    } catch (error) {
      console.error('DOCX parsing error:', error.message);
      throw new Error(`Failed to extract DOCX text: ${error.message}`);
    }
  }

  async extractTXTText(filePath) {
    try {
      const text = await fs.readFile(filePath, 'utf8');
      if (!text || text.trim().length === 0) {
        throw new Error('TXT file is empty');
      }
      return text;
    } catch (error) {
      throw new Error(`Failed to read TXT file: ${error.message}`);
    }
  }

  cleanText(text) {
    if (!text) return '';

    return text
      // Normalize whitespace
      .replace(/\s+/g, ' ')
      // Remove non-printable characters except newlines
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
      // Clean up excessive line breaks
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  createIntelligentChunks(text, targetChunkSize = 800, overlap = 150) {
    const chunks = [];
    const sentences = this.splitIntoSentences(text);

    let currentChunk = '';
    let chunkStart = 0;
    let wordsSoFar = 0;

    for (let i = 0; i < sentences.length; i++) {
      const sentence = sentences[i].trim();
      if (!sentence) continue;

      const sentenceWords = sentence.split(/\s+/).length;

      // If adding this sentence would exceed chunk size, finalize current chunk
      if (currentChunk && (wordsSoFar + sentenceWords > targetChunkSize)) {
        chunks.push({
          id: chunks.length,
          text: currentChunk.trim(),
          startIndex: chunkStart,
          endIndex: chunkStart + currentChunk.length,
          wordCount: wordsSoFar,
          embedding: []
        });

        // Start new chunk with overlap (last few sentences)
        const overlapSentences = sentences.slice(Math.max(0, i - 2), i);
        currentChunk = overlapSentences.join(' ') + ' ';
        chunkStart += currentChunk.length - overlap;
        wordsSoFar = currentChunk.split(/\s+/).filter(w => w.length > 0).length;
      }

      currentChunk += sentence + ' ';
      wordsSoFar += sentenceWords;
    }

    // Add final chunk
    if (currentChunk.trim()) {
      chunks.push({
        id: chunks.length,
        text: currentChunk.trim(),
        startIndex: chunkStart,
        endIndex: chunkStart + currentChunk.length,
        wordCount: wordsSoFar,
        embedding: []
      });
    }

    // Ensure at least one chunk
    if (chunks.length === 0) {
      chunks.push({
        id: 0,
        text: text.substring(0, Math.min(1000, text.length)),
        startIndex: 0,
        endIndex: Math.min(1000, text.length),
        wordCount: text.split(/\s+/).filter(w => w.length > 0).length,
        embedding: []
      });
    }

    return chunks;
  }

  splitIntoSentences(text) {
    // Improved sentence splitting
    return text
      .replace(/([.!?])\s+/g, '$1|||')
      .split('|||')
      .filter(sentence => sentence.trim().length > 0);
  }

  generateTitle(text, fallbackTitle, firstPageText = null) {
    try {
      console.log(`🏷️  Generating title from content...`);

      // Use first page text if available (better for PDFs)
      const sourceText = firstPageText || text;
      const lines = sourceText.split('\n').map(line => line.trim()).filter(line => line.length > 0);

      console.log(`📝 Analyzing ${lines.length} lines for title extraction`);

      // Look for title patterns in the first few lines
      for (let i = 0; i < Math.min(15, lines.length); i++) {
        const line = lines[i];

        // Skip very short lines, URLs, dates, and common headers
        if (line.length < 3 || line.length > 120) continue;
        if (line.match(/^https?:\/\//) || line.match(/^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}$/)) continue;
        if (line.match(/^(page|chapter|section|table of contents|abstract|introduction)$/i)) continue;
        if (line.match(/^\d+$/) || line.match(/^[\d\s\.\-]+$/)) continue; // Skip pure numbers

        // Look for title-like characteristics
        const wordCount = line.split(/\s+/).length;
        const hasLotsOfNumbers = (line.match(/\d/g) || []).length > line.length / 3;
        const isAllCaps = line === line.toUpperCase() && line.length > 8;
        const startsWithCapital = /^[A-Z]/.test(line);
        const endsWithColon = line.endsWith(':');

        // Skip if too many numbers (likely metadata)
        if (hasLotsOfNumbers) continue;

        // Good title candidates
        if (wordCount >= 2 && wordCount <= 15 && startsWithCapital && !endsWithColon) {
          console.log(`✅ Found potential title: "${line}"`);
          return line;
        }

        // Accept reasonable all-caps titles
        if (isAllCaps && wordCount >= 2 && wordCount <= 10) {
          const titleCase = line.charAt(0) + line.slice(1).toLowerCase();
          console.log(`✅ Found ALL-CAPS title, converted: "${titleCase}"`);
          return titleCase;
        }
      }

      // Fallback: clean up the filename
      let cleanTitle = fallbackTitle
        .replace(/^\d+-\d+[\.\-]?/, '') // Remove timestamp prefix like "1739132218-"
        .replace(/\.[^.]+$/, '') // Remove extension
        .replace(/[\_\-]/g, ' ') // Replace underscores/dashes with spaces
        .trim();

      // Convert to title case
      cleanTitle = cleanTitle.replace(/\b\w/g, c => c.toUpperCase());

      if (!cleanTitle || cleanTitle.length < 3) {
        cleanTitle = 'PDF Document';
      }

      console.log(`⚠️  Using cleaned filename as title: "${cleanTitle}"`);
      return cleanTitle;

    } catch (error) {
      console.error('❌ Title generation error:', error);
      return 'PDF Document';
    }
  }
}

module.exports = new DocumentProcessor();