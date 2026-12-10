# Real-time Collaboration Workspace

A Notion-like collaborative rich-text workspace where users can create notes, format text with a Draft.js editor, persist documents, and collaborate in real time via Socket.io and Firebase.

## Tech Stack
- **Frontend:** React 18, Draft.js, Tailwind CSS
- **Backend:** Node.js, Express, Socket.io
- **Realtime & Persistence:** Firebase Realtime Database / Firestore + In-Memory Sync Fallback

## Quick Start

### 1. Start the Node.js + Socket.io Server
```bash
cd server
npm install
npm start
```

### 2. Start the React + Draft.js Frontend
```bash
cd client
npm install
npm start
```
