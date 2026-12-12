import type { GameAction, GamePlayer, MiniGameKind, MiniGameState, MemoryMatchState, RpsChoice, RockPaperScissorsState, TicTacToeState } from './types'

const winningLines = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]]

export function createGame(kind: MiniGameKind, host: GamePlayer, random = Math.random, roomCode?: string): MiniGameState {
  const base = { version: 1 as const, roomCode, players: [host], status: 'waiting' as const }
  if (kind === 'tic-tac-toe') return { ...base, game: kind, board: Array(9).fill(null), turn: host.id }
  if (kind === 'memory-match') {
    const values = Array.from({ length: 8 }, (_, i) => i + 1).flatMap(value => [value, value])
    for (let i = values.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1)); [values[i], values[j]] = [values[j]!, values[i]!]
    }
    return { ...base, game: kind, cards: values.map((value, id) => ({ id, value, matched: false })), flipped: [], turn: host.id, scores: { [host.id]: 0 }, locked: false }
  }
  return { ...base, game: kind, round: 1, scores: { [host.id]: 0 } }
}

export function addSecondPlayer(state: MiniGameState, player: GamePlayer): MiniGameState {
  if (state.status !== 'waiting' || state.players.length !== 1 || player.id === state.players[0]?.id) return state
  const base = { ...state, status: 'playing' as const, players: [...state.players, player] }
  if (base.game === 'memory-match') return { ...base, scores: { ...base.scores, [player.id]: 0 } }
  if (base.game === 'rock-paper-scissors') return { ...base, scores: { ...base.scores, [player.id]: 0 } }
  return base
}

export type ActionResult = { ok: true; state: MiniGameState; settleAfterMs?: number } | { ok: false; reason: string }

export function applyGameAction(state: MiniGameState, actorId: string, action: GameAction): ActionResult {
  if (state.status !== 'playing') return { ok: false, reason: 'The game is not accepting moves right now.' }
  if (!state.players.some(player => player.id === actorId)) return { ok: false, reason: 'You are not a player in this room.' }
  if (state.game === 'tic-tac-toe') return applyTicTacToe(state, actorId, action)
  if (state.game === 'memory-match') return applyMemory(state, actorId, action)
  return { ok: false, reason: 'Rock Paper Scissors choices are handled privately by the room host.' }
}

function applyTicTacToe(state: TicTacToeState, actorId: string, action: GameAction): ActionResult {
  if (action.kind !== 'tic-tac-toe-move') return { ok: false, reason: 'That move does not belong to Tic-Tac-Toe.' }
  if (state.turn !== actorId) return { ok: false, reason: 'Wait for your turn.' }
  if (!Number.isInteger(action.index) || action.index < 0 || action.index > 8 || state.board[action.index] !== null) return { ok: false, reason: 'That square is unavailable.' }
  const mark: 'X' | 'O' = actorId === state.players[0]?.id ? 'X' : 'O'
  const board = [...state.board]; board[action.index] = mark
  const won = winningLines.some(line => { const [a, b, c] = line; return a !== undefined && b !== undefined && c !== undefined && Boolean(board[a]) && board[a] === board[b] && board[a] === board[c] })
  const draw = !won && board.every(Boolean)
  const players = state.players
  return { ok: true, state: { ...state, board, turn: players.find(player => player.id !== actorId)?.id ?? actorId, status: won || draw ? 'finished' : 'playing', ...(won ? { winner: actorId } : draw ? { winner: 'draw' } : {}) } }
}

function applyMemory(state: MemoryMatchState, actorId: string, action: GameAction): ActionResult {
  if (action.kind !== 'memory-flip') return { ok: false, reason: 'That move does not belong to Memory Match.' }
  if (state.turn !== actorId) return { ok: false, reason: 'Wait for your turn.' }
  if (state.locked) return { ok: false, reason: 'Wait for the current pair to resolve.' }
  if (!Number.isInteger(action.index) || action.index < 0 || action.index >= state.cards.length) return { ok: false, reason: 'That card is unavailable.' }
  const card = state.cards[action.index]
  if (!card || card.matched || state.flipped.includes(action.index)) return { ok: false, reason: 'That card is already open.' }
  const flipped = [...state.flipped, action.index]
  if (flipped.length < 2) return { ok: true, state: { ...state, flipped } }
  const first = state.cards[flipped[0]!]!
  const second = state.cards[flipped[1]!]!
  const matched = first.value !== null && first.value === second.value
  const cards = matched ? state.cards.map(item => flipped.includes(item.id) ? { ...item, matched: true } : item) : state.cards
  const scores = matched ? { ...state.scores, [actorId]: (state.scores[actorId] ?? 0) + 1 } : state.scores
  const finished = matched && cards.every(item => item.matched)
  let winner: string | 'draw' | undefined
  if (finished) {
    const a = scores[state.players[0]!.id] ?? 0
    const b = scores[state.players[1]!.id] ?? 0
    winner = a === b ? 'draw' : a > b ? state.players[0]!.id : state.players[1]!.id
  }
  return { ok: true, state: { ...state, cards, scores, flipped: matched ? [] : flipped, locked: true, status: finished ? 'finished' : 'playing', ...(winner ? { winner } : {}) }, settleAfterMs: 900 }
}

