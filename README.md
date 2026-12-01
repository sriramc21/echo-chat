# Echo

A full-stack AI chat app (MERN). Log in, start conversations, and watch replies stream in as they are written.

## Features
- Streaming replies over Server-Sent Events, with a **Stop** button that cancels the request
- Conversations saved per user in MongoDB: create, reopen, rename, delete
- JWT auth, bcrypt, rate limiting, input validation, per-user data isolation
- Uses the Anthropic Messages API (`@anthropic-ai/sdk`) with the model set in `.env`
- **Demo mode:** with no API key the app still works and streams a canned reply
- Tests: `npm test` in `server`

## Setup
1. Install Node.js 18+ and create a free MongoDB Atlas cluster.
2. Server:
   ```
   cd server
   cp .env.example .env      # Windows: copy .env.example .env
   # edit .env: MONGO_URI, JWT_SECRET, and optionally ANTHROPIC_API_KEY
   npm install
   npm start
   ```
3. Client (second terminal):
   ```
   cd client
   npm install
   npm run dev
   ```
4. Open http://localhost:5173.

Get an API key at https://console.anthropic.com and put it in `server/.env` as `ANTHROPIC_API_KEY`.
Never commit `.env`. Usage of the API is billed by the provider.

## Production
`npm run build` in `client`, then `npm start` in `server`; Express serves the built client and the API together.

## API
| Method | Route | Purpose |
|---|---|---|
| POST | /api/auth/register, /api/auth/login | Get a JWT |
| GET, POST | /api/chats | List / create chats |
| GET, PATCH, DELETE | /api/chats/:id | Open / rename / delete |
| POST | /api/chats/:id/messages | Send a message; reply streams back as SSE |
