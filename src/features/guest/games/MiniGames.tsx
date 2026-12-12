import { useCallback, useEffect, useRef, useState } from 'react'
import type { GameAction, GamePlayer, MiniGameKind, MiniGameState, RpsChoice, RoomPresence } from './types'
import { addSecondPlayer, applyGameAction, computerMove, createGame, publicGameSnapshot, resolveRpsRound, settleMemoryTurn, validGameSnapshot } from './rules'
import { connectRoom, createPlayerId, createRoomCode, createRpsEncryptionKeyPair, decryptRpsChoice, encryptRpsChoice, importRpsKeyPair } from './transport'
import type { RoomTransport, WireMessage } from './transport'
import { supabaseReady, supabaseSetupMessage } from './supabase'

type Page = 'catalog' | 'mode' | 'room' | 'game'
type PlayMode = 'single' | 'online'
const games: Array<{ id: MiniGameKind; title: string; detail: string }> = [
  { id: 'tic-tac-toe', title: 'Tic-Tac-Toe', detail: 'A quick three-in-a-row match' },
  { id: 'memory-match', title: 'Memory Match', detail: 'Match pairs on a shared 4 × 4 board' },
  { id: 'rock-paper-scissors', title: 'Rock Paper Scissors', detail: 'Three hidden-choice rounds' },
]

