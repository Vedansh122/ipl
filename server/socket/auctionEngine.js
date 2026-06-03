import { Message } from '../models/Message.js'
import { Player } from '../models/Player.js'
import { Purchase } from '../models/Purchase.js'
import { Room } from '../models/Room.js'
import { Team } from '../models/Team.js'
import { deleteRoomRecords, getRoomExpiresAt, isRoomExpired } from '../utils/roomCleanup.js'

const auctions = new Map()
const AUTO_START_PLAYERS = 10
const RETENTION_SECONDS = 180
const RTM_SECONDS = 30
const RTM_CHECK_DELAY_MS = 500
const RETENTION_COSTS = [1800, 1400, 1100, 1800, 1400]
const MIN_PLAYERS = 18
const MAX_PLAYERS = 25
const MAX_OVERSEAS = 8
const POST_AUCTION_SUMMARY_MS = 120000

const getBidIncrement = (amount = 0) => {
  if (amount < 200) return 10
  if (amount < 500) return 20
  if (amount < 1000) return 25
  return 50
}

const getMinNextBid = (currentBid = 0, currentPlayer) => {
  if (!currentPlayer) return 0
  return Math.max(currentBid + getBidIncrement(currentBid), currentPlayer.basePrice || 0)
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const publicUser = (socket) => ({ id: socket.data.clientId, name: socket.data.name })

const getOverseasCount = (team) => (team.squad || []).filter((player) => player.isForeign).length

const getTeamLimitError = (team, player) => {
  const squadSize = team.squad?.length || 0
  if (squadSize >= MAX_PLAYERS) return `Maximum ${MAX_PLAYERS} players allowed`
  if (player?.isForeign && getOverseasCount(team) >= MAX_OVERSEAS) return `Maximum ${MAX_OVERSEAS} overseas players allowed`
  return ''
}

const serializeTeam = (team, retainedCount = 0) => {
  const playersBought = team.squad?.length || 0
  const overseasCount = getOverseasCount(team)
  return {
    id: team._id.toString(),
    roomId: team.roomId,
    teamId: team.teamId,
    teamName: team.teamName,
    color: team.color,
    ownerId: team.ownerId?.toString(),
    purse: team.purse,
    rtmUsed: team.rtmUsed || 0,
    retainedCount,
    rtmLeft: Math.max(5 - retainedCount - (team.rtmUsed || 0), 0),
    minPlayers: MIN_PLAYERS,
    maxPlayers: MAX_PLAYERS,
    maxOverseas: MAX_OVERSEAS,
    overseasCount,
    overseasLeft: Math.max(MAX_OVERSEAS - overseasCount, 0),
    totalSlots: MAX_PLAYERS,
    squad: team.squad || [],
    playersBought,
    remainingSlots: Math.max(MAX_PLAYERS - playersBought, 0),
  }
}

const sendSystemMessage = async (io, roomId, message) => {
  const saved = await Message.create({ roomId, name: 'Auction Desk', message, system: true })
  io.to(roomId).emit('sendMessage', saved)
}

export const buildSnapshot = async (roomId) => {
  const room = await Room.findOne({ roomId }).populate('playerOrder').lean()
  if (!room) return null
  if (isRoomExpired(room)) {
    await deleteRoomData(roomId)
    return null
  }
  const purchases = await Purchase.find({ roomId }).populate('playerId').populate('teamId').sort({ createdAt: -1 }).lean()
  const teams = await Team.find({ roomId }).lean()
  const retainedCounts = purchases
    .filter((purchase) => purchase.status === 'Retained' && purchase.teamId?._id)
    .reduce((counts, purchase) => counts.set(purchase.teamId._id.toString(), (counts.get(purchase.teamId._id.toString()) || 0) + 1), new Map())
  const messages = await Message.find({ roomId }).sort({ createdAt: -1 }).limit(40).lean()
  const state = getState(roomId)
  const currentPlayer = state.currentPlayerId
    ? await Player.findById(state.currentPlayerId).lean()
    : room.status === 'Completed' ? null : room.playerOrder.find((player) => {
        const id = player._id.toString()
        return !room.soldPlayerIds.map(String).includes(id) && !room.unsoldPlayerIds.map(String).includes(id)
      })
  const usedPlayerIds = new Set([...room.soldPlayerIds.map(String), ...room.unsoldPlayerIds.map(String)])
  if (currentPlayer?._id) usedPlayerIds.add(currentPlayer._id.toString())
  const upcomingPlayers = room.playerOrder.filter((player) => !usedPlayerIds.has(player._id.toString()))
  const soldCount = purchases.filter((item) => item.status === 'Sold' || item.status === 'Retained').length
  const unsoldCount = purchases.filter((item) => item.status === 'Unsold').length

  return {
    room: {
      ...room,
      id: room._id.toString(),
      hostClientId: room.hostClientId,
      hostName: room.hostName,
      hostKey: undefined,
      expiresAt: getRoomExpiresAt(room),
    },
    teams: teams.map((team) => serializeTeam(team, retainedCounts.get(team._id.toString()) || 0)),
    currentPlayer,
    auction: {
      paused: state.paused,
      currentBid: state.currentBid,
      leadingTeamId: state.leadingTeamId,
      timeLeft: state.timeLeft,
      retentionTimeLeft: state.retentionTimeLeft,
      participantCount: new Set([...state.participants.values()].map((participant) => participant.id)).size,
      autoStartAt: AUTO_START_PLAYERS,
      retentionCosts: RETENTION_COSTS,
      minNextBid: state.leadingTeamId ? getMinNextBid(state.currentBid, currentPlayer) : currentPlayer?.basePrice || 0,
      rtm: state.rtm,
      soldCount,
      unsoldCount,
      remainingCount: upcomingPlayers.length + (currentPlayer ? 1 : 0),
      minPlayers: MIN_PLAYERS,
      maxPlayers: MAX_PLAYERS,
      maxOverseas: MAX_OVERSEAS,
    },
    upcomingPlayers,
    purchases,
    recentBuys: purchases.filter((item) => item.status === 'Sold').slice(0, 5),
    highestBuys: purchases
      .filter((item) => item.status === 'Sold')
      .sort((a, b) => b.soldPrice - a.soldPrice)
      .slice(0, 5),
    messages: messages.reverse(),
  }
}

const emitSnapshot = async (io, roomId) => {
  const snapshot = await buildSnapshot(roomId)
  if (snapshot) io.to(roomId).emit('roomSnapshot', snapshot)
}

const deleteRoomData = async (roomId) => {
  await deleteRoomRecords(roomId)
  const state = auctions.get(roomId)
  if (state) clearTimer(state)
  if (state) clearRetentionTimer(state)
  if (state) clearRtmTimer(state)
  auctions.delete(roomId)
}

const finishAuctionWithSummary = async (io, roomId, message) => {
  const state = getState(roomId)
  clearTimer(state)
  clearRetentionTimer(state)
  clearRtmTimer(state)
  clearCurrentAuction(state)

  const room = await Room.findOne({ roomId })
  if (!room) return
  room.status = 'Completed'
  await room.save()

  await sendSystemMessage(io, roomId, message)
  const snapshot = await buildSnapshot(roomId)
  if (snapshot) {
    io.to(roomId).emit('roomSnapshot', snapshot)
    io.to(roomId).emit('auctionEnded', {
      deleted: false,
      showSummarySeconds: POST_AUCTION_SUMMARY_MS / 1000,
      message,
      room: snapshot.room,
      teams: snapshot.teams,
    })
  }

  setTimeout(() => {
    deleteRoomData(roomId).catch((error) => console.error(error))
  }, POST_AUCTION_SUMMARY_MS)
}

const getState = (roomId) => {
  if (!auctions.has(roomId)) {
    auctions.set(roomId, {
      currentPlayerId: null,
      currentBid: 0,
      leadingTeamId: null,
      paused: false,
      timeLeft: 0,
      retentionTimeLeft: 0,
      interval: null,
      retentionInterval: null,
      rtmInterval: null,
      participants: new Map(),
      advancing: false,
      rtm: null,
    })
  }
  return auctions.get(roomId)
}

const clearTimer = (state) => {
  if (state.interval) clearInterval(state.interval)
  state.interval = null
}

const clearRetentionTimer = (state) => {
  if (state.retentionInterval) clearInterval(state.retentionInterval)
  state.retentionInterval = null
}

const clearRtmTimer = (state) => {
  if (state.rtmInterval) clearInterval(state.rtmInterval)
  state.rtmInterval = null
}

const nextAvailablePlayer = (room) => {
  const used = new Set([...room.soldPlayerIds.map(String), ...room.unsoldPlayerIds.map(String)])
  return room.playerOrder.find((id) => !used.has(id.toString()))
}

const rebalanceRetentions = async (roomId, team) => {
  const room = await Room.findOne({ roomId })
  const retained = await Purchase.find({ roomId, teamId: team._id, status: 'Retained' })
  const retainedByPlayerId = new Map(retained.map((purchase) => [purchase.playerId.toString(), purchase]))
  const squadPlayerIds = new Set((team.squad || []).map((squadPlayer) => squadPlayer.playerId.toString()))

  let nextTotal = 0
  await Promise.all(
    (team.squad || []).map(async (squadPlayer, index) => {
      const nextPrice = RETENTION_COSTS[index] || 0
      nextTotal += nextPrice
      squadPlayer.soldPrice = nextPrice
      const purchase = retainedByPlayerId.get(squadPlayer.playerId.toString())
      if (purchase) {
        purchase.soldPrice = nextPrice
        await purchase.save()
      }
    }),
  )
  await Promise.all(retained.filter((purchase) => !squadPlayerIds.has(purchase.playerId.toString())).map((purchase) => purchase.deleteOne()))

  team.purse = (room?.settings?.purseAmount || 10000) - nextTotal
  await team.save()
}

const advanceToNextPlayer = async (io, roomId) => {
  const state = getState(roomId)
  if (state.advancing) return
  state.advancing = true
  try {
    const room = await Room.findOne({ roomId })
    if (!room || room.status !== 'Live') return
    const playerId = nextAvailablePlayer(room)
    if (!playerId) {
      await finishAuctionWithSummary(io, roomId, 'Auction completed. Showing final squads for 2 minutes.')
      return
    }
    state.currentPlayerId = playerId.toString()
    const player = await Player.findById(playerId)
    state.currentBid = player.basePrice
    state.leadingTeamId = null
    state.paused = false
    state.timeLeft = Number(room.settings.timerSeconds) || 15
    startTimer(io, roomId)
    await emitSnapshot(io, roomId)
  } finally {
    state.advancing = false
  }
}

const beginLiveAuction = async (io, roomId) => {
  const state = getState(roomId)
  clearRetentionTimer(state)
  const room = await Room.findOne({ roomId })
  if (!room || room.status === 'Live') return
  room.status = 'Live'
  await room.save()
  state.retentionTimeLeft = 0
  io.to(roomId).emit('auctionStarted')
  await advanceToNextPlayer(io, roomId)
}

const startRetentionTimer = (io, roomId) => {
  const state = getState(roomId)
  clearRetentionTimer(state)
  state.retentionInterval = setInterval(async () => {
    state.retentionTimeLeft -= 1
    io.to(roomId).emit('retentionTick', { timeLeft: state.retentionTimeLeft })
    if (state.retentionTimeLeft <= 0) {
      await beginLiveAuction(io, roomId)
    }
  }, 1000)
}

const startAuction = async (io, roomId) => {
  const room = await Room.findOne({ roomId })
  if (!room || room.status !== 'Waiting') return
  const state = getState(roomId)
  room.status = 'Retention'
  room.settings.retentionSeconds = RETENTION_SECONDS
  await room.save()
  state.retentionTimeLeft = RETENTION_SECONDS
  io.to(roomId).emit('retentionStarted', { timeLeft: RETENTION_SECONDS })
  startRetentionTimer(io, roomId)
  await emitSnapshot(io, roomId)
}

const maybeAutoStart = async (io, roomId) => {
  const state = getState(roomId)
  const participantCount = new Set([...state.participants.values()].map((participant) => participant.id)).size
  if (participantCount >= AUTO_START_PLAYERS) await startAuction(io, roomId)
}

const clearCurrentAuction = (state) => {
  clearRtmTimer(state)
  state.currentPlayerId = null
  state.currentBid = 0
  state.leadingTeamId = null
  state.timeLeft = 0
  state.rtm = null
}

const scheduleNextPlayer = async (io, roomId) => {
  await emitSnapshot(io, roomId)
  const updatedRoom = await Room.findOne({ roomId })
  if (updatedRoom?.status === 'Live') {
    setTimeout(() => {
      advanceToNextPlayer(io, roomId).catch((error) => console.error(error))
    }, 1800)
  }
}

const sellPlayerToTeam = async (io, roomId, room, player, team, soldPrice, status = 'Sold') => {
  const limitError = getTeamLimitError(team, player)
  if (limitError) throw new Error(limitError)
  team.purse -= soldPrice
  team.squad.push({
    playerId: player._id,
    name: player.name,
    role: player.role,
    country: player.country,
    isForeign: Boolean(player.isForeign),
    soldPrice,
  })
  await team.save()
  room.soldPlayerIds.addToSet(player._id)
  await Purchase.create({ roomId, playerId: player._id, teamId: team._id, soldPrice, status })
  await room.save()
  io.to(roomId).emit('playerSold', { player, team: serializeTeam(team), soldPrice, rtm: status === 'Sold' && player.previousTeam === team.teamName })
  io.to(roomId).emit('teamUpdated', serializeTeam(team))
  await sendSystemMessage(io, roomId, `${player.name} ${status === 'Retained' ? 'retained by' : 'sold to'} ${team.teamName} for ${soldPrice ? `Rs ${Number(soldPrice / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })} Cr` : '0'}`)
}

