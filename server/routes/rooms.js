import { customAlphabet } from 'nanoid'
import { Router } from 'express'
import { IPL_TEAMS } from '../data/teams.js'
import { Player } from '../models/Player.js'
import { Purchase } from '../models/Purchase.js'
import { Room } from '../models/Room.js'
import { Team } from '../models/Team.js'
import { cleanupExpiredRooms, deleteRoomRecords, getActiveRoomCutoff, getRoomExpiresAt, isRoomExpired } from '../utils/roomCleanup.js'
import { buildSnapshot } from '../socket/auctionEngine.js'

const router = Router()
const roomCode = customAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 6)
const secretCode = customAlphabet('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', 24)
const DEFAULT_TEAM_COUNT = 10
const DEFAULT_PURSE_AMOUNT = 10000
const DEFAULT_MIN_INCREMENT = 10
const DEFAULT_MAX_PLAYERS = 25

const serializeRoom = (room) => ({
  id: room._id,
  roomId: room.roomId,
  roomName: room.roomName,
  hostName: room.hostName,
  hostClientId: room.hostClientId,
  status: room.status,
  isPublic: room.isPublic,
  settings: room.settings,
  createdAt: room.createdAt,
  expiresAt: getRoomExpiresAt(room),
})

router.get('/public', async (req, res) => {
  await cleanupExpiredRooms()
  const rooms = await Room.find({ isPublic: true, status: { $ne: 'Completed' }, createdAt: { $gte: getActiveRoomCutoff() } }).sort({ createdAt: -1 }).limit(30)
  res.json({
    waiting: rooms.filter((room) => room.status === 'Waiting').map(serializeRoom),
    live: rooms.filter((room) => room.status === 'Live' || room.status === 'Retention').map(serializeRoom),
    completed: [],
  })
})

router.post('/', async (req, res) => {
  const { roomName, hostName = 'Host', hostClientId, isPublic = true, timerSeconds = 15, playerSet = 'Demo IPL Mega Set' } = req.body
  if (!hostClientId) return res.status(400).json({ message: 'Host client id is required' })
  const players = await Player.find().lean()
  if (players.length === 0) return res.status(400).json({ message: 'No players seeded' })
  const orderedPlayers = players
    .map((player) => ({ player, tieBreaker: Math.random() }))
    .sort((a, b) => (b.player.basePrice || 0) - (a.player.basePrice || 0) || a.tieBreaker - b.tieBreaker)
    .map(({ player }) => player)

  const roomId = roomCode()
  const hostKey = secretCode()
  const room = await Room.create({
    roomId,
    roomName: roomName || `${hostName}'s Auction`,
    hostName,
    hostClientId,
    hostKey,
    isPublic,
    playerOrder: orderedPlayers.map((player) => player._id),
    settings: {
      teamCount: DEFAULT_TEAM_COUNT,
      purseAmount: DEFAULT_PURSE_AMOUNT,
      minIncrement: DEFAULT_MIN_INCREMENT,
      timerSeconds: Number(timerSeconds) || 15,
      playerSet,
    },
  })

  const selectedTeams = IPL_TEAMS.slice(0, DEFAULT_TEAM_COUNT)
  const teams = await Team.insertMany(
    selectedTeams.map((team) => ({
      roomId,
      teamId: team.id,
      teamName: team.name,
      color: team.color,
      purse: DEFAULT_PURSE_AMOUNT,
      totalSlots: DEFAULT_MAX_PLAYERS,
    })),
  )

  res.status(201).json({ room: serializeRoom(room), hostKey, teams })
})

router.get('/:roomId', async (req, res) => {
  const room = await Room.findOne({ roomId: req.params.roomId }).populate('playerOrder')
  if (!room) return res.status(404).json({ message: 'Room not found' })
  if (isRoomExpired(room)) {
    await deleteRoomRecords(room.roomId)
    return res.status(404).json({ message: 'Room expired after 5 hours and was deleted' })
  }
  const snapshot = await buildSnapshot(room.roomId)
  if (!snapshot) return res.status(404).json({ message: 'Room not found' })
  res.json(snapshot)
})

router.post('/:roomId/join', async (req, res) => {
  const { teamId, clientId, spectator = false } = req.body
  const room = await Room.findOne({ roomId: req.params.roomId })
  if (!room) return res.status(404).json({ message: 'Room not found' })
  if (isRoomExpired(room)) {
    await deleteRoomRecords(room.roomId)
    return res.status(404).json({ message: 'Room expired after 5 hours and was deleted' })
  }

  let team = null
  if (!spectator && teamId) {
    team = await Team.findOne({ _id: teamId, roomId: room.roomId })
    if (team && !team.ownerId) {
      team.ownerId = clientId
      await team.save()
    }
  }

  res.json({ room: serializeRoom(room), team, mode: spectator ? 'spectator' : 'participant' })
})

router.get('/:roomId/history', async (req, res) => {
  const room = await Room.findOne({ roomId: req.params.roomId })
  if (!room) return res.status(404).json({ message: 'Room not found' })
  if (isRoomExpired(room)) {
    await deleteRoomRecords(room.roomId)
    return res.status(404).json({ message: 'Room expired after 5 hours and was deleted' })
  }
  const purchases = await Purchase.find({ roomId: req.params.roomId }).populate('playerId').populate('teamId').sort({ createdAt: -1 })
  res.json({
    sold: purchases.filter((purchase) => purchase.status === 'Sold'),
    unsold: purchases.filter((purchase) => purchase.status === 'Unsold'),
  })
})

export default router
