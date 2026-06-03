import mongoose from 'mongoose'

const squadPlayerSchema = new mongoose.Schema(
  {
    playerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Player' },
    name: String,
    role: String,
    country: String,
    isForeign: Boolean,
    soldPrice: Number,
  },
  { _id: false },
)

const teamSchema = new mongoose.Schema(
  {
    roomId: { type: String, required: true },
    teamId: String,
    teamName: { type: String, required: true },
    color: String,
    ownerId: String,
    purse: { type: Number, required: true },
    rtmUsed: { type: Number, default: 0 },
    totalSlots: { type: Number, default: 25 },
    squad: [squadPlayerSchema],
  },
  { timestamps: true },
)

export const Team = mongoose.model('Team', teamSchema)