const getRetainedCount = async (roomId, teamId) => Purchase.countDocuments({ roomId, teamId, status: 'Retained' })

const getRtmLeft = async (roomId, team) => {
  const retainedCount = await getRetainedCount(roomId, team._id)
  return Math.max(5 - retainedCount - (team.rtmUsed || 0), 0)
}

const emitRtmSkipped = (io, roomId, player, reason) => {
  io.to(roomId).emit('rtmSkipped', { playerName: player.name, previousTeamName: player.previousTeam, reason })
}

const maybeStartRtm = async (io, roomId, room, player, winningTeam, soldPrice) => {
  if (!player.previousTeam || player.previousTeam === winningTeam.teamName) return false
  const previousTeam = await Team.findOne({ roomId, teamName: player.previousTeam })
  if (!previousTeam) {
    emitRtmSkipped(io, roomId, player, 'previous team was not found')
    return false
  }
  if (!previousTeam.ownerId) {
    emitRtmSkipped(io, roomId, player, 'previous team has no owner')
    return false
  }
  const rtmLeft = await getRtmLeft(roomId, previousTeam)
  if (rtmLeft <= 0) {
    emitRtmSkipped(io, roomId, player, 'no RTM cards left')
    return false
  }
  if (previousTeam.purse <= soldPrice) {
    emitRtmSkipped(io, roomId, player, 'previous team has insufficient purse')
    return false
  }
  const limitError = getTeamLimitError(previousTeam, player)
  if (limitError) {
    emitRtmSkipped(io, roomId, player, limitError)
    return false
  }

  const state = getState(roomId)
  state.rtm = {
    stage: 'askPrevious',
    playerId: player._id.toString(),
    playerName: player.name,
    previousTeamId: previousTeam._id.toString(),
    previousTeamName: previousTeam.teamName,
    winningTeamId: winningTeam._id.toString(),
    winningTeamName: winningTeam.teamName,
    currentPrice: soldPrice,
    finalPrice: null,
    timeLeft: RTM_SECONDS,
  }
  state.timeLeft = 0
  console.log(`RTM started: ${player.name} (${previousTeam.teamName}) after ${winningTeam.teamName} won at ${soldPrice}`)
  io.to(roomId).emit('rtmStarted', state.rtm)
  startRtmTimer(io, roomId)
  await emitSnapshot(io, roomId)
  return true
}

