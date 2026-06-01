import mongoose from 'mongoose'

const roomSchema = new mongoose.Schema(
  {
    roomId: { type: String, required: true, unique: true },
    roomName: { type: String, required: true },
    hostName: { type: String, required: true },
    hostClientId: { type: String, required: true },
    hostKey: { type: String, required: true },
    status: { type: String, enum: ['Waiting', 'Retention', 'Live', 'Completed'], default: 'Waiting' },
    isPublic: { type: Boolean, default: true },
    playerOrder: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Player' }],
    soldPlayerIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Player' }],
    unsoldPlayerIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Player' }],
    settings: {
      teamCount: { type: Number, default: 10 },
      purseAmount: { type: Number, default: 10000 },
      minIncrement: { type: Number, default: 10 },
      timerSeconds: { type: Number, default: 15 },
      retentionSeconds: { type: Number, default: 180 },
      playerSet: { type: String, default: 'Demo IPL Mega Set' },
    },
  },
  { timestamps: true },
)

export const Room = mongoose.model('Room', roomSchema)
