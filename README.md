# NeoBrain

##  Quick Setup

1. **Install dependencies:**
   ```bash
   npm run install-all
   ```

2. **Setup environment:**
   ```bash
   cp .env.example server/.env
   ```

3. **Start development:**
   ```bash
   npm run dev
   ```

##  Access
- Frontend: http://localhost:3000
- Backend: http://localhost:5000
- Health: http://localhost:5000/api/health

##  Features
- User authentication (register/login)
- File upload (PDF, DOCX, TXT)
- YouTube video processing
- AI chat with Gemini 2.5 Flash
- Citation system with clickable references
- Vector search and RAG
- Premium UI with Tailwind CSS

##  Tech Stack
- Backend: Node.js, Express, MongoDB, Gemini AI
- Frontend: React, Tailwind CSS, Framer Motion
- Database: MongoDB Atlas
- AI: Google Gemini 2.5 Flash API