const completeRtmSale = async (io, roomId, buyerTeamId, soldPrice, useRtm = false) => {
  const state = getState(roomId)
  const room = await Room.findOne({ roomId })
  const player = state.rtm?.playerId ? await Player.findById(state.rtm.playerId) : null
  const team = await Team.findOne({ _id: buyerTeamId, roomId })
  if (!room || !player || !team) return
  if (team.purse < soldPrice) {
    const winningTeam = await Team.findOne({ _id: state.rtm.winningTeamId, roomId })
    if (!winningTeam || winningTeam.purse < state.rtm.currentPrice) return
    await sellPlayerToTeam(io, roomId, room, player, winningTeam, state.rtm.currentPrice)
  } else {
    if (useRtm) team.rtmUsed = (team.rtmUsed || 0) + 1
    await sellPlayerToTeam(io, roomId, room, player, team, soldPrice)
  }
  clearCurrentAuction(state)
  await scheduleNextPlayer(io, roomId)
}

const handleRtmTimeout = async (io, roomId) => {
  const state = getState(roomId)
  if (!state.rtm) return
  const rtm = { ...state.rtm }
  io.to(roomId).emit('rtmTimedOut', rtm)
  if (rtm.stage === 'askPrevious') {
    await completeRtmSale(io, roomId, rtm.winningTeamId, rtm.currentPrice)
    return
  }
  if (rtm.stage === 'setNewPrice') {
    await completeRtmSale(io, roomId, rtm.previousTeamId, rtm.currentPrice, true)
    return
  }
  if (rtm.stage === 'matchNewPrice') {
    await completeRtmSale(io, roomId, rtm.previousTeamId, rtm.finalPrice || rtm.currentPrice, true)
  }
}