export function MiniGames({ onExit, playerLabel }: { onExit: () => void; playerLabel: string }) {
  const [page, setPage] = useState<Page>('catalog')
  const [kind, setKind] = useState<MiniGameKind>('tic-tac-toe')
  const [mode, setMode] = useState<PlayMode>('single')
  const [roomCode, setRoomCode] = useState('')
  const [codeInput, setCodeInput] = useState('')
  const [roomBusy, setRoomBusy] = useState(false)
  const [onlineStatus, setOnlineStatus] = useState('Not connected')
  const [roomError, setRoomError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [snapshot, setSnapshot] = useState<MiniGameState | undefined>(undefined)
  const [presence, setPresence] = useState<RoomPresence[]>([])
  const [myPlayerId, setMyPlayerId] = useState('')
  const [hostId, setHostId] = useState('')
  const [hostPublicKey, setHostPublicKey] = useState<JsonWebKey | undefined>(undefined)
  const [submittedRpsRound, setSubmittedRpsRound] = useState<number | undefined>(undefined)
  const peerDisconnectTimer = useRef<number | undefined>(undefined)
  const [singleHumanId, setSingleHumanId] = useState('')
  const snapshotRef = useRef<MiniGameState | undefined>(undefined)
  const transportRef = useRef<RoomTransport | undefined>(undefined)
  const modeRef = useRef<PlayMode>('single')
  const myPlayerIdRef = useRef('')
  const roomCodeRef = useRef('')
  const hostIdRef = useRef('')
  const isHostRef = useRef(false)
  const hostPrivateKeyRef = useRef<CryptoKey | undefined>(undefined)
  const hostPrivateJwkRef = useRef<JsonWebKey | undefined>(undefined)
  const hostPublicKeyRef = useRef<JsonWebKey | undefined>(undefined)
  const rpsPicksRef = useRef(new Map<string, RpsChoice>())
  const memoryKnowledgeRef = useRef(new Map<number, number>())
  const processedPeerRef = useRef<string | undefined>(undefined)
  const revisionRef = useRef(0)
  const resumedRef = useRef(false)
  const settleTimerRef = useRef<number | undefined>(undefined)

  useEffect(() => { snapshotRef.current = snapshot }, [snapshot])
  useEffect(() => { modeRef.current = mode }, [mode])
  useEffect(() => { myPlayerIdRef.current = myPlayerId }, [myPlayerId])
  useEffect(() => { hostIdRef.current = hostId }, [hostId])
  useEffect(() => {
    if (mode === 'single' && snapshot?.game === 'memory-match') {
      for (const index of snapshot.flipped) { const card = snapshot.cards[index]; if (card && !card.matched && typeof card.value === 'number') memoryKnowledgeRef.current.set(card.id, card.value) }
      for (const card of snapshot.cards) if (card.matched) memoryKnowledgeRef.current.delete(card.id)
    }
  }, [mode, snapshot])
  useEffect(() => () => { if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current); void transportRef.current?.dispose() }, [])
  useEffect(() => {
    if (resumedRef.current || !supabaseReady) return
    const saved = loadRoomSession()
    if (!saved) return
    const timer = window.setTimeout(() => {
      resumedRef.current = true
      setKind(saved.game); setMode('online'); modeRef.current = 'online'; setRoomCode(saved.roomCode); roomCodeRef.current = saved.roomCode; setMyPlayerId(saved.player.id); myPlayerIdRef.current = saved.player.id; setPage('room'); isHostRef.current = saved.isHost
      setOnlineStatus('Reconnecting…')
      const resume = async () => {
        try {
          if (saved.isHost) await connectAsHost(saved.game, saved.roomCode, saved.player, saved.snapshot, saved.privateJwk)
          else await connectAsGuest(saved.roomCode, saved.player)
        } catch (error) { setRoomError(error instanceof Error ? error.message : 'Could not reconnect to the previous room.') }
      }
      void resume()
    }, 0)
    return () => window.clearTimeout(timer)
  // Resume the one room already stored for this guest tab when the game panel opens.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const setCurrentSnapshot = useCallback((state: MiniGameState, nextRevision?: number) => {
    snapshotRef.current = state
    setSnapshot(state)
    if (nextRevision !== undefined) revisionRef.current = nextRevision
    const currentRoomCode = roomCodeRef.current
    const currentPlayerId = myPlayerIdRef.current
    if (currentRoomCode && currentPlayerId && modeRef.current === 'online') {
      saveRoomSession({ roomCode: currentRoomCode, game: state.game, player: { id: currentPlayerId, label: playerLabel || 'Restaurant guest' }, isHost: isHostRef.current, snapshot: state, ...(hostPrivateJwkRef.current ? { privateJwk: hostPrivateJwkRef.current } : {}) })
    }
  }, [playerLabel])

  async function sendSnapshot(state: MiniGameState) {
    const connection = transportRef.current
    if (!connection || !isHostRef.current) return
    revisionRef.current += 1
    const message: WireMessage = { type: 'snapshot', state: publicGameSnapshot(state), revision: revisionRef.current, hostId: hostIdRef.current, ...(hostPublicKeyRef.current ? { hostPublicKey: hostPublicKeyRef.current } : {}) }
    try { await connection.send(message) } catch (error) { setFeedback(error instanceof Error ? error.message : 'Could not send the game update.') }
  }

  function publishHostState(state: MiniGameState) {
    setCurrentSnapshot(state)
    void sendSnapshot(state)
  }

  async function handleWireMessage(message: WireMessage) {
    if (message.type === 'snapshot') {
      if (message.hostId !== hostIdRef.current || !validGameSnapshot(message.state) || message.revision <= revisionRef.current) return
      if (message.state.game !== kind) setKind(message.state.game)
      setCurrentSnapshot(message.state, message.revision)
      if (message.hostPublicKey) { hostPublicKeyRef.current = message.hostPublicKey; setHostPublicKey(message.hostPublicKey) }
      return
    }
    if (message.type === 'room-closed') { setFeedback(message.message); await transportRef.current?.dispose(); transportRef.current = undefined; setOnlineStatus('Room closed'); setPage('mode'); return }
    if (message.type === 'seat-full') { setRoomError('This room already has two players.'); return }
    if (message.type === 'action-rejected' && message.playerId === myPlayerIdRef.current) { setFeedback(message.reason); return }
    if (isHostRef.current && message.type === 'join-request') {
      const current = snapshotRef.current
      if (!current) return
      if (message.player.id === myPlayerIdRef.current) return
      if (current.players.some(player => player.id === message.player.id)) { await sendSnapshot(current); return }
      if (current.players.length >= 2) { await transportRef.current?.send({ type: 'seat-full' }); return }
      if (processedPeerRef.current && processedPeerRef.current !== message.player.id) { await transportRef.current?.send({ type: 'seat-full' }); return }
      processedPeerRef.current = message.player.id
      publishHostState(addSecondPlayer(current, message.player))
      return
    }
    if (isHostRef.current && message.type === 'sync-request') {
      const current = snapshotRef.current
      if (current) await sendSnapshot(current)
      return
    }
    if (isHostRef.current && message.type === 'action') {
      if (!snapshotRef.current || !snapshotRef.current.players.some(player => player.id === message.playerId)) return
      const result = applyGameAction(snapshotRef.current, message.playerId, message.action)
      if (!result.ok) { await transportRef.current?.send({ type: 'action-rejected', playerId: message.playerId, reason: result.reason }); setFeedback(result.reason); return }
      publishHostState(result.state)
      if (result.settleAfterMs) scheduleMemorySettle(result.settleAfterMs)
      return
    }
    if (isHostRef.current && message.type === 'rps-pick') {
      const current = snapshotRef.current
      if (!current || current.game !== 'rock-paper-scissors' || current.status !== 'playing' || !current.players.some(player => player.id === message.playerId) || rpsPicksRef.current.has(message.playerId)) return
      const choice = await decryptRpsChoice(hostPrivateKeyRef.current!, message.encryptedChoice)
      if (!choice) return
      rpsPicksRef.current.set(message.playerId, choice)
      revealRpsIfReady(current)
    }
  }

  function scheduleMemorySettle(delay: number) {
    if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current)
    settleTimerRef.current = window.setTimeout(() => {
      const current = snapshotRef.current
      if (!current || current.game !== 'memory-match') return
      publishHostState(settleMemoryTurn(current))
    }, delay)
  }

  function revealRpsIfReady(current: MiniGameState) {
    if (current.game !== 'rock-paper-scissors' || current.players.length !== 2) return
    const first = current.players[0]!, second = current.players[1]!
    const a = rpsPicksRef.current.get(first.id), b = rpsPicksRef.current.get(second.id)
    if (!a || !b) return
    rpsPicksRef.current.clear()
    const revealed = resolveRpsRound(current, [a, b])
    publishHostState(revealed)
    if (revealed.status !== 'finished') {
      window.setTimeout(() => {
        const latest = snapshotRef.current
        if (!latest || latest.game !== 'rock-paper-scissors' || latest.status !== 'playing') return
        const next = { ...latest }
        delete next.revealed
        publishHostState(next)
      }, 1600)
    }
  }

  async function connectAsHost(selected: MiniGameKind, room: string, player: GamePlayer, restoredState?: MiniGameState, privateJwk?: JsonWebKey) {
    isHostRef.current = true
    setHostId(player.id); hostIdRef.current = player.id
    let keyPair: Awaited<ReturnType<typeof createRpsEncryptionKeyPair>> | undefined
    if (selected === 'rock-paper-scissors') {
      keyPair = privateJwk ? await importRpsKeyPair(privateJwk) : await createRpsEncryptionKeyPair()
      hostPrivateKeyRef.current = keyPair.privateKey
      hostPublicKeyRef.current = keyPair.publicKey
      hostPrivateJwkRef.current = keyPair.privateJwk
      setHostPublicKey(keyPair.publicKey)
    }
    const initial = restoredState ?? createGame(selected, player, Math.random, room)
    setCurrentSnapshot(initial)
    const connection = await connectRoom({ roomCode: room, player, isHost: true, callbacks: {
      onMessage: message => { void handleWireMessage(message) },
      onPresence: players => {
        setPresence(players)
        const peer = players.find(member => member.id !== player.id && !member.isHost)
        const current = snapshotRef.current
        if (peer && current && current.players.length === 2 && current.players.some(person => person.id === peer.id)) {
          if (peerDisconnectTimer.current) window.clearTimeout(peerDisconnectTimer.current)
          peerDisconnectTimer.current = undefined
          processedPeerRef.current = peer.id
        }
        if (peer && current && current.players.length === 1 && !processedPeerRef.current) {
          if (peerDisconnectTimer.current) window.clearTimeout(peerDisconnectTimer.current)
          peerDisconnectTimer.current = undefined
          processedPeerRef.current = peer.id
          publishHostState(addSecondPlayer(current, peer))
        }
        if (!peer && current?.players.length === 2) {
          setFeedback('Your opponent disconnected. They have one minute to reconnect…')
          processedPeerRef.current = undefined
          if (peerDisconnectTimer.current) window.clearTimeout(peerDisconnectTimer.current)
          peerDisconnectTimer.current = window.setTimeout(async () => {
            try { await transportRef.current?.send({ type: 'room-closed', message: 'This room closed after the reconnect period ended.' }); await transportRef.current?.dispose() } catch { /* Channel may already be offline. */ }
            transportRef.current = undefined; clearRoomSession(); setSnapshot(undefined); snapshotRef.current = undefined; setRoomCode(''); setPage('mode'); setFeedback('The room closed because the other player did not reconnect.')
          }, 60_000)
        }
      },
      onStatus: status => {
        setOnlineStatus(status === 'SUBSCRIBED' ? 'Connected' : status)
        if (status === 'SUBSCRIBED' && transportRef.current) window.setTimeout(() => {
          if (isHostRef.current && snapshotRef.current) void sendSnapshot(snapshotRef.current)
          else if (!isHostRef.current) void transportRef.current?.send({ type: 'sync-request', playerId: myPlayerIdRef.current })
        }, 250)
      },
    } })
    transportRef.current = connection
    await connection.track()
    setRoomCode(room); roomCodeRef.current = room
    const state = snapshotRef.current
    saveRoomSession({ roomCode: room, game: selected, player, isHost: true, snapshot: state, ...(keyPair?.privateJwk ? { privateJwk: keyPair.privateJwk } : {}) })
    if (state) await sendSnapshot(state)
    setPage('room')
  }

  async function createOnlineRoom() {
    if (!supabaseReady) { setRoomError('Add the Supabase environment values to enable online rooms.'); return }
    const player = { id: createPlayerId(), label: playerLabel || 'Restaurant guest' }
    setMyPlayerId(player.id); myPlayerIdRef.current = player.id
    setRoomBusy(true); setRoomError(''); setMode('online'); modeRef.current = 'online'; isHostRef.current = true
    try {
      let room = createRoomCode()
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try { await connectAsHost(kind, room, player); return }
        catch (error) {
          const message = error instanceof Error ? error.message : 'Could not create the room.'
          if (!message.includes('already exists')) throw error
          room = createRoomCode()
        }
      }
      throw new Error('Could not find an available room code. Try again.')
    } catch (error) { setRoomError(error instanceof Error ? error.message : 'Could not create the room.'); isHostRef.current = false }
    finally { setRoomBusy(false) }
  }

  async function joinOnlineRoom() {
    const code = codeInput.trim().toUpperCase()
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) { setRoomError('Enter a valid six-character room code.'); return }
    if (!supabaseReady) { setRoomError('Add the Supabase environment values to enable online rooms.'); return }
    const player = { id: createPlayerId(), label: playerLabel || 'Restaurant guest' }
    setMyPlayerId(player.id); myPlayerIdRef.current = player.id
    setRoomBusy(true); setRoomError(''); setMode('online'); modeRef.current = 'online'; isHostRef.current = false
    try {
      await connectAsGuest(code, player)
      saveRoomSession({ roomCode: code, game: kind, player, isHost: false })
      setPage('room')
    } catch (error) { setRoomError(error instanceof Error ? error.message : 'Could not join this room.') }
    finally { setRoomBusy(false) }
  }

  async function connectAsGuest(code: string, player: GamePlayer) {
    isHostRef.current = false
    setRoomCode(code); roomCodeRef.current = code
    const connection = await connectRoom({ roomCode: code, player, isHost: false, callbacks: {
      onMessage: message => { void handleWireMessage(message) },
      onPresence: players => { setPresence(players); const host = players.find(person => person.isHost); if (host) { setHostId(host.id); hostIdRef.current = host.id; if (!snapshotRef.current) void transportRef.current?.send({ type: 'sync-request', playerId: player.id }) } },
      onStatus: status => {
        setOnlineStatus(status === 'SUBSCRIBED' ? 'Connected' : status)
        if (status === 'SUBSCRIBED' && transportRef.current) window.setTimeout(async () => {
          try { await transportRef.current?.track(); await transportRef.current?.send({ type: 'join-request', player }); await transportRef.current?.send({ type: 'sync-request', playerId: player.id }) } catch { /* Status is visible and channel reconnects automatically. */ }
        }, 250)
      },
    } })
    transportRef.current = connection
    await connection.track()
    await connection.send({ type: 'join-request', player })
    await connection.send({ type: 'sync-request', playerId: player.id })
      setRoomCode(code); roomCodeRef.current = code
  }

  function startSinglePlayer() {
    const human: GamePlayer = { id: createPlayerId(), label: playerLabel || 'You' }
    const computer: GamePlayer = { id: 'computer', label: 'Computer' }
    const initial = addSecondPlayer(createGame(kind, human), computer)
    memoryKnowledgeRef.current.clear()
    setSubmittedRpsRound(undefined)
    setMode('single'); modeRef.current = 'single'; setSingleHumanId(human.id); setMyPlayerId(human.id); myPlayerIdRef.current = human.id
    setCurrentSnapshot(initial); setFeedback(''); setPage('game')
  }

  function chooseGame(game: MiniGameKind) { setKind(game); setSnapshot(undefined); snapshotRef.current = undefined; setSubmittedRpsRound(undefined); rpsPicksRef.current.clear(); setFeedback(''); setRoomError(''); setPage('mode') }

  function startRoomGame() {
    if (!snapshot || snapshot.status !== 'playing') return
    setFeedback(''); setPage('game')
  }

  function localAction(action: GameAction) {
    const current = snapshotRef.current
    if (!current || !singleHumanId) return
    if (current.game === 'rock-paper-scissors' && action.kind === 'rock-paper-scissors-pick') {
      const computer = (['rock', 'paper', 'scissors'] as RpsChoice[])[Math.floor(Math.random() * 3)]!
      const choices: [RpsChoice, RpsChoice] = current.players[0]?.id === singleHumanId ? [action.choice, computer] : [computer, action.choice]
      setCurrentSnapshot(resolveRpsRound(current, choices)); return
    }
    const result = applyGameAction(current, singleHumanId, action)
    if (!result.ok) { setFeedback(result.reason); return }
    setCurrentSnapshot(result.state)
    if (result.settleAfterMs) window.setTimeout(() => setCurrentSnapshot(settleMemoryTurn(snapshotRef.current ?? result.state)), result.settleAfterMs)
  }

  function playAgain() {
    if (mode === 'single') { startSinglePlayer(); return }
    setFeedback(''); setPage('room')
  }

  async function play(action: GameAction) {
    setFeedback('')
    if (mode === 'single') { localAction(action); return }
    if (action.kind === 'rock-paper-scissors-pick') {
      const state = snapshotRef.current
      const playerId = myPlayerIdRef.current
      if (!state || state.game !== 'rock-paper-scissors' || state.status !== 'playing' || !hostPublicKeyRef.current && !hostPublicKey) { setFeedback('Waiting for the host to prepare this round.'); return }
      if (submittedRpsRound === state.round) return
      setSubmittedRpsRound(state.round)
      if (isHostRef.current) {
        if (rpsPicksRef.current.has(playerId)) return
        rpsPicksRef.current.set(playerId, action.choice); revealRpsIfReady(state)
      } else {
        try { const encryptedChoice = await encryptRpsChoice((hostPublicKeyRef.current ?? hostPublicKey)!, action.choice); await transportRef.current?.send({ type: 'rps-pick', playerId, encryptedChoice }) }
        catch (error) { setFeedback(error instanceof Error ? error.message : 'Could not submit your choice.') }
      }
      return
    }
    if (isHostRef.current) {
      const current = snapshotRef.current
      if (!current) return
      const result = applyGameAction(current, myPlayerIdRef.current, action)
      if (!result.ok) { setFeedback(result.reason); return }
      publishHostState(result.state)
      if (result.settleAfterMs) scheduleMemorySettle(result.settleAfterMs)
    } else {
      try { await transportRef.current?.send({ type: 'action', playerId: myPlayerIdRef.current, action }) }
      catch (error) { setFeedback(error instanceof Error ? error.message : 'Could not send your move.') }
    }
  }

  async function exitGame() {
    try {
      if (isHostRef.current && transportRef.current) await transportRef.current.send({ type: 'room-closed', message: 'The host left the game room.' })
      await transportRef.current?.dispose()
    } catch { /* Exiting must work even when the connection has dropped. */ }
    transportRef.current = undefined
    clearRoomSession()
    if (peerDisconnectTimer.current) window.clearTimeout(peerDisconnectTimer.current)
    setSnapshot(undefined); snapshotRef.current = undefined; setPresence([]); setRoomCode(''); roomCodeRef.current = ''; setHostPublicKey(undefined); hostPublicKeyRef.current = undefined; hostPrivateKeyRef.current = undefined; hostPrivateJwkRef.current = undefined; rpsPicksRef.current.clear(); processedPeerRef.current = undefined; isHostRef.current = false; setHostId(''); hostIdRef.current = ''; setFeedback(''); setRoomError(''); setPage('catalog'); setMode('single'); modeRef.current = 'single'
    onExit()
  }

  useEffect(() => {
    if (!snapshot || mode !== 'single' || snapshot.status !== 'playing' || snapshot.game === 'rock-paper-scissors' || snapshot.turn !== 'computer') return
    const move = computerMove(snapshot, Math.random, memoryKnowledgeRef.current)
    if (!move) return
    const timer = window.setTimeout(() => {
      const current = snapshotRef.current
      if (!current) return
      const result = applyGameAction(current, 'computer', move)
      if (result.ok) { setCurrentSnapshot(result.state); if (result.settleAfterMs) window.setTimeout(() => setCurrentSnapshot(settleMemoryTurn(snapshotRef.current ?? result.state)), result.settleAfterMs) }
    }, 500)
    return () => window.clearTimeout(timer)
  }, [snapshot, mode, setCurrentSnapshot])

  const currentPlayers = snapshot?.players ?? presence
  const opponent = currentPlayers.find(player => player.id !== myPlayerId)
  const opponentConnected = Boolean(mode === 'online' && opponent && presence.some(player => player.id === opponent.id))
  const gameTitle = games.find(game => game.id === kind)?.title ?? 'Mini-game'

  return <section className="mini-games" aria-labelledby="mini-games-title">
    <header className="mini-games-header"><button type="button" className="back-link" onClick={() => page === 'catalog' ? void exitGame() : page === 'mode' ? setPage('catalog') : page === 'room' ? setPage('mode') : setPage(mode === 'online' ? 'room' : 'mode')}>← {page === 'catalog' ? 'Order status' : 'Back'}</button><button type="button" className="quiet-button game-exit" onClick={() => void exitGame()}>Exit game</button></header>
    {page === 'catalog' && <>
      <p className="eyebrow">While you wait</p><h2 id="mini-games-title">Pick a game</h2><p>Quick table games while your order is being prepared.</p>
      <div className="mini-game-catalog">{games.map(game => <button type="button" key={game.id} onClick={() => chooseGame(game.id)}><strong>{game.title}</strong><span>{game.detail}</span><b aria-hidden="true">→</b></button>)}</div>
    </>}
    {page === 'mode' && <>
      <p className="eyebrow">{gameTitle}</p><h2 id="mini-games-title">Choose how to play</h2><p>Exit whenever you like; your restaurant order stays as it is.</p>
      <div className="mini-game-modes"><button type="button" onClick={startSinglePlayer}><strong>Single player</strong><span>Play against the computer on this device</span></button><button type="button" onClick={() => { setMode('online'); modeRef.current = 'online'; setPage('room'); setRoomError('') }}><strong>Two players</strong><span>Play with a guest using another device</span></button></div>
      {snapshot && <button className="quiet-button" type="button" onClick={() => snapshot.status === 'playing' ? setPage('game') : setPage('room')}>Resume your current game</button>}
    </>}
    {page === 'room' && <>
      <p className="eyebrow">{gameTitle} · Online room</p><h2 id="mini-games-title">{roomCode ? 'Waiting for a player' : 'Create or join a room'}</h2>
      {!supabaseReady && <p className="game-setup-note">{supabaseSetupMessage()}</p>}
      {roomCode && <div className="game-room-code"><span>Share this six-character code</span><strong>{roomCode}</strong><button type="button" className="quiet-button" onClick={() => { void navigator.clipboard.writeText(roomCode).then(() => setFeedback('Room code copied.')).catch(() => setFeedback('Copy is unavailable. Select the code to copy it.')) }}>Copy code</button></div>}
      <div className="game-room-status" role="status"><i className={opponentConnected ? 'is-online' : ''} />{opponentConnected ? `${opponent?.label} joined` : roomCode && opponent ? 'The other player disconnected. Waiting for them to reconnect…' : roomCode ? 'Room is open. Waiting for the other player…' : onlineStatus}</div>
      {!roomCode && <><button type="button" className="primary-button" disabled={roomBusy || !supabaseReady} onClick={() => void createOnlineRoom()}>{roomBusy ? 'Connecting…' : 'Create room'}</button><div className="game-join-room"><label htmlFor="game-room-code">Or enter a room code</label><input id="game-room-code" inputMode="text" autoCapitalize="characters" maxLength={6} value={codeInput} onChange={event => { setCodeInput(event.target.value.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, '')); setRoomError('') }} placeholder="ABC123" /><button type="button" className="quiet-button" disabled={roomBusy || !supabaseReady} onClick={() => void joinOnlineRoom()}>Join room</button></div></>}
      {roomCode && opponent && snapshot?.status === 'playing' && <button type="button" className="primary-button" onClick={startRoomGame}>Start playing</button>}
      <p className="game-privacy-note">No account or customer details are used. Rooms and moves are demo-level and are not server-enforced.</p>
      {roomError && <p className="error-text" role="alert">{roomError}</p>}
      {feedback && <p className="form-status" role="status">{feedback}</p>}
    </>}
    {page === 'game' && snapshot && <>
      <p className="eyebrow">{gameTitle}{mode === 'online' ? ` · Room ${roomCode}` : ' · Single player'}</p>
      <div className="mini-game-title-row"><h2 id="mini-games-title">{gameTitle}</h2><span className={`game-connection-badge${opponentConnected ? ' is-online' : ''}`}>{mode === 'single' ? 'On this device' : opponentConnected ? 'Opponent connected' : 'Waiting for opponent'}</span></div>
      <GameBoard state={snapshot} me={myPlayerId} onPlay={action => void play(action)} feedback={feedback} submittedRps={snapshot.game === 'rock-paper-scissors' && submittedRpsRound === snapshot.round} />
      {snapshot.status === 'finished' && <div className="game-finish-panel" role="status"><strong>{snapshot.winner === 'draw' ? 'It’s a draw' : snapshot.winner === myPlayerId ? 'You won!' : `${snapshot.players.find(player => player.id === snapshot.winner)?.label ?? 'Your opponent'} won`}</strong><button type="button" className="primary-button" onClick={playAgain}>{mode === 'single' ? 'Play again' : 'Back to room'}</button></div>}
    </>}
    {page === 'game' && !snapshot && <p className="game-room-status">Waiting for the room state…</p>}
  </section>
}

