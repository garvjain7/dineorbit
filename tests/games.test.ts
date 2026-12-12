import { describe, expect, it } from 'vitest'
import { addSecondPlayer, applyGameAction, createGame, publicGameSnapshot, resolveRpsRound } from '../src/features/guest/games/rules'

const host = { id: 'host', label: 'Table 1' }
const guest = { id: 'guest', label: 'Table 2' }

describe('mini-game rules', () => {
  it('starts Tic-Tac-Toe only after a second player joins and rejects out-of-turn moves', () => {
    const waiting = createGame('tic-tac-toe', host)
    expect(waiting.status).toBe('waiting')
    const game = addSecondPlayer(waiting, guest)
    expect(game.status).toBe('playing')
    expect(applyGameAction(game, guest.id, { kind: 'tic-tac-toe-move', index: 0 })).toMatchObject({ ok: false })
  })

  it('validates Tic-Tac-Toe squares and recognizes a win', () => {
    let game = addSecondPlayer(createGame('tic-tac-toe', host), guest)
    for (const [player, index] of [[host.id, 0], [guest.id, 3], [host.id, 1], [guest.id, 4]] as const) {
      const result = applyGameAction(game, player, { kind: 'tic-tac-toe-move', index })
      expect(result.ok).toBe(true)
      if (result.ok) game = result.state
    }
    expect(applyGameAction(game, host.id, { kind: 'tic-tac-toe-move', index: 2 })).toMatchObject({ ok: true, state: { status: 'finished', winner: host.id } })
    expect(applyGameAction(game, host.id, { kind: 'tic-tac-toe-move', index: 0 })).toMatchObject({ ok: false })
  })

  it('uses a 16-card Memory board and hides unopened card values in shared snapshots', () => {
    const waiting = createGame('memory-match', host, () => 0.4)
    expect(waiting.game).toBe('memory-match')
    if (waiting.game !== 'memory-match') return
    expect(waiting.cards).toHaveLength(16)
    const publicState = publicGameSnapshot(waiting)
    expect(publicState.game === 'memory-match' && publicState.cards.every(card => card.value === null)).toBe(true)
  })

  it('shows flips and scoring then keeps a successful pair matched', () => {
    const game = addSecondPlayer(createGame('memory-match', host, () => 0.4), guest)
    if (game.game !== 'memory-match') throw new Error('Expected memory game')
    const first = game.cards[0]!
    const pairIndex = game.cards.findIndex(card => card.id !== first.id && card.value === first.value)
    const firstFlip = applyGameAction(game, host.id, { kind: 'memory-flip', index: first.id })
    if (!firstFlip.ok || firstFlip.state.game !== 'memory-match') throw new Error('Expected first flip')
    const publicState = publicGameSnapshot(firstFlip.state)
    expect(publicState.game === 'memory-match' ? publicState.cards[first.id]?.value : undefined).toBe(first.value)
    const secondFlip = applyGameAction(firstFlip.state, host.id, { kind: 'memory-flip', index: pairIndex })
    expect(secondFlip.ok).toBe(true)
    if (secondFlip.ok && secondFlip.state.game === 'memory-match') {
      expect(secondFlip.state.scores[host.id]).toBe(1)
      expect(secondFlip.state.cards[first.id]?.matched).toBe(true)
      expect(secondFlip.state.cards[pairIndex]?.matched).toBe(true)
    }
  })

  it('keeps RPS unrevealed until the room controller resolves both private choices', () => {
    const game = addSecondPlayer(createGame('rock-paper-scissors', host), guest)
    expect(game.game === 'rock-paper-scissors' && game.revealed).toBeUndefined()
    if (game.game !== 'rock-paper-scissors') throw new Error('Expected RPS game')
    const result = resolveRpsRound(game, ['rock', 'scissors'])
    expect(result.revealed?.choices).toEqual(['rock', 'scissors'])
    expect(result.scores[host.id]).toBe(1)
  })
})
