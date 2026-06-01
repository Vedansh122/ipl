import { Player } from '../models/Player.js'
import { seedPlayers } from '../data/players.js'

export async function seedDefaultPlayers() {
  const count = await Player.countDocuments()
  if (count === 0) {
    await Player.insertMany(seedPlayers)
    return
  }
  await Promise.all(
    seedPlayers.map((player) =>
      Player.updateOne(
        { name: player.name },
        {
          $set: {
            role: player.role,
            country: player.country,
            basePrice: player.basePrice,
            iplTeam: player.iplTeam,
            previousTeam: player.previousTeam,
            isForeign: player.isForeign,
          },
        },
        { upsert: true },
      ),
    ),
  )
}
