import 'dotenv/config'
import cors from 'cors'
import dns from 'dns'
import express from 'express'
import http from 'http'
import mongoose from 'mongoose'
import { Server } from 'socket.io'
import playerRoutes from './routes/players.js'
import roomRoutes from './routes/rooms.js'
import { registerAuctionSocket } from './socket/auctionEngine.js'
import { cleanupExpiredRooms } from './utils/roomCleanup.js'
import { seedDefaultPlayers } from './utils/seed.js'

const app = express()
const server = http.createServer(app)
const dnsServers = process.env.DNS_SERVERS?.split(',').map((server) => server.trim()).filter(Boolean)
if (dnsServers?.length) {
  dns.setServers(dnsServers)
}
const allowedOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  ...(process.env.CLIENT_ORIGIN || '').split(','),
]
  .map((origin) => origin.trim())
  .filter(Boolean)
const uniqueAllowedOrigins = [...new Set(allowedOrigins)]

const io = new Server(server, {
  cors: {
    origin: uniqueAllowedOrigins,
    credentials: true,
  },
})

app.use(cors({ origin: uniqueAllowedOrigins, credentials: true }))
app.use(express.json({ limit: '1mb' }))

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'ipl-auction-api' }))
app.use('/api/players', playerRoutes)
app.use('/api/rooms', roomRoutes)

app.use((err, _req, res, _next) => {
  console.error(err)
  res.status(500).json({ message: 'Server error' })
})

registerAuctionSocket(io)

const port = process.env.PORT || 5000
const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ipl-auction'

mongoose
  .connect(mongoUri)
  .then(async () => {
    await seedDefaultPlayers()
    await cleanupExpiredRooms()
    setInterval(() => {
      cleanupExpiredRooms().catch((error) => console.error('Expired room cleanup failed', error))
    }, 60 * 1000)
    server.listen(port, () => console.log(`Auction API running on ${port}`))
  })
  .catch((error) => {
    console.error('MongoDB connection failed', error.message)
    process.exit(1)
  })