const startRtmTimer = (io, roomId) => {
  const state = getState(roomId)
  clearRtmTimer(state)
  if (!state.rtm) return
  state.rtm.timeLeft = RTM_SECONDS
  state.rtmInterval = setInterval(async () => {
    if (!state.rtm) return clearRtmTimer(state)
    state.rtm.timeLeft -= 1
    io.to(roomId).emit('rtmTick', { timeLeft: state.rtm.timeLeft })
    if (state.rtm.timeLeft <= 0) {
      clearRtmTimer(state)
      await handleRtmTimeout(io, roomId)
    }
  }, 1000)
}

const finishPlayer = async (io, roomId, forcedStatus) => {
  const state = getState(roomId)
  const room = await Room.findOne({ roomId })
  if (!room || !state.currentPlayerId) return

  clearTimer(state)
  const player = await Player.findById(state.currentPlayerId)

  if (forcedStatus === 'Unsold' || !state.leadingTeamId) {
    room.unsoldPlayerIds.addToSet(player._id)
    await Purchase.create({ roomId, playerId: player._id, soldPrice: 0, status: 'Unsold' })
    await room.save()
    io.to(roomId).emit('playerUnsold', { player })
    await sendSystemMessage(io, roomId, `${player.name} went unsold`)
  } else {
    const team = await Team.findById(state.leadingTeamId)
    if (team) {
      state.timeLeft = 0
      io.to(roomId).emit('timerTick', { timeLeft: 0 })
      await wait(RTM_CHECK_DELAY_MS)
      const rtmStarted = await maybeStartRtm(io, roomId, room, player, team, state.currentBid)
      if (rtmStarted) return
      await sellPlayerToTeam(io, roomId, room, player, team, state.currentBid)
    }
  }

  clearCurrentAuction(state)
  await scheduleNextPlayer(io, roomId)
}

