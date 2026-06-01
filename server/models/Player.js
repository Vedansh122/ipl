import mongoose from 'mongoose'

const playerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    role: { type: String, enum: ['Batter', 'Bowler', 'All-Rounder', 'Wicketkeeper'], required: true },
    country: { type: String, required: true },
    basePrice: { type: Number, required: true },
    iplTeam: String,
    previousTeam: String,
    isForeign: Boolean,
  },
  { timestamps: true },
)

export const Player = mongoose.model('Player', playerSchema)
