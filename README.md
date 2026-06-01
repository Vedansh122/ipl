# IPL Auction Arena

A production-ready IPL-style auction app with React, Vite, Tailwind CSS, Node.js, Express, MongoDB Atlas, and Socket.IO.

## Features

- No login required: users join rooms with a local display name.
- Create public/private auction rooms with generated room codes.
- Public rooms and live auctions.
- Host-only auction controls: start, pause, resume, next player, mark unsold, force sell, undo last sale, end auction.
- Real-time bidding, timer reset on bid, live team purses and squads.
- Socket.IO chat with join notifications.
- Dedicated recent buys, highest buys, and auction history panels.
- Spectator mode support at socket/API level.
- Dummy seeded IPL-style player set.
- Ending an auction deletes the room, teams, purchases, and messages from MongoDB.

## Local Setup

```bash
npm install
cp .env.example .env
```

Set `MONGODB_URI` in `.env` to your MongoDB Atlas connection string. If your local DNS refuses Atlas SRV records, keep `DNS_SERVERS=8.8.8.8,1.1.1.1` in `.env`.

Run the API:

```bash
npm run api
```

Run the frontend:

```bash
npm run dev
```

The frontend proxies `/api` and `/socket.io` to `http://localhost:5000` during local development.

## Deployment

Frontend on Vercel:

- Build command: `npm run build`
- Output directory: `dist`
- Add `VITE_API_URL` and `VITE_SOCKET_URL` pointing to the deployed backend URL.

Backend on Render/Railway:

- Start command: `npm start`
- Required environment variables: `MONGODB_URI`, `JWT_SECRET`, `CLIENT_ORIGIN`
- `CLIENT_ORIGIN` should be the deployed Vercel origin.

## Data Model

MongoDB collections are implemented in `server/models`:

- `Users`
- `Rooms`
- `Teams`
- `Players`
- `Purchases`
- `Messages`

Active bid state is kept in memory by `server/socket/auctionEngine.js`; MongoDB writes are reserved for player sold, player unsold, messages, and room creation. Room data is deleted when the host ends the auction or the player list is exhausted.
