import { Router } from 'express'
import { Player } from '../models/Player.js'

const router = Router()

router.get('/', async (req, res) => {
  const query = req.query.role ? { role: req.query.role } : {}
  const players = await Player.find(query).sort({ role: 1, name: 1 })
  res.json(players)
})

export default router