export function settleMemoryTurn(state: MiniGameState): MiniGameState {
  if (state.game !== 'memory-match' || !state.locked || state.status === 'finished') return state
  const lastPairMatched = state.flipped.length === 0
  return { ...state, locked: false, flipped: [], turn: lastPairMatched ? state.turn : state.players.find(player => player.id !== state.turn)?.id ?? state.turn }
}

export function publicGameSnapshot(state: MiniGameState): MiniGameState {
  if (state.game !== 'memory-match') return state
  return { ...state, cards: state.cards.map(card => card.matched || state.flipped.includes(card.id) ? card : { ...card, value: null }) }
}

export function resolveRpsRound(state: RockPaperScissorsState, choices: [RpsChoice, RpsChoice]): RockPaperScissorsState {
  const [left, right] = choices
  const result: string | 'draw' = left === right ? 'draw' : (left === 'rock' && right === 'scissors') || (left === 'scissors' && right === 'paper') || (left === 'paper' && right === 'rock') ? state.players[0]!.id : state.players[1]!.id
  const scores = result === 'draw' ? state.scores : { ...state.scores, [result]: (state.scores[result] ?? 0) + 1 }
  const done = state.round >= 3
  const a = scores[state.players[0]!.id] ?? 0
  const b = scores[state.players[1]!.id] ?? 0
  const winner = done ? a === b ? 'draw' : a > b ? state.players[0]!.id : state.players[1]!.id : undefined
  return { ...state, round: state.round + 1, scores, revealed: { choices, result }, status: done ? 'finished' : 'playing', ...(winner ? { winner } : {}) }
}

export function computerMove(state: MiniGameState, random = Math.random, memoryKnowledge: ReadonlyMap<number, number> = new Map()): GameAction | undefined {
  if (state.status !== 'playing') return undefined
  if (state.game === 'tic-tac-toe') {
    const mark = state.turn === state.players[0]?.id ? 'X' : 'O'
    const other = mark === 'X' ? 'O' : 'X'
    const available = state.board.map((cell, index) => cell ? -1 : index).filter(index => index >= 0)
    const findWinning = (target: string) => available.find(index => { const copy = [...state.board]; copy[index] = target as 'X' | 'O'; return winningLines.some(line => { const [a, b, c] = line; return a !== undefined && b !== undefined && c !== undefined && Boolean(copy[a]) && copy[a] === copy[b] && copy[a] === copy[c] }) })
    const index = findWinning(mark) ?? findWinning(other) ?? (state.board[4] === null ? 4 : undefined) ?? available[Math.floor(random() * available.length)]
    return index === undefined ? undefined : { kind: 'tic-tac-toe-move', index }
  }
  if (state.game === 'memory-match') {
    const available = state.cards.filter(card => !card.matched && !state.flipped.includes(card.id))
    const knownByValue = new Map<number, number[]>()
    for (const [id, value] of memoryKnowledge) if (available.some(card => card.id === id)) knownByValue.set(value, [...(knownByValue.get(value) ?? []), id])
    const match = [...knownByValue.values()].find(ids => ids.length > 1)?.[0]
    const currentlyOpen = state.flipped.map(id => state.cards[id]).filter((card): card is NonNullable<typeof card> => Boolean(card))
    const matchToOpen = currentlyOpen.map(card => available.find(item => item.value === card.value)?.id).find((id): id is number => id !== undefined)
    const index = matchToOpen ?? match ?? available[Math.floor(random() * available.length)]?.id
    return index === undefined ? undefined : { kind: 'memory-flip', index }
  }
  return undefined
}

export function validGameSnapshot(value: unknown): value is MiniGameState {
  if (!value || typeof value !== 'object') return false
  const state = value as Partial<MiniGameState>
  if (state.version !== 1 || !['tic-tac-toe', 'memory-match', 'rock-paper-scissors'].includes(state.game ?? '') || !Array.isArray(state.players) || state.players.length > 2) return false
  if (!state.players.every(player => player && typeof player.id === 'string' && typeof player.label === 'string')) return false
  if (!['waiting', 'playing', 'finished'].includes(state.status ?? '')) return false
  if (state.game === 'tic-tac-toe') return Array.isArray(state.board) && state.board.length === 9 && state.board.every(cell => cell === null || cell === 'X' || cell === 'O') && typeof state.turn === 'string'
  if (state.game === 'memory-match') return Array.isArray(state.cards) && state.cards.length === 16 && Array.isArray(state.flipped) && state.cards.every(card => Number.isInteger(card.id) && (Number.isInteger(card.value) || card.value === null) && typeof card.matched === 'boolean' && (card.matched || !state.flipped?.includes(card.id) || Number.isInteger(card.value))) && typeof state.turn === 'string' && Boolean(state.scores) && typeof state.locked === 'boolean'
  return state.game === 'rock-paper-scissors' && Number.isInteger(state.round) && Boolean(state.scores)
}
