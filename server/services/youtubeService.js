// NeoBrain MVP - Enhanced YouTube Service with Data API v3
const axios = require('axios');
const { YoutubeTranscript } = require('youtube-transcript');

class YouTubeService {
  constructor() {
    this.apiKey = process.env.YOUTUBE_API_KEY;
    this.dataApiBase = 'https://www.googleapis.com/youtube/v3';
  }

  async processYouTubeVideo(url) {
  try {
    console.log(`🎥 Processing YouTube URL: ${url}`);
    
    const videoId = this.extractVideoId(url);
    if (!videoId) {
      throw new Error('Invalid YouTube URL format');
    }

    console.log(`📹 Extracted video ID: ${videoId}`);

    // Get video metadata using YouTube Data API v3
    const videoInfo = await this.getVideoMetadata(videoId);
    console.log(`📊 Got video metadata: ${videoInfo.title}`);

    // Try to get transcript, but don't fail if unavailable
    let transcript = [];
    let transcriptError = null;
    
    try {
      console.log(`📝 Attempting to fetch transcript...`);
      transcript = await this.getTranscript(videoId);
      console.log(`✅ Transcript fetched: ${transcript.length} segments`);
    } catch (err) {
      console.warn(`⚠️  Transcript not available: ${err.message}`);
      transcriptError = err.message;
      // Continue processing without transcript
    }

    // Create chunks (with video info if no transcript)
    const chunks = transcript.length > 0 ? 
      this.processTranscriptIntoChunks(transcript) : 
      [{
        id: 0,
        text: `Video: ${videoInfo.title} by ${videoInfo.channelTitle}. Description: ${videoInfo.description || 'No description available'}.`,
        timestamp: '0:00',
        startTime: 0,
        endTime: 0,
        wordCount: 10,
        embedding: []
      }];

    console.log(`🔄 Created ${chunks.length} chunks from ${transcript.length > 0 ? 'transcript' : 'metadata'}`);

    return {
      title: videoInfo.title, // This will show: "Rick Astley - Never Gonna Give You Up..."
      metadata: {
        duration: videoInfo.duration,
        author: videoInfo.channelTitle,
        description: videoInfo.description?.substring(0, 200) + '...' || '',
        publishedAt: videoInfo.publishedAt,
        viewCount: videoInfo.viewCount,
        wordCount: transcript.length > 0 ? this.countWords(transcript) : 10,
        characterCount: transcript.length > 0 ? this.countCharacters(transcript) : videoInfo.title.length,
        transcriptSegments: transcript.length
      },
      chunks
    };

  } catch (error) {
    console.error('❌ YouTube processing error:', error.message);
    throw error;
  }
}


  async getVideoMetadata(videoId) {
    try {
      if (!this.apiKey) {
        console.warn('⚠️  YouTube API key not configured, using fallback');
        return {
          title: `YouTube Video (${videoId})`,
          duration: 'Unknown',
          channelTitle: 'Unknown Channel',
          description: '',
          publishedAt: new Date().toISOString(),
          viewCount: '0'
        };
      }

      console.log(`🔍 Fetching metadata from YouTube API...`);

      const response = await axios.get(`${this.dataApiBase}/videos`, {
        params: {
          part: 'snippet,contentDetails,statistics',
          id: videoId,
          key: this.apiKey
        },
        timeout: 10000 // 10 second timeout
      });

      if (!response.data.items || response.data.items.length === 0) {
        throw new Error('Video not found or is private/restricted');
      }

      const video = response.data.items[0];
      const snippet = video.snippet;
      const contentDetails = video.contentDetails;
      const statistics = video.statistics;

      return {
        title: snippet.title,
        channelTitle: snippet.channelTitle,
        description: snippet.description,
        publishedAt: snippet.publishedAt,
        duration: this.parseDuration(contentDetails.duration),
        viewCount: statistics.viewCount || '0'
      };

    } catch (error) {
      if (error.response) {
        console.error('❌ YouTube API error:', error.response.data);
        if (error.response.status === 403) {
          throw new Error('YouTube API quota exceeded or invalid API key');
        }
        if (error.response.status === 404) {
          throw new Error('Video not found or is private');
        }
      }

      console.error('❌ YouTube API request failed:', error.message);
      throw new Error(`Failed to get video information: ${error.message}`);
    }
  }

