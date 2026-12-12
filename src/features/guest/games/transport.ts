import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'
import type { GameAction, GamePlayer, MiniGameState, RoomPresence, RpsChoice } from './types'
import { supabaseClient } from './supabase'

export type WireMessage =
  | { type: 'join-request'; player: GamePlayer }
  | { type: 'sync-request'; playerId: string }
  | { type: 'snapshot'; state: MiniGameState; revision: number; hostId: string; hostPublicKey?: JsonWebKey }
  | { type: 'action'; playerId: string; action: Exclude<GameAction, { kind: 'rock-paper-scissors-pick' }> }
  | { type: 'action-rejected'; playerId: string; reason: string }
  | { type: 'rps-pick'; playerId: string; encryptedChoice: string }
  | { type: 'room-closed'; message: string }
  | { type: 'seat-full' }

export type RoomCallbacks = {
  onMessage: (message: WireMessage) => void
  onPresence: (players: RoomPresence[]) => void
  onStatus: (status: string) => void
}
export type RoomTransport = {
  send: (message: WireMessage) => Promise<void>
  track: () => Promise<void>
  players: () => RoomPresence[]
  dispose: () => Promise<void>
}
export type RoomConnectOptions = { roomCode: string; player: GamePlayer; isHost: boolean; callbacks: RoomCallbacks; client?: SupabaseClient }

export function createPlayerId() {
  const key = 'dineorbit:game-player:v1'
  try {
    const existing = sessionStorage.getItem(key)
    if (existing) return existing
    const id = crypto.randomUUID()
    sessionStorage.setItem(key, id)
    return id
  } catch { return crypto.randomUUID() }
}

export function createRoomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(6))
  return Array.from(bytes, byte => alphabet[byte % alphabet.length]).join('')
}

export async function connectRoom(options: RoomConnectOptions): Promise<RoomTransport> {
  const client = options.client ?? supabaseClient
  if (!client) throw new Error('Supabase is not configured for online games.')
  const { roomCode, player, isHost, callbacks } = options
  const channel: RealtimeChannel = client.channel(`dineorbit-room:${roomCode}`, {
    config: { private: false, broadcast: { self: false, ack: true }, presence: { key: player.id } },
  })
  const presence = () => Object.values(channel.presenceState<RoomPresence>()).flat()
  let waitForHostPresence: (() => void) | undefined
  const notifyPresence = () => {
    const members = presence()
    if (members.some(member => member.isHost)) waitForHostPresence?.()
    callbacks.onPresence(members)
  }
  channel.on('broadcast', { event: 'game-message' }, ({ payload }) => {
    if (isWireMessage(payload)) callbacks.onMessage(payload)
  }).on('presence', { event: 'sync' }, notifyPresence)
    .on('presence', { event: 'join' }, notifyPresence)
    .on('presence', { event: 'leave' }, notifyPresence)

  await new Promise<void>((resolve, reject) => {
    const timeout = globalThis.setTimeout(() => reject(new Error('Could not connect to the game room. Check the Supabase URL and key, then try again.')), 12_000)
    channel.subscribe(status => {
      callbacks.onStatus(status)
      if (status === 'SUBSCRIBED') { globalThis.clearTimeout(timeout); resolve() }
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        globalThis.clearTimeout(timeout)
        reject(new Error(`Game room connection failed (${status}).`))
      }
    })
  })
  if (!isHost) {
    if (!presence().some(member => member.isHost)) {
      try {
        await new Promise<void>((resolve, reject) => {
          const timeout = globalThis.setTimeout(() => {
            waitForHostPresence = undefined
            reject(new Error('Room not found or the host has left. Check the code and try again.'))
          }, 8_000)
          waitForHostPresence = () => {
            globalThis.clearTimeout(timeout)
            waitForHostPresence = undefined
            resolve()
          }
          if (presence().some(member => member.isHost)) waitForHostPresence?.()
        })
      } catch (error) {
        await client.removeChannel(channel)
        throw error
      }
    }
    if (!presence().some(member => member.isHost)) {
      await client.removeChannel(channel)
      throw new Error('Room not found or the host has left. Check the code and try again.')
    }
  } else if (presence().length > 0) {
    await client.removeChannel(channel)
    throw new Error('Room code already exists.')
  }

  return {
    async send(message) {
      const status = await channel.send({ type: 'broadcast', event: 'game-message', payload: message })
      if (status !== 'ok') throw new Error('Your move did not reach the game room. Reconnecting…')
    },
    async track() {
      const status = await channel.track({ id: player.id, label: player.label, isHost, connectedAt: Date.now() } satisfies RoomPresence)
      if (status !== 'ok') throw new Error('Could not join the room presence. Please try again.')
    },
    players: presence,
    async dispose() { await client.removeChannel(channel) },
  }
}

export async function createRpsEncryptionKeyPair() {
  const pair = await crypto.subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['encrypt', 'decrypt'])
  return { publicKey: await crypto.subtle.exportKey('jwk', pair.publicKey), privateKey: pair.privateKey, privateJwk: await crypto.subtle.exportKey('jwk', pair.privateKey) }
}

export async function importRpsKeyPair(privateJwk: JsonWebKey) {
  const privateKey = await crypto.subtle.importKey('jwk', privateJwk, { name: 'RSA-OAEP', hash: 'SHA-256' }, true, ['decrypt'])
  const publicJwk: JsonWebKey = { kty: privateJwk.kty, n: privateJwk.n, e: privateJwk.e, alg: privateJwk.alg, ext: true, key_ops: ['encrypt'] }
  const publicKey = await crypto.subtle.importKey('jwk', publicJwk, { name: 'RSA-OAEP', hash: 'SHA-256' }, true, ['encrypt'])
  return { privateKey, publicKey: await crypto.subtle.exportKey('jwk', publicKey), privateJwk }
}

export async function encryptRpsChoice(publicJwk: JsonWebKey, choice: RpsChoice) {
  const publicKey = await crypto.subtle.importKey('jwk', publicJwk, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt'])
  const encrypted = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, publicKey, new TextEncoder().encode(choice))
  return bytesToBase64(new Uint8Array(encrypted))
}

export async function decryptRpsChoice(privateKey: CryptoKey, encryptedChoice: string): Promise<RpsChoice | undefined> {
  try {
    const bytes = Uint8Array.from(atob(encryptedChoice), char => char.charCodeAt(0))
    const plain = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, privateKey, bytes)
    const choice = new TextDecoder().decode(plain)
    return choice === 'rock' || choice === 'paper' || choice === 'scissors' ? choice : undefined
  } catch { return undefined }
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function isWireMessage(value: unknown): value is WireMessage {
  if (!value || typeof value !== 'object' || !('type' in value)) return false
  const message = value as Record<string, unknown>
  return ['join-request', 'sync-request', 'snapshot', 'action', 'action-rejected', 'rps-pick', 'room-closed', 'seat-full'].includes(String(message.type))
}
