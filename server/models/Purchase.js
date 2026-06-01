import mongoose from 'mongoose'

const purchaseSchema = new mongoose.Schema(
  {
    roomId: { type: String, required: true },
    playerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Player', required: true },
    teamId: { type: mongoose.Schema.Types.ObjectId, ref: 'Team' },
    soldPrice: { type: Number, default: 0 },
    status: { type: String, enum: ['Sold', 'Unsold', 'Retained'], required: true },
  },
  { timestamps: true },
)

export const Purchase = mongoose.model('Purchase', purchaseSchema)