  async getTranscript(videoId) {
    try {
      // Try to fetch transcript with different language options
      const languages = ['en', 'en-US', 'en-GB']; // Start with English variants

      for (const lang of languages) {
        try {
          console.log(`🌐 Trying transcript in language: ${lang}`);
          const transcript = await YoutubeTranscript.fetchTranscript(videoId, {
            lang: lang,
            country: 'US'
          });

          if (transcript && transcript.length > 0) {
            console.log(`✅ Found transcript in ${lang}`);
            return transcript;
          }
        } catch (langError) {
          console.log(`❌ No transcript in ${lang}: ${langError.message}`);
          continue;
        }
      }

      // If English variants fail, try auto-generated (no language specified)
      console.log(`🔄 Trying auto-generated transcript...`);
      return await YoutubeTranscript.fetchTranscript(videoId);

    } catch (error) {
      console.error('❌ All transcript attempts failed:', error.message);
      throw error;
    }
  }

  processTranscriptIntoChunks(transcript) {
    const chunks = [];
    let currentChunk = '';
    let currentStartTime = 0;
    let wordCount = 0;
    const maxWordsPerChunk = 150; // Smaller chunks for better retrieval

    for (let i = 0; i < transcript.length; i++) {
      const item = transcript[i];

      if (wordCount === 0) {
        currentStartTime = item.offset || 0;
      }

      const itemText = item.text.trim();
      if (!itemText) continue;

      currentChunk += itemText + ' ';
      wordCount += itemText.split(' ').length;

      // Create chunk when reaching word limit or at end
      if (wordCount >= maxWordsPerChunk || i === transcript.length - 1) {
        const timestamp = this.formatTimestamp(currentStartTime);

        chunks.push({
          id: chunks.length,
          text: currentChunk.trim(),
          timestamp: timestamp,
          startTime: currentStartTime,
          endTime: item.offset + (item.duration || 3000),
          wordCount: wordCount,
          embedding: [] // Will be populated by embedding service if needed
        });

        // Reset for next chunk with slight overlap
        const lastSentence = currentChunk.trim().split('.').pop();
        currentChunk = lastSentence ? lastSentence + '. ' : '';
        wordCount = lastSentence ? lastSentence.split(' ').length : 0;
      }
    }

    return chunks.length > 0 ? chunks : [{
      id: 0,
      text: 'No transcript content available',
      timestamp: '0:00',
      startTime: 0,
      endTime: 0,
      wordCount: 0,
      embedding: []
    }];
  }

  extractVideoId(url) {
    // Support multiple YouTube URL formats
    const patterns = [
      /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
      /youtube\.com\/watch\?.*v=([a-zA-Z0-9_-]{11})/
    ];

    for (const pattern of patterns) {
      const match = url.match(pattern);
      if (match && match[1]) {
        return match[1];
      }
    }

    return null;
  }

  formatTimestamp(milliseconds) {
    const seconds = Math.floor(milliseconds / 1000);
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;

    if (hours > 0) {
      return `${hours}:${remainingMinutes.toString().padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}`;
    }
    return `${remainingMinutes}:${remainingSeconds.toString().padStart(2, '0')}`;
  }

  parseDuration(isoDuration) {
    if (!isoDuration) return 'Unknown';

    const match = isoDuration.match(/PT(\d+H)?(\d+M)?(\d+S)?/);
    if (!match) return 'Unknown';

    const hours = match[1] ? parseInt(match[1]) : 0;
    const minutes = match[2] ? parseInt(match[2]) : 0;
    const seconds = match[3] ? parseInt(match[3]) : 0;

    if (hours > 0) {
      return `${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    }
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  }

  countWords(transcript) {
    return transcript.reduce((count, item) => {
      return count + (item.text ? item.text.split(/\s+/).filter(word => word.length > 0).length : 0);
    }, 0);
  }

  countCharacters(transcript) {
    return transcript.reduce((count, item) => count + (item.text ? item.text.length : 0), 0);
  }
}

module.exports = new YouTubeService();