function GameBoard({ state, me, onPlay, feedback, submittedRps }: { state: MiniGameState; me: string; onPlay: (action: GameAction) => void; feedback: string; submittedRps: boolean }) {
  const currentPlayer = state.game === 'rock-paper-scissors' ? undefined : state.players.find(player => player.id === state.turn)
  const myTurn = state.game === 'rock-paper-scissors' ? state.status === 'playing' : state.turn === me
  return <div className="mini-game-board-wrap">
    <div className="mini-game-scoreline" aria-live="polite">{state.game === 'rock-paper-scissors' ? <>Round {Math.min(state.round, 3)} of 3 · {state.players.map(player => `${player.label}: ${state.scores[player.id] ?? 0}`).join(' · ')}</> : state.game === 'memory-match' ? <>Your turn: {currentPlayer?.id === me ? 'you' : currentPlayer?.label ?? 'opponent'} · {state.players.map(player => `${player.label}: ${state.scores[player.id] ?? 0}`).join(' · ')}</> : <>{state.status === 'finished' ? state.winner === 'draw' ? 'Draw game' : 'Game complete' : `${currentPlayer?.id === me ? 'Your' : `${currentPlayer?.label ?? 'Opponent'}’s`} turn`}</>}</div>
    {state.game === 'tic-tac-toe' && <div className="tic-tac-toe-grid" role="group" aria-label="Tic-Tac-Toe board">{state.board.map((mark, index) => <button type="button" key={index} aria-label={`Square ${index + 1}${mark ? `, ${mark}` : ', empty'}`} disabled={Boolean(mark) || !myTurn || state.status !== 'playing'} onClick={() => onPlay({ kind: 'tic-tac-toe-move', index })}>{mark}</button>)}</div>}
    {state.game === 'memory-match' && <div className="memory-match-grid" role="group" aria-label="4 by 4 Memory Match board">{state.cards.map(card => { const shown = card.matched || state.flipped.includes(card.id); return <button type="button" key={card.id} aria-label={shown ? `Card ${card.id + 1}, ${card.value}${card.matched ? ', matched' : ''}` : `Card ${card.id + 1}, hidden`} className={card.matched ? 'is-matched' : ''} disabled={card.matched || state.locked || !myTurn || state.status !== 'playing'} onClick={() => onPlay({ kind: 'memory-flip', index: card.id })}>{shown ? card.value : '·'}</button> })}</div>}
    {state.game === 'rock-paper-scissors' && <div className="rps-choice-area">{state.revealed ? <div className="rps-reveal" aria-live="polite"><p>{state.revealed.choices[0]} <span>vs</span> {state.revealed.choices[1]}</p><strong>{state.revealed.result === 'draw' ? 'Round drawn' : `${state.players.find(player => player.id === state.revealed?.result)?.label} wins this round`}</strong></div> : <p>Choose together. Choices stay hidden until both players have picked.{submittedRps ? ' Your choice is locked for this round.' : ''}</p>}<div className="rps-choices">{(['rock', 'paper', 'scissors'] as const).map(choice => <button type="button" key={choice} disabled={!myTurn || state.status !== 'playing' || Boolean(state.revealed) || submittedRps} onClick={() => onPlay({ kind: 'rock-paper-scissors-pick', choice })}>{choice}</button>)}</div></div>}
    {feedback && <p className="form-status" role="status">{feedback}</p>}
    {state.status === 'waiting' && <p className="game-room-status">Waiting for the second player to join.</p>}
    {state.status === 'playing' && state.game !== 'rock-paper-scissors' && <p className="game-turn-help">{myTurn ? 'Your move.' : `Waiting for ${currentPlayer?.label ?? 'the other player'}.`}</p>}
  </div>
}

type RoomSession = { roomCode: string; game: MiniGameKind; player: GamePlayer; isHost: boolean; privateJwk?: JsonWebKey; snapshot?: MiniGameState }
const ROOM_SESSION_KEY = 'dineorbit:mini-game-room:v1'
function saveRoomSession(session: RoomSession) { try { sessionStorage.setItem(ROOM_SESSION_KEY, JSON.stringify(session)) } catch { /* Room still works if storage is disabled. */ } }
function clearRoomSession() { try { sessionStorage.removeItem(ROOM_SESSION_KEY) } catch { /* Ignore unavailable storage. */ } }
function loadRoomSession(): RoomSession | undefined {
  try {
    const value = sessionStorage.getItem(ROOM_SESSION_KEY)
    if (!value) return undefined
    const parsed = JSON.parse(value) as Partial<RoomSession>
    if (!parsed.roomCode || !/^[A-HJ-NP-Z2-9]{6}$/.test(parsed.roomCode) || !parsed.game || !parsed.player?.id || typeof parsed.player.label !== 'string' || typeof parsed.isHost !== 'boolean') return undefined
    if (parsed.snapshot && !validGameSnapshot(parsed.snapshot)) return undefined
    return parsed as RoomSession
  } catch { return undefined }
}
