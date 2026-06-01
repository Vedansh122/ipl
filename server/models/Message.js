import mongoose from 'mongoose'

const messageSchema = new mongoose.Schema(
  {
    roomId: { type: String, required: true },
    userId: String,
    name: String,
    message: { type: String, required: true },
    system: { type: Boolean, default: false },
  },
  { timestamps: true },
)

export const Message = mongoose.model('Message', messageSchema)