const startTimer = (io, roomId) => {
  const state = getState(roomId)
  clearTimer(state)
  state.interval = setInterval(async () => {
    if (state.paused) return
    state.timeLeft -= 1
    io.to(roomId).emit('timerTick', { timeLeft: state.timeLeft })
    if (state.timeLeft <= 0) await finishPlayer(io, roomId)
  }, 1000)
}

const requireHost = async (socket, roomId) => {
  const room = await Room.findOne({ roomId })
  return room && room.hostKey === socket.data.hostKey && room.hostClientId === socket.data.clientId
}

export function registerAuctionSocket(io) {
  io.use((socket, next) => {
    const { clientId, name, hostKey } = socket.handshake.auth || {}
    socket.data.clientId = clientId || socket.id
    socket.data.name = String(name || 'Auction Guest').slice(0, 40)
    socket.data.hostKey = hostKey
    next()
  })

  io.on('connection', (socket) => {
    socket.on('joinRoom', async ({ roomId, mode = 'participant' }) => {
      const room = await Room.findOne({ roomId })
      if (!room) return socket.emit('socketError', { message: 'Room not found' })
      if (isRoomExpired(room)) {
        await deleteRoomData(roomId)
        return socket.emit('socketError', { message: 'Room expired after 5 hours and was deleted' })
      }
      socket.join(roomId)
      const state = getState(roomId)
      const alreadyJoined = state.participants.has(socket.id)
      const ownedTeam = await Team.findOne({ roomId, ownerId: socket.data.clientId })
      const participantMode = ownedTeam || room.status === 'Waiting' ? mode : 'spectator'
      state.participants.set(socket.id, {
        ...publicUser(socket),
        mode: participantMode,
        teamId: ownedTeam?._id.toString(),
        teamName: ownedTeam?.teamName,
      })
      if (!alreadyJoined) await Message.create({ roomId, userId: socket.data.clientId, name: socket.data.name, message: `${socket.data.name} joined`, system: true })
      io.to(roomId).emit('participantsUpdated', [...state.participants.values()])
      if (!alreadyJoined) io.to(roomId).emit('sendMessage', { name: 'Auction Desk', message: `${socket.data.name} joined`, system: true, createdAt: new Date() })
      await emitSnapshot(io, roomId)
      await maybeAutoStart(io, roomId)
    })

    socket.on('leaveRoom', async ({ roomId }) => {
      socket.leave(roomId)
      const state = getState(roomId)
      state.participants.delete(socket.id)
      io.to(roomId).emit('participantsUpdated', [...state.participants.values()])
    })

    socket.on('chooseTeam', async ({ roomId, teamId }) => {
      const room = await Room.findOne({ roomId })
      if (!room || !['Waiting', 'Retention', 'Live'].includes(room.status)) return socket.emit('socketError', { message: 'Teams cannot be chosen in this room' })
      const team = await Team.findOne({ _id: teamId, roomId })
      if (!team) return socket.emit('socketError', { message: 'Team not found' })
      if (room.status !== 'Waiting') {
        const ownedTeam = await Team.findOne({ roomId, ownerId: socket.data.clientId })
        if (ownedTeam && ownedTeam._id.toString() !== team._id.toString()) return socket.emit('socketError', { message: 'You cannot change teams after the auction starts' })
        if (!ownedTeam && team.ownerId) return socket.emit('socketError', { message: 'That team is already taken' })
        if (!ownedTeam) {
          team.ownerId = socket.data.clientId
          await team.save()
        }
        const state = getState(roomId)
        const participant = state.participants.get(socket.id)
        if (participant) state.participants.set(socket.id, { ...participant, mode: 'participant', teamId: team._id.toString(), teamName: team.teamName })
        io.to(roomId).emit('participantsUpdated', [...state.participants.values()])
        await emitSnapshot(io, roomId)
        return
      }
      if (team.ownerId === socket.data.clientId) {
        team.ownerId = undefined
        await team.save()
        const state = getState(roomId)
        const participant = state.participants.get(socket.id)
        if (participant) state.participants.set(socket.id, { ...participant, teamId: undefined, teamName: undefined })
        io.to(roomId).emit('participantsUpdated', [...state.participants.values()])
        await emitSnapshot(io, roomId)
        return
      }
      if (team.ownerId && team.ownerId !== socket.data.clientId) return socket.emit('socketError', { message: 'That team is already taken' })
      await Team.updateMany({ roomId, ownerId: socket.data.clientId }, { $unset: { ownerId: 1 } })
      team.ownerId = socket.data.clientId
      await team.save()
      const state = getState(roomId)
      const participant = state.participants.get(socket.id)
      if (participant) state.participants.set(socket.id, { ...participant, mode: 'participant', teamId: team._id.toString(), teamName: team.teamName })
      io.to(roomId).emit('participantsUpdated', [...state.participants.values()])
      await emitSnapshot(io, roomId)
    })

    socket.on('unretainPlayer', async ({ roomId, teamId, playerId }) => {
      const room = await Room.findOne({ roomId })
      if (!room || room.status !== 'Retention') return socket.emit('socketError', { message: 'Retention window is not active' })

      const team = await Team.findOne({ _id: teamId, roomId })
      if (!team || team.ownerId !== socket.data.clientId) return socket.emit('socketError', { message: 'You can unretain only for your selected team' })

      const purchase = await Purchase.findOne({ roomId, teamId, playerId, status: 'Retained' })
      if (!purchase) return socket.emit('socketError', { message: 'Retained player not found' })

      team.squad = team.squad.filter((item) => item.playerId.toString() !== playerId.toString())
      room.soldPlayerIds = room.soldPlayerIds.filter((id) => id.toString() !== playerId.toString())
      await room.save()
      await purchase.deleteOne()
      await rebalanceRetentions(roomId, team)
      io.to(roomId).emit('teamUpdated', serializeTeam(team))
      await emitSnapshot(io, roomId)
    })

    socket.on('sendMessage', async ({ roomId, message }) => {
      if (!message?.trim()) return
      const saved = await Message.create({ roomId, userId: socket.data.clientId, name: socket.data.name, message: message.trim().slice(0, 500) })
      io.to(roomId).emit('sendMessage', saved)
    })

    socket.on('retainPlayer', async ({ roomId, teamId, playerId }) => {
      const room = await Room.findOne({ roomId })
      if (!room || room.status !== 'Retention') return socket.emit('socketError', { message: 'Retention window is not active' })

      const team = await Team.findOne({ _id: teamId, roomId })
      if (!team || team.ownerId !== socket.data.clientId) return socket.emit('socketError', { message: 'You can retain only for your selected team' })
      await rebalanceRetentions(roomId, team)
      const retainedCount = team.squad?.length || 0
      if (retainedCount >= RETENTION_COSTS.length) return socket.emit('socketError', { message: 'Maximum 5 retentions allowed' })

      const player = await Player.findById(playerId)
      if (!player || player.previousTeam !== team.teamName) return socket.emit('socketError', { message: 'This player is not eligible for your team retention' })
      if (room.soldPlayerIds.map(String).includes(player._id.toString())) return socket.emit('socketError', { message: 'Player is already retained or sold' })
      const limitError = getTeamLimitError(team, player)
      if (limitError) return socket.emit('socketError', { message: limitError })

      const retainCost = RETENTION_COSTS[retainedCount]
      if (team.purse < retainCost) return socket.emit('socketError', { message: 'Insufficient purse for retention' })

      team.purse -= retainCost
      team.squad.push({
        playerId: player._id,
        name: player.name,
        role: player.role,
        country: player.country,
        isForeign: Boolean(player.isForeign),
        soldPrice: retainCost,
      })
      room.soldPlayerIds.addToSet(player._id)
      await team.save()
      await room.save()
      await Purchase.create({ roomId, playerId: player._id, teamId: team._id, soldPrice: retainCost, status: 'Retained' })
      io.to(roomId).emit('playerSold', { player, team: serializeTeam(team), soldPrice: retainCost, retained: true })
      io.to(roomId).emit('teamUpdated', serializeTeam(team))
      await sendSystemMessage(io, roomId, `${player.name} retained by ${team.teamName} for Rs ${Number(retainCost / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })} Cr`)
      await emitSnapshot(io, roomId)
    })

    socket.on('rtmDecision', async ({ roomId, accept }) => {
      const state = getState(roomId)
      if (state.rtm?.stage !== 'askPrevious') return socket.emit('socketError', { message: 'No RTM decision is waiting' })
      const previousTeam = await Team.findOne({ _id: state.rtm.previousTeamId, roomId })
      if (!previousTeam || previousTeam.ownerId !== socket.data.clientId) return socket.emit('socketError', { message: 'Only the previous team can answer RTM' })
      clearRtmTimer(state)
      if (!accept) {
        await completeRtmSale(io, roomId, state.rtm.winningTeamId, state.rtm.currentPrice)
        return
      }
      state.rtm.stage = 'setNewPrice'
      state.rtm.timeLeft = RTM_SECONDS
      io.to(roomId).emit('rtmPriceRequested', state.rtm)
      startRtmTimer(io, roomId)
      await emitSnapshot(io, roomId)
    })

    socket.on('rtmNewPrice', async ({ roomId, amount }) => {
      const state = getState(roomId)
      if (state.rtm?.stage !== 'setNewPrice') return socket.emit('socketError', { message: 'No RTM price is waiting' })
      const winningTeam = await Team.findOne({ _id: state.rtm.winningTeamId, roomId })
      if (!winningTeam || winningTeam.ownerId !== socket.data.clientId) return socket.emit('socketError', { message: 'Only the auction-winning team can set the RTM price' })
      const nextAmount = Number(amount)
      if (!Number.isFinite(nextAmount) || nextAmount < state.rtm.currentPrice || winningTeam.purse < nextAmount) return socket.emit('socketError', { message: 'Enter an affordable price at or above the winning bid' })
      clearRtmTimer(state)
      state.rtm.finalPrice = nextAmount
      state.rtm.stage = 'matchNewPrice'
      state.rtm.timeLeft = RTM_SECONDS
      io.to(roomId).emit('rtmMatchRequested', state.rtm)
      startRtmTimer(io, roomId)
      await emitSnapshot(io, roomId)
    })

    socket.on('rtmNoRaise', async ({ roomId }) => {
      const state = getState(roomId)
      if (state.rtm?.stage !== 'setNewPrice') return socket.emit('socketError', { message: 'No RTM price is waiting' })
      const winningTeam = await Team.findOne({ _id: state.rtm.winningTeamId, roomId })
      if (!winningTeam || winningTeam.ownerId !== socket.data.clientId) return socket.emit('socketError', { message: 'Only the auction-winning team can answer the RTM price' })
      clearRtmTimer(state)
      await completeRtmSale(io, roomId, state.rtm.previousTeamId, state.rtm.currentPrice, true)
    })

    socket.on('rtmMatch', async ({ roomId, accept }) => {
      const state = getState(roomId)
      if (state.rtm?.stage !== 'matchNewPrice') return socket.emit('socketError', { message: 'No RTM match is waiting' })
      const previousTeam = await Team.findOne({ _id: state.rtm.previousTeamId, roomId })
      if (!previousTeam || previousTeam.ownerId !== socket.data.clientId) return socket.emit('socketError', { message: 'Only the previous team can match RTM' })
      const finalPrice = state.rtm.finalPrice || state.rtm.currentPrice
      if (accept) {
        if (previousTeam.purse < finalPrice) return socket.emit('socketError', { message: 'Insufficient purse to use RTM at this price' })
        clearRtmTimer(state)
        await completeRtmSale(io, roomId, previousTeam._id, finalPrice, true)
        return
      }
      clearRtmTimer(state)
      await completeRtmSale(io, roomId, state.rtm.winningTeamId, finalPrice)
    })

    socket.on('auctionStarted', async ({ roomId }) => {
      if (!(await requireHost(socket, roomId))) return
      await startAuction(io, roomId)
    })

    socket.on('skipPlayer', async ({ roomId }) => {
      if (getState(roomId).rtm) return socket.emit('socketError', { message: 'Finish the RTM decision before skipping' })
      if (await requireHost(socket, roomId)) await finishPlayer(io, roomId, 'Unsold')
    })

    socket.on('newBid', async ({ roomId, teamId, amount }) => {
      const room = await Room.findOne({ roomId })
      const state = getState(roomId)
      const team = await Team.findById(teamId)
      const player = state.currentPlayerId ? await Player.findById(state.currentPlayerId) : null
      if (!room || !team || !player || state.paused || state.rtm) return
      if (team.roomId !== roomId || team.ownerId !== socket.data.clientId) return socket.emit('socketError', { message: 'You can bid only for your selected team' })
      if (state.leadingTeamId === team._id.toString()) return socket.emit('socketError', { message: 'You are already leading this player' })
      const limitError = getTeamLimitError(team, player)
      if (limitError) return socket.emit('socketError', { message: limitError })
      const nextAmount = Number(amount)
      const minBid = state.leadingTeamId ? getMinNextBid(state.currentBid, player) : player.basePrice
      if (!Number.isFinite(nextAmount) || nextAmount !== minBid || team.purse < nextAmount) return socket.emit('socketError', { message: 'Bid the next increment amount only' })
      state.currentBid = nextAmount
      state.leadingTeamId = team._id.toString()
      state.timeLeft = room.settings.timerSeconds
      io.to(roomId).emit('bidUpdate', { currentBid: nextAmount, leadingTeamId: state.leadingTeamId, teamName: team.teamName })
      await emitSnapshot(io, roomId)
    })

    socket.on('timerUpdated', async ({ roomId, timerSeconds }) => {
      if (!(await requireHost(socket, roomId))) return
      const nextTimer = Math.max(5, Math.min(Number(timerSeconds) || 15, 120))
      const room = await Room.findOne({ roomId })
      if (!room) return
      room.settings.timerSeconds = nextTimer
      await room.save()
      const state = getState(roomId)
      if (state.currentPlayerId) state.timeLeft = nextTimer
      io.to(roomId).emit('timerUpdated', { timerSeconds: nextTimer, timeLeft: state.timeLeft })
      await emitSnapshot(io, roomId)
    })

    socket.on('auctionPaused', async ({ roomId }) => {
      if (!(await requireHost(socket, roomId))) return
      getState(roomId).paused = true
      io.to(roomId).emit('auctionPaused')
      await emitSnapshot(io, roomId)
    })

    socket.on('auctionResumed', async ({ roomId }) => {
      if (!(await requireHost(socket, roomId))) return
      getState(roomId).paused = false
      io.to(roomId).emit('auctionResumed')
      await emitSnapshot(io, roomId)
    })

    socket.on('auctionEnded', async ({ roomId }) => {
      if (!(await requireHost(socket, roomId))) return
      await finishAuctionWithSummary(io, roomId, 'Host ended the auction. Showing final squads for 2 minutes.')
    })

    socket.on('kickParticipant', async ({ roomId, participantId }) => {
      if (!(await requireHost(socket, roomId))) return
      const state = getState(roomId)
      const kickedSocketIds = [...state.participants.entries()]
        .filter(([, participant]) => participant.id === participantId)
        .map(([socketId]) => socketId)
      if (kickedSocketIds.length === 0) return

      await Team.updateMany({ roomId, ownerId: participantId }, { $unset: { ownerId: 1 } })
      kickedSocketIds.forEach((socketId) => {
        state.participants.delete(socketId)
        const kickedSocket = io.sockets.sockets.get(socketId)
        kickedSocket?.emit('kickedFromRoom', { message: 'Host removed you from the room.' })
        kickedSocket?.leave(roomId)
      })
      io.to(roomId).emit('participantsUpdated', [...state.participants.values()])
      await emitSnapshot(io, roomId)
    })

    socket.on('disconnecting', () => {
      socket.rooms.forEach((roomId) => {
        const state = auctions.get(roomId)
        if (state?.participants) {
          state.participants.delete(socket.id)
          io.to(roomId).emit('participantsUpdated', [...state.participants.values()])
        }
      })
    })
  })
}
