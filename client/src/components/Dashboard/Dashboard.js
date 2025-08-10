// NeoBrain MVP - Enhanced Dashboard with Clickable Citations, Auto-refresh, and YouTube
import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useDropzone } from 'react-dropzone';
import axios from 'axios';
import toast from 'react-hot-toast';
import { useAuth } from '../../contexts/AuthContext';

export default function Dashboard() {
  const { user, logout } = useAuth();
  const [notebooks, setNotebooks] = useState([]);
  const [currentNotebook, setCurrentNotebook] = useState(null);
  const [sources, setSources] = useState([]);
  const [messages, setMessages] = useState([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [selectedSource, setSelectedSource] = useState(null);
  
  // YouTube state
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [addingUrl, setAddingUrl] = useState(false);

  // Auto-refresh interval for processing status
  useEffect(() => {
    if (currentNotebook) {
      fetchSources();
      fetchMessages();
      
      // Set up auto-refresh for processing files
      const interval = setInterval(() => {
        fetchSources();
      }, 3000); // Check every 3 seconds
      
      return () => clearInterval(interval);
    }
  }, [currentNotebook]);

  const fetchNotebooks = useCallback(async () => {
    try {
      const response = await axios.get('/api/notebooks');
      setNotebooks(response.data.notebooks);
      if (response.data.notebooks.length > 0) {
        setCurrentNotebook(response.data.notebooks[0]);
      }
    } catch (error) {
      toast.error('Failed to load notebooks');
    }
  }, []);

  const fetchSources = useCallback(async () => {
    if (!currentNotebook) return;
    try {
      const response = await axios.get(`/api/sources?notebookId=${currentNotebook._id}`);
      setSources(response.data.sources);
    } catch (error) {
      console.error('Failed to load sources:', error);
    }
  }, [currentNotebook]);

  const fetchMessages = useCallback(async () => {
    if (!currentNotebook) return;
    try {
      const response = await axios.get(`/api/chat/${currentNotebook._id}`);
      setMessages(response.data.messages);
    } catch (error) {
      console.error('Failed to load messages:', error);
    }
  }, [currentNotebook]);

  useEffect(() => {
    fetchNotebooks();
  }, [fetchNotebooks]);

  const onDrop = async (acceptedFiles) => {
    const file = acceptedFiles[0];
    if (!file) return;

    if (file.size > 50 * 1024 * 1024) {
      toast.error('File exceeds 50MB limit');
      return;
    }

    setUploading(true);
    const formData = new FormData();
    formData.append('file', file);
    formData.append('notebookId', currentNotebook._id);

    try {
      const response = await axios.post('/api/sources/file', formData);
      toast.success('File uploaded successfully! Processing...');
      fetchSources(); // Immediately refresh sources
      
      // Show processing notification
      toast.loading('Processing document...', {
        id: 'processing',
        duration: 10000
      });
    } catch (error) {
      toast.error(error.response?.data?.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/pdf': ['.pdf'],
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
      'text/plain': ['.txt']
    },
    multiple: false
  });

  // YouTube URL handler
  const handleAddYouTubeUrl = async (e) => {
    e.preventDefault();
    if (!youtubeUrl.trim() || !currentNotebook) return;

    const youtubeRegex = /^https?:\/\/(www\.)?(youtube\.com|youtu\.be)\/.+$/;
    if (!youtubeRegex.test(youtubeUrl)) {
      toast.error('Please enter a valid YouTube URL');
      return;
    }

    setAddingUrl(true);
    try {
      const response = await axios.post('/api/sources/url', {
        url: youtubeUrl,
        notebookId: currentNotebook._id
      });
      
      toast.success('YouTube video added! Processing transcript...');
      setYoutubeUrl('');
      fetchSources();
      
      toast.loading('Processing YouTube transcript...', {
        id: 'youtube-processing',
        duration: 15000
      });
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to add YouTube URL');
    } finally {
      setAddingUrl(false);
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!query.trim() || !currentNotebook) return;

    setLoading(true);
    const userMessage = { role: 'user', content: query, citations: [] };
    setMessages(prev => [...prev, userMessage]);
    setQuery('');

    try {
      const response = await axios.post('/api/chat', {
        notebookId: currentNotebook._id,
        query
      });

      const assistantMessage = {
        role: 'assistant',
        content: response.data.answer,
        citations: response.data.citations || []
      };

      setMessages(prev => [...prev, assistantMessage]);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to get AI response');
      setMessages(prev => prev.slice(0, -1));
    } finally {
      setLoading(false);
    }
  };

  // CITATION CLICK HANDLER
  const handleCitationClick = (citation) => {
    console.log('Citation clicked:', citation);
    
    // Find the source
    const source = sources.find(s => s._id === citation.sourceId || s._id === citation.id);
    
    if (source) {
      setSelectedSource(source);
      toast.success(`Reference: ${source.title}`, {
        duration: 3000,
        icon: '📄'
      });
      
      // Scroll to source in the UI
      const sourceElement = document.querySelector(`[data-source-id="${source._id}"]`);
      if (sourceElement) {
        sourceElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
        // Highlight briefly
        sourceElement.classList.add('ring-2', 'ring-blue-500');
        setTimeout(() => {
          sourceElement.classList.remove('ring-2', 'ring-blue-500');
        }, 2000);
      }
      
      // Show source details modal (you can enhance this)
      console.log('Source details:', {
        title: source.title,
        type: source.type,
        location: citation.location,
        snippet: citation.snippet
      });
    } else {
      toast.error('Source not found');
    }
  };

  const formatFileSize = (bytes) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const getFileIcon = (type) => {
    switch (type) {
      case 'pdf': return '📄';
      case 'docx': return '📝';
      case 'txt': return '📃';
      case 'youtube': return '🎥';
      case 'web': return '🌐';
      default: return '📄';
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'completed': return 'bg-green-100 text-green-800';
      case 'processing': return 'bg-yellow-100 text-yellow-800 animate-pulse';
      case 'pending': return 'bg-gray-100 text-gray-800';
      case 'failed': return 'bg-red-100 text-red-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  // ENHANCED CITATION RENDERING
  const renderCitation = (citation, index) => (
    <button
      key={index}
      onClick={() => handleCitationClick(citation)}
      className="citation-chip hover:bg-blue-300 transition-colors duration-200 cursor-pointer shadow-sm"
      title={`Click to view source: ${citation.snippet || 'View details'}`}
    >
      {citation.label}
    </button>
  );

  const renderMessage = (message, index) => (
    <motion.div
      key={index}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'} mb-4`}
    >
      <div
        className={`max-w-xs lg:max-w-md px-4 py-2 rounded-lg ${
          message.role === 'user'
            ? 'bg-blue-600 text-white'
            : 'bg-gray-100 text-gray-800'
        }`}
      >
        <div className="message-content whitespace-pre-wrap">{message.content}</div>
        {message.citations && message.citations.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {message.citations.map((citation, i) => renderCitation(citation, i))}
          </div>
        )}
      </div>
    </motion.div>
  );

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Navigation */}
      <nav className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16">
            <div className="flex items-center">
              <div className="flex-shrink-0 flex items-center">
                <div className="h-8 w-8 bg-blue-600 rounded-lg flex items-center justify-center mr-3">
                  <svg className="h-5 w-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
                  </svg>
                </div>
                <h1 className="text-xl font-bold text-gray-900">NeoBrain</h1>
              </div>
            </div>
            
            <div className="flex items-center space-x-4">
              {currentNotebook && (
                <span className="text-sm text-gray-600">
                  {currentNotebook.title}
                </span>
              )}
              <div className="flex items-center space-x-2">
                <div className="h-8 w-8 bg-blue-600 rounded-full flex items-center justify-center">
                  <span className="text-sm font-medium text-white">
                    {user?.initials}
                  </span>
                </div>
                <button
                  onClick={logout}
                  className="text-sm text-gray-600 hover:text-gray-900"
                >
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        </div>
      </nav>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          
          {/* Sources Section */}
          <div className="lg:col-span-2">
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-gray-900 mb-4">Your Sources</h2>
              
              {/* File Upload Zone */}
              <div
                {...getRootProps()}
                className={`upload-zone ${isDragActive ? 'active' : ''} ${uploading ? 'opacity-50' : ''}`}
              >
                <input {...getInputProps()} disabled={uploading} />
                <div className="text-center">
                  <svg className="mx-auto h-12 w-12 text-gray-400" stroke="currentColor" fill="none" viewBox="0 0 48 48">
                    <path d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-4l-3.172-3.172a4 4 0 00-5.656 0L28 28M8 32l9.172-9.172a4 4 0 015.656 0L28 28m0 0l4 4m4-24h8m-4-4v8m-12 4h.02" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <p className="mt-2 text-sm text-gray-600">
                    {uploading ? 'Uploading...' : isDragActive ? 'Drop files here' : 'Drag & drop files or click to browse'}
                  </p>
                  <p className="text-xs text-gray-500 mt-1">
                    PDF, DOCX, TXT up to 50MB
                  </p>
                </div>
              </div>
            </div>

            {/* YouTube URL Input */}
            <div className="mt-4 p-4 border border-gray-200 rounded-lg bg-gray-50">
              <h3 className="text-sm font-medium text-gray-900 mb-2">🎥 Add YouTube Video</h3>
              <form onSubmit={handleAddYouTubeUrl} className="flex space-x-2">
                <input
                  type="url"
                  value={youtubeUrl}
                  onChange={(e) => setYoutubeUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm"
                  disabled={addingUrl}
                />
                <button
                  type="submit"
                  disabled={addingUrl || !youtubeUrl.trim()}
                  className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {addingUrl ? 'Adding...' : 'Add Video'}
                </button>
              </form>
              <p className="text-xs text-gray-500 mt-1">
                Add YouTube videos to chat with their transcripts
              </p>
            </div>

            {/* Sources Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
              <AnimatePresence>
                {sources.map((source) => (
                  <motion.div
                    key={source._id}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    className={`source-card transition-all duration-200 ${
                      selectedSource?._id === source._id ? 'ring-2 ring-blue-500' : ''
                    }`}
                    data-source-id={source._id}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-start space-x-3">
                        <span className="text-2xl">{getFileIcon(source.type)}</span>
                        <div className="flex-1 min-w-0">
                          <h3 className="text-sm font-medium text-gray-900 truncate">
                            {source.title}
                          </h3>
                          <div className="mt-1 text-xs text-gray-500">
                            <span className="capitalize">{source.type}</span>
                            {source.fileSize && (
                              <span> • {formatFileSize(source.fileSize)}</span>
                            )}
                            {source.metadata?.wordCount && (
                              <span> • {source.metadata.wordCount} words</span>
                            )}
                            <div className="mt-1">
                              <span className={`inline-flex px-2 py-1 text-xs font-medium rounded-full ${getStatusColor(source.processingStatus)}`}>
                                {source.processingStatus}
                                {source.processingStatus === 'processing' && (
                                  <svg className="animate-spin ml-1 h-3 w-3" fill="none" viewBox="0 0 24 24">
                                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                    <path className="opacity-75" fill="currentColor" d="m4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                  </svg>
                                )}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>

          {/* Chat Section */}
          <div className="lg:col-span-2">
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 h-96 lg:h-[600px] flex flex-col">
              <div className="p-4 border-b border-gray-200">
                <h3 className="text-lg font-medium text-gray-900">AI Assistant</h3>
                <p className="text-sm text-gray-600">
                  Ask questions about your uploaded documents
                </p>
                {sources.filter(s => s.processingStatus === 'processing').length > 0 && (
                  <p className="text-xs text-orange-600 mt-1">
                    📄 Processing {sources.filter(s => s.processingStatus === 'processing').length} document(s)...
                  </p>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {messages.length === 0 ? (
                  <div className="text-center text-gray-500 mt-8">
                    <svg className="mx-auto h-12 w-12 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-3.582 8-8 8a8.955 8.955 0 01-4.126-.98L3 20l1.98-5.874A8.955 8.955 0 013 12c0-4.418 3.582-8 8-8s8 3.582 8 8z" />
                    </svg>
                    <p className="mt-2">Start a conversation with your documents!</p>
                    <p className="text-sm text-gray-400 mt-1">
                      Upload some files first, then ask questions
                    </p>
                  </div>
                ) : (
                  messages.map((message, index) => renderMessage(message, index))
                )}
                
                {loading && (
                  <div className="flex justify-start">
                    <div className="bg-gray-100 rounded-lg px-4 py-2">
                      <div className="flex space-x-1">
                        <div className="h-2 w-2 bg-gray-400 rounded-full animate-bounce"></div>
                        <div className="h-2 w-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
                        <div className="h-2 w-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="p-4 border-t border-gray-200">
                <form onSubmit={handleSendMessage} className="flex space-x-2">
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Ask a question about your documents..."
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    disabled={loading || sources.filter(s => s.processingStatus === 'completed').length === 0}
                    maxLength={2000}
                  />
                  <button
                    type="submit"
                    disabled={loading || !query.trim() || sources.filter(s => s.processingStatus === 'completed').length === 0}
                    className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                    </svg>
                  </button>
                </form>
                
                {sources.filter(s => s.processingStatus === 'completed').length === 0 && sources.length > 0 && (
                  <p className="text-xs text-gray-500 mt-2">
                    ⏳ Wait for documents to finish processing before asking questions
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
