import { useCallback, useEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import {
  BadgeIndianRupee,
  Copy,
  Crown,
  DoorOpen,
  History,
  List,
  MessageCircle,
  Pause,
  Play,
  Radio,
  SkipForward,
  Sparkles,
  Timer,
  Trophy,
  UserX,
  Users,
} from 'lucide-react'

const API_URL = import.meta.env.VITE_API_URL || ''
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || API_URL || window.location.origin
const DEFAULT_TEAM_COUNT = 10
const DEFAULT_PURSE_AMOUNT = 10000
const MAX_CACHED_UPCOMING = 80

const makeClientId = () => crypto.randomUUID?.() || `client-${Date.now()}-${Math.random()}`
const money = (value) => {
  const amount = Number(value || 0) / 100
  return `Rs ${amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })} Cr`
}
const getBidIncrement = (amount = 0) => {
  if (amount < 200) return 10
  if (amount < 500) return 20
  if (amount < 1000) return 25
  return 50
}

function loadIdentity() {
  const stored = localStorage.getItem('auctionIdentity')
  if (stored) return JSON.parse(stored)
  const identity = { id: makeClientId(), name: `Fan ${Math.floor(1000 + Math.random() * 9000)}` }
  localStorage.setItem('auctionIdentity', JSON.stringify(identity))
  return identity
}

function saveIdentity(identity) {
  localStorage.setItem('auctionIdentity', JSON.stringify(identity))
}

function getRoomFromPath() {
  const match = window.location.pathname.match(/^\/room\/([A-Z0-9]+)$/i)
  if (!match) return null
  const roomId = match[1].toUpperCase()
  const saved = JSON.parse(localStorage.getItem(`auctionRoom:${roomId}`) || '{}')
  return { roomId, mode: saved.mode || 'participant', hostKey: saved.hostKey }
}

function saveActiveRoom(room) {
  if (!room?.roomId) return
  const current = JSON.parse(localStorage.getItem(`auctionRoom:${room.roomId}`) || '{}')
  localStorage.setItem(`auctionRoom:${room.roomId}`, JSON.stringify({ ...current, ...room }))
}

function roomPath(roomId) {
  return `/room/${roomId}`
}

function loadCachedUpcoming(roomId) {
  try {
    return JSON.parse(localStorage.getItem(`auctionUpcoming:${roomId}`) || '[]')
  } catch {
    return []
  }
}

function api(path, options = {}) {
  return fetch(`${API_URL}/api${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  })
    .catch((error) => {
      throw new Error(`Unable to reach API at ${API_URL || 'same origin'}. Start it with npm run api, then refresh. (${error.message})`)
    })
    .then(async (res) => {
    const contentType = res.headers.get('content-type') || ''
    const data = contentType.includes('application/json') ? await res.json() : { message: await res.text() }
    if (!res.ok) throw new Error(data.message || 'Request failed')
    return data
  })
}

function Stat({ label, value, icon: Icon }) {
  return (
    <div className="glass rounded-lg p-3">
      <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-slate-200/70">
        <Icon size={16} />
        {label}
      </div>
      <div className="mt-1 text-xl font-semibold text-white">{value}</div>
    </div>
  )
}

function Home({ identity, setIdentity, setActiveRoom }) {
  const [rooms, setRooms] = useState({ waiting: [], live: [], completed: [] })
  const [players, setPlayers] = useState([])
  const [joinCode, setJoinCode] = useState('')
  const [error, setError] = useState('')
  const [creating, setCreating] = useState(false)
  const [roomForm, setRoomForm] = useState({
    roomName: 'Sunday Super Auction',
    isPublic: true,
    timerSeconds: 15,
  })

  useEffect(() => {
    let active = true
    Promise.all([api('/rooms/public'), api('/players')])
      .then(([publicRooms, playerList]) => {
        if (!active) return
        setRooms(publicRooms)
        setPlayers(playerList)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  const updateName = (name) => {
    const next = { ...identity, name }
    setIdentity(next)
    saveIdentity(next)
  }

  const createRoom = async () => {
    setError('')
    setCreating(true)
    try {
      const data = await api('/rooms', {
        method: 'POST',
        body: JSON.stringify({ ...roomForm, hostName: identity.name, hostClientId: identity.id }),
      })
      setActiveRoom({ roomId: data.room.roomId, mode: 'participant', hostKey: data.hostKey })
    } catch (err) {
      setError(err.message)
    } finally {
      setCreating(false)
    }
  }

  const joinRoom = (roomId, mode = 'participant') => {
    if (!roomId) return
    setActiveRoom({ roomId: roomId.toUpperCase(), mode })
  }

  const roomList = [
    ['Public Rooms', rooms.waiting, DoorOpen],
    ['Ongoing Auctions', rooms.live, Radio],
    ['Completed Auctions', rooms.completed, Trophy],
  ]

  return (
    <main className="glow-bg min-h-screen px-4 py-5 text-slate-50 md:px-8">
      <nav className="mx-auto flex max-w-7xl flex-col items-stretch gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="grid size-11 place-items-center rounded-lg bg-amber-300 text-slate-950">
            <svg viewBox="0 0 64 64" className="size-7" aria-hidden="true">
              <circle cx="32" cy="32" r="24" fill="#0f172a" />
              <circle cx="32" cy="32" r="16" fill="#fbbf24" />
              <path d="M24 24l16 16M24 40l16-16" stroke="#0f172a" strokeWidth="3" strokeLinecap="round" />
              <path d="M18 14h8M38 14h8M18 50h8M38 50h8" stroke="#f8fafc" strokeWidth="3" strokeLinecap="round" />
              <path d="M14 24l8 8-8 8" stroke="#f8fafc" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M50 24l-8 8 8 8" stroke="#f8fafc" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div>
            <p className="text-sm uppercase tracking-[0.28em] text-amber-200">Cricket Auction</p>
            <h1 className="text-xl font-bold">Auction Arena</h1>
          </div>
        </div>
        <input
          value={identity.name}
          onChange={(event) => updateName(event.target.value)}
          aria-label="Your name"
          className="w-40 rounded-md border border-white/10 bg-white/10 px-3 py-2 text-sm outline-none focus:border-amber-300"
          placeholder="Your name"
        />
      </nav>

      <section className="mx-auto mt-8 grid max-w-7xl gap-6 lg:grid-cols-[1.25fr_0.75fr]">
        <div className="arena-hero overflow-hidden rounded-lg border border-white/10 p-6 shadow-[0_0_60px_rgba(245,158,11,0.14)] md:p-9">
          <div className="max-w-3xl">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-black/30 px-3 py-1 text-sm text-amber-100"><Sparkles size={16} /> No login. Live bidding.</div>
            <h2 className="max-w-2xl text-3xl font-black leading-tight text-white sm:text-4xl md:text-6xl">Run a fast, host-controlled cricket auction night.</h2>
            <p className="mt-4 max-w-2xl text-base text-slate-50/85 md:text-lg">Create a room, share the code, auction players.</p>
            <div className="mt-7">
              <div className="flex rounded-md border border-white/15 bg-black/25 p-1">
                <input value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} placeholder="Room code" className="min-w-0 flex-1 bg-transparent px-3 outline-none" />
                <button onClick={() => joinRoom(joinCode)} className="rounded bg-white px-4 font-bold text-slate-950">Join</button>
              </div>
            </div>
            {error && <p className="mt-3 text-sm text-red-200">{error}</p>}
          </div>
        </div>

        <div className="glass rounded-lg p-5">
          <h3 className="text-xl font-bold">Create Auction Room</h3>
          <p className="mt-1 text-sm text-slate-100/65">The browser that creates the room becomes host. No account is saved.</p>
          <div className="mt-5 grid gap-3">
            <label className="grid gap-1 text-sm text-slate-100/75">
              Room name
              <input placeholder="Example: Sunday Super Auction" className="rounded-md border border-white/10 bg-white/10 px-3 py-3 text-slate-50 outline-none placeholder:text-slate-100/35" value={roomForm.roomName} onChange={(e) => setRoomForm({ ...roomForm, roomName: e.target.value })} />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-md border border-white/10 bg-white/5 px-3 py-3 text-sm text-slate-100/75">
                <span className="block text-xs uppercase tracking-[0.18em] text-amber-200">Teams</span>
                <span className="mt-1 block text-lg font-black text-white">{DEFAULT_TEAM_COUNT}</span>
              </div>
              <div className="rounded-md border border-white/10 bg-white/5 px-3 py-3 text-sm text-slate-100/75">
                <span className="block text-xs uppercase tracking-[0.18em] text-amber-200">Purse</span>
                <span className="mt-1 block text-lg font-black text-white">{money(DEFAULT_PURSE_AMOUNT)}</span>
              </div>
              <div className="rounded-md border border-white/10 bg-white/5 px-3 py-3 text-sm text-slate-100/75">
                <span className="block text-xs uppercase tracking-[0.18em] text-amber-200">Increment</span>
                <span className="mt-1 block text-sm font-bold text-white">0.1 / 0.2 / 0.25 / 0.5 Cr</span>
              </div>
              <label className="grid gap-1 text-sm text-slate-100/75">
                Timer seconds
                <input type="number" min="5" max="120" className="rounded-md border border-white/10 bg-white/10 px-3 py-3 text-slate-50 outline-none" value={roomForm.timerSeconds} onChange={(e) => setRoomForm({ ...roomForm, timerSeconds: e.target.value })} />
              </label>
            </div>
            <label className="flex items-center justify-between rounded-md bg-black/20 px-3 py-3 text-sm">
              <span>
                Public room
                <span className="block text-xs text-slate-100/45">Show this room on the home page for anyone to join.</span>
              </span>
              <input type="checkbox" checked={roomForm.isPublic} onChange={(e) => setRoomForm({ ...roomForm, isPublic: e.target.checked })} />
            </label>
            <button disabled={creating} onClick={createRoom} className="rounded-md bg-amber-300 px-5 py-3 font-bold text-slate-950 disabled:cursor-wait disabled:opacity-60">{creating ? 'Creating...' : 'Create Room'}</button>
          </div>
        </div>
      </section>

      <section className="mx-auto mt-6 grid max-w-7xl grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Waiting" value={rooms.waiting.length} icon={DoorOpen} />
        <Stat label="Live" value={rooms.live.length} icon={Radio} />
        <Stat label="Players" value={players.length} icon={Users} />
        <Stat label="Completed" value={rooms.completed.length} icon={History} />
      </section>

      <section className="mx-auto mt-6 grid max-w-7xl gap-5 lg:grid-cols-3">
        {roomList.map(([title, list, Icon]) => (
          <div key={title} className="glass rounded-lg p-5">
            <h3 className="mb-4 flex items-center gap-2 text-lg font-bold"><Icon size={20} /> {title}</h3>
            <div className="grid gap-3">
              {list.length === 0 && <p className="text-sm text-slate-100/60">No rooms yet.</p>}
              {list.map((room) => (
                <button key={room.roomId} onClick={() => joinRoom(room.roomId, room.status === 'Waiting' ? 'participant' : 'spectator')} className="rounded-md border border-white/10 bg-white/[0.04] p-3 text-left hover:border-amber-300">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-semibold">{room.roomName}</span>
                    <span className="rounded bg-amber-300 px-2 py-1 text-xs font-bold text-slate-950">{room.roomId}</span>
                  </div>
                  <p className="mt-1 text-sm text-slate-100/65">{room.settings.teamCount} teams - {money(room.settings.purseAmount)} purse</p>
                </button>
              ))}
            </div>
          </div>
        ))}
      </section>

      <div className="pb-8" />
    </main>
  )
}

function AuctionRoom({ activeRoom, identity, setActiveRoom }) {
  const [snapshot, setSnapshot] = useState(null)
  const [participants, setParticipants] = useState([])
  const [message, setMessage] = useState('')
  const [toast, setToast] = useState('')
  const [selectedTeam, setSelectedTeam] = useState('')
  const [hostTimerSeconds, setHostTimerSeconds] = useState(15)
  const [rtmPrice, setRtmPrice] = useState('')
  const [openTeamId, setOpenTeamId] = useState('')
  const [showUpcoming, setShowUpcoming] = useState(false)
  const [finalSummary, setFinalSummary] = useState(null)
  const [cachedUpcoming] = useState(() => loadCachedUpcoming(activeRoom.roomId))
  const socketRef = useRef(null)
  const chatRef = useRef(null)
  const finalRedirectRef = useRef(null)
  const appendSystemMessage = useCallback((text) => {
    if (!text) return
    setSnapshot((prev) => prev ? {
      ...prev,
      messages: [
        ...(prev.messages || []),
        { name: 'Auction Desk', message: text, system: true, createdAt: new Date().toISOString() },
      ],
    } : prev)
  }, [])

  useEffect(() => {
    api(`/rooms/${activeRoom.roomId}`)
      .then((data) => {
        setSnapshot(data)
        setHostTimerSeconds(data.room?.settings?.timerSeconds || 15)
        const owned = data.teams.find((team) => team.ownerId === identity.id)
        setSelectedTeam(owned?.id || owned?._id || '')
      })
      .catch((err) => {
        setToast(err.message)
        setTimeout(() => setActiveRoom(null), 1200)
      })
  }, [activeRoom.roomId, identity.id, setActiveRoom])

  useEffect(() => {
    const socket = io(SOCKET_URL, { auth: { clientId: identity.id, name: identity.name, hostKey: activeRoom.hostKey } })
    socketRef.current = socket
    const syncRoom = () => {
      socket.emit('joinRoom', activeRoom)
      api(`/rooms/${activeRoom.roomId}`)
        .then((data) => {
          setSnapshot(data)
          setHostTimerSeconds(data.room?.settings?.timerSeconds || 15)
          const owned = data.teams.find((item) => item.ownerId === identity.id)
          setSelectedTeam(owned?.id || owned?._id || '')
        })
        .catch((err) => appendSystemMessage(err.message))
    }
    const syncVisibleRoom = () => {
      if (document.visibilityState === 'visible') syncRoom()
    }
    socket.on('connect', syncRoom)
    document.addEventListener('visibilitychange', syncVisibleRoom)
    socket.on('roomSnapshot', (nextSnapshot) => {
      setSnapshot(nextSnapshot)
      if (nextSnapshot?.room?.settings?.timerSeconds) setHostTimerSeconds(nextSnapshot.room.settings.timerSeconds)
    })
    socket.on('participantsUpdated', setParticipants)
    socket.on('timerTick', ({ timeLeft }) => setSnapshot((prev) => prev ? { ...prev, auction: { ...prev.auction, timeLeft } } : prev))
    socket.on('timerUpdated', ({ timerSeconds, timeLeft }) => {
      setHostTimerSeconds(timerSeconds)
      setSnapshot((prev) => prev ? { ...prev, room: { ...prev.room, settings: { ...prev.room.settings, timerSeconds } }, auction: { ...prev.auction, timeLeft } } : prev)
    })
    socket.on('retentionTick', ({ timeLeft }) => setSnapshot((prev) => prev ? { ...prev, auction: { ...prev.auction, retentionTimeLeft: timeLeft } } : prev))
    socket.on('sendMessage', (msg) => setSnapshot((prev) => prev ? { ...prev, messages: [...(prev.messages || []), msg] } : prev))
    socket.on('socketError', (err) => appendSystemMessage(err.message))
    socket.on('rtmStarted', ({ playerName, previousTeamName }) => appendSystemMessage(`${previousTeamName} can use RTM for ${playerName}`))
    socket.on('rtmSkipped', ({ playerName, previousTeamName, reason }) => appendSystemMessage(`RTM skipped for ${playerName}${previousTeamName ? ` (${previousTeamName})` : ''}: ${reason}`))
    socket.on('rtmPriceRequested', ({ winningTeamName }) => appendSystemMessage(`${winningTeamName} must enter the new RTM price`))
    socket.on('rtmMatchRequested', ({ previousTeamName, finalPrice }) => appendSystemMessage(`${previousTeamName} can match ${money(finalPrice)}`))
    socket.on('rtmTick', ({ timeLeft }) => setSnapshot((prev) => prev?.auction?.rtm ? { ...prev, auction: { ...prev.auction, rtm: { ...prev.auction.rtm, timeLeft } } } : prev))
    socket.on('rtmTimedOut', () => appendSystemMessage('RTM timed out.'))
    socket.on('auctionEnded', (event) => {
      appendSystemMessage(event?.message || 'Auction ended and room data was deleted.')
      setFinalSummary({ room: event?.room, teams: event?.teams || [], message: event?.message })
      if (finalRedirectRef.current) clearTimeout(finalRedirectRef.current)
      finalRedirectRef.current = setTimeout(() => setActiveRoom(null), (event?.showSummarySeconds || 120) * 1000)
    })
    socket.on('kickedFromRoom', (event) => {
      appendSystemMessage(event?.message || 'Host removed you from the room.')
      setTimeout(() => setActiveRoom(null), 1000)
    })
    return () => {
      document.removeEventListener('visibilitychange', syncVisibleRoom)
      socket.off('connect', syncRoom)
      if (finalRedirectRef.current) clearTimeout(finalRedirectRef.current)
      socket.emit('leaveRoom', activeRoom)
      socket.disconnect()
    }
  }, [activeRoom, appendSystemMessage, identity, setActiveRoom])

  useEffect(() => {
    chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight, behavior: 'smooth' })
  }, [snapshot?.messages?.length])

  useEffect(() => {
    if (!snapshot?.upcomingPlayers) return
    const nextUpcoming = snapshot.upcomingPlayers.slice(0, MAX_CACHED_UPCOMING)
    localStorage.setItem(`auctionUpcoming:${activeRoom.roomId}`, JSON.stringify(nextUpcoming))
  }, [activeRoom.roomId, snapshot?.upcomingPlayers])

  useEffect(() => {
    if (!snapshot?.room?.expiresAt) return undefined
    const msUntilExpiry = new Date(snapshot.room.expiresAt).getTime() - Date.now()
    if (msUntilExpiry <= 0) {
      const timeout = setTimeout(() => {
        appendSystemMessage('Room expired after 5 hours and was deleted.')
        setActiveRoom(null)
      }, 0)
      return () => clearTimeout(timeout)
    }
    const timeout = setTimeout(() => {
      appendSystemMessage('Room expired after 5 hours and was deleted.')
      setActiveRoom(null)
    }, msUntilExpiry)
    return () => clearTimeout(timeout)
  }, [appendSystemMessage, snapshot?.room?.expiresAt, setActiveRoom])

  const room = snapshot?.room
  const teams = snapshot?.teams || []
  const currentPlayer = snapshot?.currentPlayer
  const upcomingPlayers = snapshot?.upcomingPlayers?.length ? snapshot.upcomingPlayers : cachedUpcoming
  const auction = snapshot?.auction || {}
  const rtm = auction.rtm
  const purchases = snapshot?.purchases || []
  const userIsHost = Boolean(activeRoom.hostKey)
  const ownedTeam = teams.find((item) => item.ownerId === identity.id)
  const selectedTeamValue = selectedTeam || ownedTeam?.id || ownedTeam?._id || ''
  const team = teams.find((item) => item.id === selectedTeamValue || item._id === selectedTeamValue)
  const openTeam = teams.find((item) => item.id === openTeamId || item._id === openTeamId)
  const leadingTeam = teams.find((item) => item.id === auction.leadingTeamId || item._id === auction.leadingTeamId)
  const currentPreviousTeam = currentPlayer?.previousTeam ? teams.find((item) => item.teamName === currentPlayer.previousTeam) : null
  const currentPlayerRtmAvailable = Boolean(currentPreviousTeam?.ownerId && (currentPreviousTeam.rtmLeft ?? 0) > 0 && currentPreviousTeam.purse > (auction.currentBid || currentPlayer?.basePrice || 0))
  const canBid = Boolean(team && team.ownerId === identity.id)
  const userIsLeading = Boolean(team && auction.leadingTeamId && (team.id === auction.leadingTeamId || team._id === auction.leadingTeamId))
  const userIsRtmPreviousTeam = Boolean(team && rtm?.previousTeamId && (team.id === rtm.previousTeamId || team._id === rtm.previousTeamId))
  const userIsRtmWinningTeam = Boolean(team && rtm?.winningTeamId && (team.id === rtm.winningTeamId || team._id === rtm.winningTeamId))
  const bidAmount = auction.minNextBid || (auction.leadingTeamId ? auction.currentBid + getBidIncrement(auction.currentBid) : currentPlayer?.basePrice)
  const playerTotal = (auction.soldCount || 0) + (auction.unsoldCount || 0) + (auction.remainingCount || 0)

  const emit = (event, payload = {}) => socketRef.current?.emit(event, { roomId: activeRoom.roomId, ...payload })
  const chooseTeam = (teamId) => {
    if (!teamId) {
      if (room?.status !== 'Waiting') return
      setSelectedTeam('')
      return
    }
    setSelectedTeam(teamId)
    emit('chooseTeam', { teamId })
  }
  const retainPlayer = (playerId) => {
    emit('retainPlayer', { teamId: selectedTeam || team?.id || team?._id, playerId })
  }
  const unretainPlayer = (playerId) => {
    emit('unretainPlayer', { teamId: selectedTeam || team?.id || team?._id, playerId })
  }
  const sendChat = () => {
    if (!message.trim()) return
    emit('sendMessage', { message })
    setMessage('')
  }
  const updateTimer = () => {
    emit('timerUpdated', { timerSeconds: hostTimerSeconds })
  }
  const sendRtmPrice = () => {
    emit('rtmNewPrice', { amount: Math.round(Number(rtmPrice) * 100) })
    setRtmPrice('')
  }
  const copyShareLink = async () => {
    const link = `${window.location.origin}${roomPath(activeRoom.roomId)}`
    try {
      await navigator.clipboard.writeText(link)
      appendSystemMessage('Room share link copied.')
    } catch {
      appendSystemMessage(link)
    }
  }

  if (!snapshot || !room) return <div className="glow-bg grid min-h-screen place-items-center text-white">{toast || 'Loading auction room...'}</div>

  if (finalSummary || room.status === 'Completed') {
    return (
      <FinalSquads
        room={finalSummary?.room || room}
        teams={finalSummary?.teams?.length ? finalSummary.teams : teams}
        message={finalSummary?.message || 'Auction ended. Showing final squads for 2 minutes.'}
        onHome={() => setActiveRoom(null)}
      />
    )
  }

  if (room.status === 'Waiting') {
    const participantCount = auction.participantCount || participants.length || 1
    return (
      <main className="glow-bg min-h-screen p-3 text-slate-50 md:p-5">
        <header className="glass mb-4 flex flex-col gap-3 rounded-lg p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:p-4">
          <div>
            <p className="text-xs uppercase tracking-[0.24em] text-amber-200">Lobby - Code {room.roomId}</p>
            <h1 className="text-xl font-black sm:text-2xl">{room.roomName}</h1>
            <p className="text-sm text-slate-100/65">Host: {room.hostName}</p>
          </div>
          <div className="grid gap-2 sm:flex sm:flex-wrap">
            <button onClick={copyShareLink} className="inline-flex items-center justify-center gap-2 rounded-md border border-white/10 px-3 py-2"><Copy size={16} /> Share Link</button>
            <button onClick={() => setActiveRoom(null)} className="rounded-md border border-white/10 px-3 py-2">Leave Lobby</button>
          </div>
        </header>

        <section className="grid gap-4 lg:grid-cols-[1fr_0.55fr]">
          <div className="glass rounded-lg p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-black sm:text-2xl">Choose Your Team</h2>
                <p className="mt-1 text-sm text-slate-100/65">Everyone, including the host, must pick an available team before the auction begins. The auction starts automatically at 10 players.</p>
              </div>
              <div className="rounded-lg bg-black/25 px-4 py-3 text-right">
                <p className="text-xs uppercase tracking-[0.2em] text-amber-200">Players</p>
                <p className="text-3xl font-black">{participantCount}/10</p>
              </div>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {teams.map((item) => {
                const id = item.id || item._id
                const isMine = item.ownerId === identity.id
                const isTaken = item.ownerId && !isMine
                return (
                  <button
                    key={id}
                    disabled={isTaken}
                    onClick={() => chooseTeam(id)}
                    style={{ borderColor: isMine ? item.color : undefined }}
                    className={`rounded-lg border p-4 text-left transition ${isMine ? 'bg-white text-slate-950' : isTaken ? 'border-white/5 bg-white/[0.03] text-slate-100/40' : 'border-white/10 bg-white/[0.06] hover:border-amber-300'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="size-3 rounded-full" style={{ backgroundColor: item.color || '#fcd34d' }} />
                        <h3 className="truncate font-black">{item.teamName}</h3>
                      </div>
                      <span className="rounded bg-black/20 px-2 py-1 text-xs">{isMine ? 'Click to unselect' : isTaken ? 'Taken' : 'Open'}</span>
                    </div>
                    <p className={`mt-2 text-sm ${isMine ? 'text-slate-950/75' : 'text-slate-100/60'}`}>{money(item.purse)} purse</p>
                  </button>
                )
              })}
            </div>
          </div>

          <aside className="grid gap-4">
            <div className="glass rounded-lg p-5">
              <h3 className="font-bold">Lobby Status</h3>
              {userIsHost && <p className="mb-2 rounded-md bg-amber-300/15 p-3 text-sm text-amber-100">You are the host and also a player. Choose your own team here, then start the auction when ready.</p>}
              <p className="mt-2 text-sm text-slate-100/65">Selected team: <span className="font-bold text-amber-200">{ownedTeam?.teamName || 'None yet'}</span></p>
              {userIsHost ? (
                <button onClick={() => emit('auctionStarted')} className="mt-4 w-full rounded-md bg-amber-300 px-4 py-3 font-black text-slate-950">
                  Start Auction Now
                </button>
              ) : (
                <p className="mt-4 rounded-md bg-white/10 p-3 text-sm text-slate-100/70">Waiting for host or 10 players. The host also plays with a selected team.</p>
              )}
            </div>
            <ParticipantList participants={participants} userIsHost={userIsHost} identity={identity} onKick={(id) => emit('kickParticipant', { participantId: id })} />
          </aside>
        </section>
      </main>
    )
  }

  if (room.status === 'Retention') {
    const retainTeam = teams.find((item) => item.id === selectedTeam || item._id === selectedTeam) || ownedTeam
    const retainedIds = new Set((retainTeam?.squad || []).map((player) => String(player.playerId)))
    const eligiblePlayers = (room.playerOrder || []).filter((player) => player.previousTeam === retainTeam?.teamName)
    const retainedCount = retainTeam?.squad?.length || 0
    const nextCost = (auction.retentionCosts || [1800, 1400, 1100, 1800, 1400])[retainedCount]
    const time = auction.retentionTimeLeft ?? 180
    const minutes = Math.floor(time / 60)
    const seconds = String(time % 60).padStart(2, '0')

    return (
      <main className="glow-bg min-h-screen p-3 text-slate-50 md:p-5">
        <header className="glass mb-4 flex flex-col gap-3 rounded-lg p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:p-4">
          <div>
            <p className="text-xs uppercase tracking-[0.24em] text-amber-200">Retention Window - Code {room.roomId}</p>
            <h1 className="text-xl font-black sm:text-2xl">{room.roomName}</h1>
            <p className="text-sm text-slate-100/65">Auction starts automatically after retention.</p>
          </div>
          <div className="rounded-lg bg-amber-300 px-5 py-3 text-center font-black text-slate-950">
            {minutes}:{seconds}
          </div>
        </header>

        <section className="grid gap-4 lg:grid-cols-[1fr_0.45fr]">
          <div className="glass rounded-lg p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-black sm:text-2xl">Select Retention Players</h2>
                <p className="mt-1 text-sm text-slate-100/65">Select up to 5 players. Prices are assigned automatically: 18, 14, 11, 18, 14 Cr.</p>
              </div>
              <div className="grid gap-2 sm:flex sm:items-center">
                <button onClick={copyShareLink} className="inline-flex items-center justify-center gap-2 rounded-md border border-white/10 px-3 py-2 text-sm"><Copy size={16} /> Share Link</button>
                <select value={ownedTeam?.id || ownedTeam?._id || ''} disabled className="rounded-md border border-white/10 bg-slate-950 px-3 py-2 opacity-80">
                  <option value={ownedTeam?.id || ownedTeam?._id || ''}>{ownedTeam?.teamName || 'Spectator'}</option>
                </select>
              </div>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {eligiblePlayers.map((player) => {
                const retained = retainedIds.has(String(player._id))
                const ownsTeam = retainTeam?.ownerId === identity.id
                const canRetain = ownsTeam && !retained && nextCost && retainTeam.purse >= nextCost
                return (
                  <div key={player._id} className="rounded-lg border border-white/10 bg-white/[0.05]">
                    <div className="p-3">
                      <h3 className="font-black">{player.name}</h3>
                <p className="text-sm text-slate-100/60">{player.role} - {player.country}</p>
                <p className="mt-1 text-xs text-slate-100/50">{player.isForeign ? 'Overseas' : 'Indian'}</p>
                      <button
                        disabled={!retained && !canRetain}
                        onClick={() => retained ? unretainPlayer(player._id) : retainPlayer(player._id)}
                        className={`mt-3 w-full rounded-md px-3 py-2 font-black disabled:cursor-not-allowed disabled:opacity-45 ${retained ? 'bg-white text-slate-950' : 'bg-amber-300 text-slate-950'}`}
                      >
                        {retained ? 'Unselect' : nextCost ? `Select player ${retainedCount + 1} - ${money(nextCost)}` : 'Limit reached'}
                      </button>
                    </div>
                  </div>
                )
              })}
              {eligiblePlayers.length === 0 && <p className="text-sm text-slate-100/60">No eligible previous-team players for this team.</p>}
            </div>
          </div>

          <aside className="grid gap-4">
            <div className="glass rounded-lg p-5">
              <h3 className="font-bold">{retainTeam?.teamName || 'Select team'}</h3>
              <p className="mt-2 text-sm text-slate-100/65">Remaining purse: <span className="font-bold text-amber-200">{money(retainTeam?.purse)}</span></p>
              <p className="text-sm text-slate-100/65">Players selected: <span className="font-bold text-amber-200">{retainedCount}/5</span></p>
              <p className="text-sm text-slate-100/65">Next price: <span className="font-bold text-amber-200">{nextCost ? money(nextCost) : 'Done'}</span></p>
              {retainTeam?.ownerId !== identity.id && <p className="mt-3 rounded-md bg-white/10 p-3 text-sm text-slate-100/70">You can only retain players for your chosen lobby team.</p>}
            </div>
            <Panel title="Selected Players" rows={(retainTeam?.squad || []).map((item, index) => [`Player ${index + 1}`, item.name, money(item.soldPrice)])} />
          </aside>
        </section>
      </main>
    )
  }

  return (
    <main className="glow-bg min-h-screen p-3 text-slate-50 md:p-5">
      <header className="glass mb-4 flex flex-col gap-3 rounded-lg p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:p-4">
        <div>
          <p className="text-xs uppercase tracking-[0.24em] text-amber-200">{room.status} - Code {room.roomId}</p>
          <h1 className="text-xl font-black sm:text-2xl">{room.roomName}</h1>
          <p className="text-sm text-slate-100/65">Host: {room.hostName}</p>
        </div>
        <div className="grid gap-2 sm:flex sm:flex-wrap sm:items-center">
          <select value={selectedTeamValue} onChange={(e) => chooseTeam(e.target.value)} className="rounded-md border border-white/10 bg-slate-950 px-3 py-2">
            <option value="" disabled={Boolean(ownedTeam)}>Spectator</option>
            {teams.map((item) => {
              const isMine = item.ownerId === identity.id
              const lockedByMyTeam = Boolean(ownedTeam && !isMine)
              const isTaken = item.ownerId && !isMine
              return <option key={item.id || item._id} value={item.id || item._id} disabled={lockedByMyTeam || isTaken}>{item.teamName}{isMine ? ' - Mine' : isTaken ? ' - Taken' : lockedByMyTeam ? ' - Locked' : ' - Open'}</option>
            })}
          </select>
          <button onClick={() => setShowUpcoming(true)} className="inline-flex items-center justify-center gap-2 rounded-md border border-white/10 px-3 py-2"><List size={16} /> Upcoming</button>
          <button onClick={copyShareLink} className="inline-flex items-center justify-center gap-2 rounded-md border border-white/10 px-3 py-2"><Copy size={16} /> Share Link</button>
          <button onClick={() => setActiveRoom(null)} className="rounded-md border border-white/10 px-3 py-2">Lobby</button>
        </div>
      </header>

      <section className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-5">
        <Stat label="Sold" value={`${auction.soldCount || 0}`} icon={Trophy} />
        <Stat label="Unsold" value={`${auction.unsoldCount || 0}`} icon={History} />
        <Stat label="Remaining" value={`${auction.remainingCount || 0}`} icon={Users} />
        <Stat label="Total" value={`${playerTotal || '-'}`} icon={Gavel} />
        <div className="glass col-span-2 rounded-lg p-3 sm:col-span-4 xl:col-span-1">
          <p className="text-xs uppercase tracking-[0.18em] text-slate-200/70">Squad limits</p>
          <p className="mt-1 text-sm font-bold text-white">Min {auction.minPlayers || 18} / Max {auction.maxPlayers || 25}</p>
          <p className="text-xs text-amber-200">Overseas max {auction.maxOverseas || 8}</p>
        </div>
      </section>

      <section className="grid gap-3 sm:gap-4 xl:grid-cols-[0.85fr_1fr_0.85fr]">
        <div className="glass overflow-hidden rounded-lg">
          <div className="relative grid min-h-64 place-items-center bg-[radial-gradient(circle_at_center,rgba(245,158,11,0.24)_0,rgba(15,23,42,0.94)_48%,#020617_100%)] xl:min-h-72">
            {currentPlayer ? (
              <div className="px-4 pb-24 pt-5 text-center sm:pb-28">
                <p className="text-xs uppercase tracking-[0.24em] text-amber-200">Now Auctioning</p>
                <h2 className="mt-2 text-3xl font-black text-white xl:text-4xl">{currentPlayer.name}</h2>
                <p className="mt-2 text-base text-slate-100/80">{currentPlayer.role} - {currentPlayer.country}</p>
                <div className="mx-auto mt-4 grid max-w-xl grid-cols-2 gap-2 text-left text-xs sm:grid-cols-3">
                  <div className="rounded-md bg-black/25 p-2"><span className="block text-slate-100/50">Team</span><b>{currentPlayer.iplTeam || currentPlayer.previousTeam || '-'}</b></div>
                  <div className="rounded-md bg-black/25 p-2"><span className="block text-slate-100/50">Overseas</span><b>{currentPlayer.isForeign ? 'Yes' : 'No'}</b></div>
                  <div className="rounded-md bg-black/25 p-2"><span className="block text-slate-100/50">Base price</span><b>{money(currentPlayer.basePrice)}</b></div>
                  <div className="rounded-md bg-black/25 p-2"><span className="block text-slate-100/50">Current bid</span><b>{money(auction.currentBid)}</b></div>
                  <div className="rounded-md bg-black/25 p-2"><span className="block text-slate-100/50">Previous team</span><b>{currentPlayer.previousTeam || '-'}</b></div>
                  <div className="rounded-md bg-black/25 p-2"><span className="block text-slate-100/50">RTM</span><b>{currentPlayerRtmAvailable ? 'Available' : 'Not available'}</b></div>
                </div>
              </div>
            ) : <div className="grid h-full place-items-center text-slate-100/60">Next player loading automatically...</div>}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black to-transparent p-4">
              <p className="text-sm text-amber-200">{currentPlayer?.role || 'No player'} - {currentPlayer?.country || 'Waiting'}</p>
              <h2 className="text-xl font-black sm:text-2xl">{currentPlayer?.name || 'Auction Standby'}</h2>
              <p className="mt-1 text-base">{currentPlayer ? `Base ${money(currentPlayer.basePrice)}` : 'Start auction to begin'}</p>
            </div>
          </div>
          <div className="grid gap-2 p-2 sm:grid-cols-3">
            <Stat label="Timer" value={`${auction.timeLeft || 0}s`} icon={Timer} />
            <Stat label="Bid" value={money(auction.currentBid)} icon={BadgeIndianRupee} />
            <Stat label="Lead" value={leadingTeam?.teamName || 'None'} icon={Crown} />
          </div>
        </div>

        <div className="grid gap-4">
          <div className="glass rounded-lg p-3 sm:p-4">
            <div className="grid grid-cols-[1fr_auto] items-center gap-3">
              <div>
                <p className="text-sm text-slate-100/65">Current Bid</p>
                <h2 className="text-2xl font-black text-amber-200 xl:text-3xl">{money(auction.currentBid)}</h2>
              </div>
              <div className="grid size-14 place-items-center rounded-full border-4 border-amber-300/70 text-base font-black xl:size-16">{auction.timeLeft || 0}</div>
            </div>
            <div className="mt-4">
              <button disabled={!canBid || userIsLeading || rtm || !currentPlayer || !bidAmount || team.purse < bidAmount} onClick={() => emit('newBid', { teamId: selectedTeamValue, amount: bidAmount })} className="w-full rounded-md bg-amber-300 px-4 py-4 font-black text-slate-950 disabled:cursor-not-allowed disabled:opacity-40">
                Bid {money(bidAmount)}
              </button>
            </div>
            {userIsLeading && <p className="mt-3 rounded-md bg-white/10 p-3 text-sm text-slate-100/70">Your team is already leading this player. Wait for another team to bid.</p>}
          </div>

          {rtm && (
            <div className="glass rounded-lg border border-amber-300/35 p-5">
              <p className="text-sm uppercase tracking-[0.2em] text-amber-200">RTM Decision</p>
              <h3 className="mt-2 text-xl font-black">{rtm.playerName}</h3>
              <p className="mt-1 text-sm text-slate-100/70">
                {rtm.previousTeamName} can RTM after {rtm.winningTeamName} won at {money(rtm.currentPrice)}.
              </p>
              <div className="mt-3 inline-flex rounded-md bg-amber-300 px-3 py-2 font-black text-slate-950">
                {rtm.timeLeft ?? 30}s
              </div>

              {rtm.stage === 'askPrevious' && (
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  <button disabled={!userIsRtmPreviousTeam} onClick={() => emit('rtmDecision', { accept: true })} className="rounded-md bg-amber-300 px-4 py-3 font-black text-slate-950 disabled:cursor-not-allowed disabled:opacity-45">Use RTM</button>
                  <button disabled={!userIsRtmPreviousTeam} onClick={() => emit('rtmDecision', { accept: false })} className="rounded-md bg-white/10 px-4 py-3 font-black disabled:cursor-not-allowed disabled:opacity-45">Pass</button>
                </div>
              )}

              {rtm.stage === 'setNewPrice' && (
                <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
                  <input type="number" min={Number(rtm.currentPrice || 0) / 100} step="0.1" value={rtmPrice} onChange={(e) => setRtmPrice(e.target.value)} placeholder={`${Number(rtm.currentPrice || 0) / 100} Cr`} disabled={!userIsRtmWinningTeam} className="min-w-0 rounded-md border border-white/10 bg-white/10 px-3 py-3 outline-none disabled:opacity-45" />
                  <button disabled={!userIsRtmWinningTeam || !rtmPrice} onClick={sendRtmPrice} className="rounded-md bg-amber-300 px-4 py-3 font-black text-slate-950 disabled:cursor-not-allowed disabled:opacity-45">Raise</button>
                  <button disabled={!userIsRtmWinningTeam} onClick={() => emit('rtmNoRaise')} className="rounded-md bg-white/10 px-4 py-3 font-black disabled:cursor-not-allowed disabled:opacity-45">No Raise</button>
                </div>
              )}

              {rtm.stage === 'matchNewPrice' && (
                <div className="mt-4">
                  <p className="mb-3 rounded-md bg-white/10 p-3 text-sm">New price: <span className="font-black text-amber-200">{money(rtm.finalPrice)}</span></p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <button disabled={!userIsRtmPreviousTeam || team?.purse < rtm.finalPrice} onClick={() => emit('rtmMatch', { accept: true })} className="rounded-md bg-amber-300 px-4 py-3 font-black text-slate-950 disabled:cursor-not-allowed disabled:opacity-45">Match</button>
                    <button disabled={!userIsRtmPreviousTeam} onClick={() => emit('rtmMatch', { accept: false })} className="rounded-md bg-white/10 px-4 py-3 font-black disabled:cursor-not-allowed disabled:opacity-45">Pass</button>
                  </div>
                </div>
              )}
            </div>
          )}

          {userIsHost && (
            <div className="glass rounded-lg p-4">
              <p className="mb-3 text-sm uppercase tracking-[0.2em] text-amber-200">Host Controls</p>
              <div className="mb-3 flex gap-2">
                <input type="number" min="5" max="120" value={hostTimerSeconds} onChange={(e) => setHostTimerSeconds(e.target.value)} className="min-w-0 flex-1 rounded-md border border-white/10 bg-white/10 px-3 py-2 outline-none" />
                <button onClick={updateTimer} className="rounded-md bg-amber-300 px-3 py-2 font-bold text-slate-950">Timer</button>
              </div>
              <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                <button title="Pause" onClick={() => emit('auctionPaused')} className="rounded-md bg-white/10 px-3 py-3"><Pause className="mx-auto" /></button>
                <button title="Resume" onClick={() => emit('auctionResumed')} className="rounded-md bg-white/10 px-3 py-3"><Play className="mx-auto" /></button>
                <button title="Skip player" onClick={() => emit('skipPlayer')} className="rounded-md bg-white/10 px-3 py-3"><SkipForward className="mx-auto" /></button>
                <button onClick={() => emit('auctionEnded')} className="rounded-md bg-white/10 px-3 py-3">End Auction</button>
              </div>
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Recent Buys" rows={(snapshot.recentBuys || []).map((item) => [item.playerId?.name, item.teamId?.teamName, money(item.soldPrice)])} />
            <Panel title="Highest Buys" rows={(snapshot.highestBuys || []).map((item) => [item.playerId?.name, item.teamId?.teamName, money(item.soldPrice)])} />
          </div>
        </div>

        <aside className="grid gap-4">
          <div className="glass rounded-lg p-3 xl:p-4">
            <h3 className="mb-3 flex items-center gap-2 font-bold"><MessageCircle size={18} /> Live Chat</h3>
            <div ref={chatRef} className="scrollbar-soft h-56 space-y-2 overflow-y-auto pr-2 xl:h-64">
              {(snapshot.messages || []).map((msg, index) => (
                <div key={msg._id || index} className={`rounded-md p-2 text-sm ${msg.system ? 'bg-amber-300/10 text-amber-100' : 'bg-white/10'}`}>
                  <b>{msg.name || 'User'}:</b> {msg.message}
                </div>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <input value={message} onChange={(e) => setMessage(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && sendChat()} className="min-w-0 flex-1 rounded-md border border-white/10 bg-white/10 px-3 py-2 outline-none" placeholder="Message" />
              <button onClick={sendChat} className="rounded-md bg-amber-300 px-3 font-bold text-slate-950">Send</button>
            </div>
          </div>
          <ParticipantList participants={participants} userIsHost={userIsHost} identity={identity} onKick={(id) => emit('kickParticipant', { participantId: id })} />
          <Panel title="Auction History" rows={purchases.map((item) => [item.playerId?.name, item.status, item.status === 'Unsold' ? 'Unsold' : money(item.soldPrice)])} />
        </aside>
      </section>

      <section className="mt-4 grid gap-3 lg:grid-cols-4">
        {teams.map((item) => (
          <button key={item.id || item._id} onClick={() => setOpenTeamId(item.id || item._id)} className="glass rounded-lg p-4 text-left transition hover:border-amber-300 hover:shadow-[0_0_34px_rgba(245,158,11,0.14)]" style={{ borderColor: item.color || undefined }}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="size-3 rounded-full" style={{ backgroundColor: item.color || '#fcd34d' }} />
                  <h3 className="font-bold">{item.teamName}</h3>
                </div>
                <p className="text-sm text-slate-100/60">{item.playersBought || item.squad?.length || 0}/{item.maxPlayers || 25} players - {item.remainingSlots ?? 0} slots left</p>
                <p className="text-xs text-amber-200">Overseas: {item.overseasCount || 0}/{item.maxOverseas || 8} - RTM left: {item.rtmLeft ?? 5}</p>
              </div>
              <span className="rounded bg-amber-300 px-2 py-1 text-sm font-bold text-slate-950">{money(item.purse)}</span>
            </div>
            <p className="mt-3 text-xs font-bold uppercase tracking-[0.18em] text-slate-100/45">Tap to view squad</p>
          </button>
        ))}
      </section>

      {openTeam && (
        <div className="fixed inset-0 z-30 grid place-items-end bg-black/70 p-3 sm:place-items-center" onClick={() => setOpenTeamId('')}>
          <div className="glass max-h-[88svh] w-full max-w-2xl overflow-hidden rounded-lg" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 border-b border-white/10 p-4">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-amber-200">Team Squad</p>
                <h3 className="mt-1 text-xl font-black">{openTeam.teamName}</h3>
                <p className="mt-1 text-sm text-slate-100/60">{money(openTeam.purse)} purse - {openTeam.playersBought || openTeam.squad?.length || 0} players</p>
              </div>
              <button onClick={() => setOpenTeamId('')} className="rounded-md bg-white/10 px-3 py-2 text-sm font-bold">Close</button>
            </div>
            <div className="max-h-[68svh] overflow-y-auto p-4">
              {(openTeam.squad || []).length === 0 ? (
                <p className="rounded-md bg-white/[0.05] p-3 text-sm text-slate-100/60">No players bought yet.</p>
              ) : (
                <div className="grid gap-2">
                  {(openTeam.squad || []).map((player, index) => (
                    <div key={`${openTeam.teamName}-${player.playerId || player.name}-${index}`} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-md bg-white/[0.05] p-3 text-sm">
                      <span className="grid size-8 place-items-center rounded bg-white/10 font-black text-amber-200">{index + 1}</span>
                      <div className="min-w-0">
                        <p className="truncate font-bold">{player.name}</p>
                        <p className="truncate text-xs text-slate-100/55">{player.role} - {player.country}</p>
                      </div>
                      <span className="text-right font-bold text-amber-200">{money(player.soldPrice)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showUpcoming && (
        <div className="fixed inset-0 z-30 grid place-items-end bg-black/70 p-3 sm:place-items-center" onClick={() => setShowUpcoming(false)}>
          <div className="glass max-h-[88svh] w-full max-w-2xl overflow-hidden rounded-lg" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 border-b border-white/10 p-4">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-amber-200">Upcoming Players</p>
                <h3 className="mt-1 text-xl font-black">{upcomingPlayers.length} remaining in queue</h3>
              </div>
              <button onClick={() => setShowUpcoming(false)} className="rounded-md bg-white/10 px-3 py-2 text-sm font-bold">Close</button>
            </div>
            <div className="max-h-[68svh] overflow-y-auto p-4">
              {upcomingPlayers.length === 0 ? (
                <p className="rounded-md bg-white/[0.05] p-3 text-sm text-slate-100/60">No upcoming players cached yet.</p>
              ) : (
                <div className="grid gap-2">
                  {upcomingPlayers.map((player, index) => (
                    <div key={`${player._id || player.name}-${index}`} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-md bg-white/[0.05] p-3 text-sm">
                      <span className="grid size-8 place-items-center rounded bg-white/10 font-black text-amber-200">{index + 1}</span>
                      <div className="min-w-0">
                        <p className="truncate font-bold">{player.name}</p>
                        <p className="truncate text-xs text-slate-100/55">{player.role} - {player.country} - {player.isForeign ? 'Overseas' : 'Indian'}</p>
                      </div>
                      <span className="text-right font-bold text-amber-200">{money(player.basePrice)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  )
}

function Panel({ title, rows }) {
  return (
    <div className="glass rounded-lg p-4">
      <h3 className="mb-3 font-bold">{title}</h3>
      <div className="grid gap-2">
        {rows.length === 0 && <p className="text-sm text-slate-100/55">Nothing yet.</p>}
        {rows.map((row, index) => (
          <div key={`${title}-${index}`} className="grid grid-cols-3 gap-2 rounded-md bg-white/[0.05] p-2 text-sm">
            {row.map((cell, cellIndex) => <span key={cellIndex} className={cellIndex === 2 ? 'text-right text-amber-200' : ''}>{cell || '-'}</span>)}
          </div>
        ))}
      </div>
    </div>
  )
}

function FinalSquads({ room, teams, message, onHome }) {
  return (
    <main className="glow-bg min-h-screen p-3 text-slate-50 md:p-5">
      <header className="glass mb-4 flex flex-col gap-3 rounded-lg p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.24em] text-amber-200">Final Squads - Code {room?.roomId}</p>
          <h1 className="text-2xl font-black">{room?.roomName || 'Auction Complete'}</h1>
          <p className="mt-1 text-sm text-slate-100/65">{message}</p>
        </div>
        <button onClick={onHome} className="rounded-md bg-amber-300 px-4 py-3 font-black text-slate-950">Home</button>
      </header>

      <section className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">
        {teams.map((team) => (
          <div key={team.id || team._id || team.teamName} className="glass rounded-lg p-4" style={{ borderColor: team.color || undefined }}>
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="size-3 rounded-full" style={{ backgroundColor: team.color || '#fcd34d' }} />
                  <h2 className="font-black">{team.teamName}</h2>
                </div>
                <p className="mt-1 text-xs text-slate-100/60">
                  {(team.squad || []).length}/{team.maxPlayers || 25} players - Overseas {team.overseasCount || 0}/{team.maxOverseas || 8}
                </p>
              </div>
              <span className="rounded bg-amber-300 px-2 py-1 text-sm font-bold text-slate-950">{money(team.purse)}</span>
            </div>

            {(team.squad || []).length === 0 ? (
              <p className="rounded-md bg-white/[0.05] p-3 text-sm text-slate-100/60">No players in squad.</p>
            ) : (
              <div className="grid max-h-96 gap-2 overflow-y-auto pr-1">
                {(team.squad || []).map((player, index) => (
                  <div key={`${team.teamName}-${player.playerId || player.name}-${index}`} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-md bg-white/[0.05] p-2 text-sm">
                    <span className="grid size-7 place-items-center rounded bg-white/10 text-xs font-black text-amber-200">{index + 1}</span>
                    <div className="min-w-0">
                      <p className="truncate font-bold">{player.name}</p>
                      <p className="truncate text-xs text-slate-100/55">{player.role} - {player.country}{player.isForeign ? ' - Overseas' : ''}</p>
                    </div>
                    <span className="text-right text-xs font-bold text-amber-200">{money(player.soldPrice)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </section>
    </main>
  )
}

function ParticipantList({ participants, userIsHost, identity, onKick }) {
  return (
    <div className="glass rounded-lg p-4">
      <h3 className="mb-3 font-bold">Participants</h3>
      <div className="grid gap-2">
        {participants.length === 0 && <p className="text-sm text-slate-100/55">Nothing yet.</p>}
        {participants.map((item) => {
          const canKick = userIsHost && item.id !== identity.id
          return (
            <div key={`${item.id}-${item.teamId || item.name}`} className="grid grid-cols-[1fr_auto] items-center gap-2 rounded-md bg-white/[0.05] p-2 text-sm">
              <div className="min-w-0">
                <p className="truncate font-bold">{item.name}</p>
                <p className="truncate text-slate-100/55">{item.teamName || item.mode || 'online'}</p>
              </div>
              {canKick ? (
                <button title="Kick user" onClick={() => onKick(item.id)} className="grid size-9 place-items-center rounded-md bg-red-400 text-red-950">
                  <UserX size={18} />
                </button>
              ) : (
                <span className="rounded bg-white/10 px-2 py-1 text-xs text-slate-100/60">online</span>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default function App() {
  const [identity, setIdentity] = useState(loadIdentity)
  const [activeRoom, setActiveRoomState] = useState(getRoomFromPath)

  const setActiveRoom = (room) => {
    if (room?.roomId) {
      const nextRoom = { ...room, roomId: room.roomId.toUpperCase() }
      saveActiveRoom(nextRoom)
      window.history.pushState({}, '', roomPath(nextRoom.roomId))
      setActiveRoomState(nextRoom)
      return
    }
    window.history.pushState({}, '', '/')
    setActiveRoomState(null)
  }

  useEffect(() => {
    const handlePopState = () => setActiveRoomState(getRoomFromPath())
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  if (activeRoom) return <AuctionRoom activeRoom={activeRoom} identity={identity} setActiveRoom={setActiveRoom} />
  return <Home identity={identity} setIdentity={setIdentity} setActiveRoom={setActiveRoom} />
}
