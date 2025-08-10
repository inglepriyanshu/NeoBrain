const { GoogleGenerativeAI } = require('@google/generative-ai');

class GeminiService {
  constructor() {
    if (!process.env.GEMINI_API_KEY) {
      console.warn('GEMINI_API_KEY not configured');
      return;
    }

    this.genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    this.model = this.genAI.getGenerativeModel({ 
      model: process.env.GEMINI_MODEL || 'gemini-2.5-flash' 
    });
  }

  async generateResponse(query, relevantChunks = []) {
    try {
      if (!query || query.trim().length === 0) {
        throw new Error('Query cannot be empty');
      }

      const context = this.buildContext(relevantChunks);
      const prompt = `Based on the following documents, please answer the question and include citation numbers [1], [2], etc. when referencing specific information.

CONTEXT:
${context}

QUESTION: ${query}

Please provide a helpful answer with citations:`;

      if (!this.model) {
        // Fallback response when API key is not configured
        return {
          answer: `I would help you with "${query}", but the Gemini API key is not configured. Please add your GEMINI_API_KEY to the server/.env file. Based on your uploaded documents, I would normally analyze the content and provide citations [1][2] pointing to relevant sections.`,
          citations: this.generateMockCitations(relevantChunks)
        };
      }

      const result = await this.model.generateContent(prompt);
      const response = await result.response;
      const answer = response.text();

      const citations = this.extractCitations(answer, relevantChunks);

      return {
        answer: answer,
        citations: citations
      };

    } catch (error) {
      console.error('Gemini API error:', error);

      // Return helpful fallback
      return {
        answer: `I encountered an issue processing your query "${query}". This might be due to API configuration or network issues. Please check your Gemini API key configuration.`,
        citations: []
      };
    }
  }

  buildContext(chunks) {
    if (!chunks || chunks.length === 0) {
      return 'No relevant documents found.';
    }

    let context = '';
    chunks.forEach((chunk, index) => {
      const citationNumber = index + 1;
      const sourceInfo = chunk.source ? chunk.source.title : 'Unknown Source';

      context += `[${citationNumber}] ${sourceInfo}\n`;
      context += `${chunk.text}\n\n`;
    });

    return context;
  }

  extractCitations(answer, chunks) {
    const citations = [];
    const citationRegex = /\[(\d+)\]/g;
    let match;

    while ((match = citationRegex.exec(answer)) !== null) {
      const citationNumber = parseInt(match[1]);
      const chunkIndex = citationNumber - 1;

      if (chunkIndex >= 0 && chunkIndex < chunks.length) {
        const chunk = chunks[chunkIndex];
        const source = chunk.source;

        if (source) {
          citations.push({
            id: source._id,
            label: `[${citationNumber}]`,
            type: source.type,
            location: this.getLocationInfo(source, chunk),
            snippet: chunk.text.substring(0, 100) + '...'
          });
        }
      }
    }

    return citations;
  }

  generateMockCitations(chunks) {
    return chunks.slice(0, 3).map((chunk, index) => {
      const source = chunk.source;
      return {
        id: source ? source._id : 'mock-id',
        label: `[${index + 1}]`,
        type: source ? source.type : 'document',
        location: source ? this.getLocationInfo(source, chunk) : 'document',
        snippet: chunk.text.substring(0, 100) + '...'
      };
    });
  }

  getLocationInfo(source, chunk) {
    switch (source.type) {
      case 'pdf':
        return chunk.pageNumber ? `page ${chunk.pageNumber}` : 'document';
      case 'youtube':
        return chunk.timestamp ? chunk.timestamp : 'video';
      case 'web':
        return 'webpage';
      default:
        return 'document';
    }
  }
}

module.exports = new GeminiService();