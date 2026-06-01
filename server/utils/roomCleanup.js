import { Message } from '../models/Message.js'
import { Purchase } from '../models/Purchase.js'
import { Room } from '../models/Room.js'
import { Team } from '../models/Team.js'

export const ROOM_TTL_MS = 5 * 60 * 60 * 1000

export const getActiveRoomCutoff = () => new Date(Date.now() - ROOM_TTL_MS)

export const getRoomExpiresAt = (room) => new Date(new Date(room.createdAt).getTime() + ROOM_TTL_MS)

export const isRoomExpired = (room) => room?.createdAt && getRoomExpiresAt(room).getTime() <= Date.now()

export const deleteRoomRecords = async (roomId) => {
  await Promise.all([
    Room.deleteOne({ roomId }),
    Team.deleteMany({ roomId }),
    Purchase.deleteMany({ roomId }),
    Message.deleteMany({ roomId }),
  ])
}

export const cleanupExpiredRooms = async () => {
  const expiredRooms = await Room.find({ createdAt: { $lt: getActiveRoomCutoff() } }).select('roomId').lean()
  await Promise.all(expiredRooms.map((room) => deleteRoomRecords(room.roomId)))
  return expiredRooms.length
}
