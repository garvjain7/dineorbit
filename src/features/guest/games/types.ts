export type MiniGameKind = 'tic-tac-toe' | 'memory-match' | 'rock-paper-scissors'
export type GamePlayer = { id: string; label: string }
export type PlayerMark = 'X' | 'O'
export type RpsChoice = 'rock' | 'paper' | 'scissors'

type GameBase = {
  version: 1
  roomCode?: string
  players: GamePlayer[]
  status: 'waiting' | 'playing' | 'finished'
  winner?: string | 'draw'
}

export type TicTacToeState = GameBase & {
  game: 'tic-tac-toe'
  board: Array<PlayerMark | null>
  turn: string
}

export type MemoryCard = { id: number; value: number | null; matched: boolean }
export type MemoryMatchState = GameBase & {
  game: 'memory-match'
  cards: MemoryCard[]
  flipped: number[]
  turn: string
  scores: Record<string, number>
  locked: boolean
}

export type RockPaperScissorsState = GameBase & {
  game: 'rock-paper-scissors'
  round: number
  scores: Record<string, number>
  revealed?: { choices: [RpsChoice, RpsChoice]; result: string | 'draw' }
}

export type MiniGameState = TicTacToeState | MemoryMatchState | RockPaperScissorsState

export type GameAction =
  | { kind: 'tic-tac-toe-move'; index: number }
  | { kind: 'memory-flip'; index: number }
  | { kind: 'rock-paper-scissors-pick'; choice: RpsChoice }

export type RoomPresence = GamePlayer & { connectedAt: number; isHost: boolean }
