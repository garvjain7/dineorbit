import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

export const supabaseReady = Boolean(supabaseUrl && supabasePublishableKey)
export const supabaseClient = supabaseReady
  ? createClient(supabaseUrl!, supabasePublishableKey!, { realtime: { params: { eventsPerSecond: 10 } } })
  : undefined

export function supabaseSetupMessage() {
  return 'Online rooms need VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env. Single-player games work without them.'
}
