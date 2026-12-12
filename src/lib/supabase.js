import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isConfigured = Boolean(url && key && !url.includes('YOUR-PROJECT'))

// Placeholder values keep the app rendering (with a setup banner) until .env is filled in.
export const supabase = createClient(
  isConfigured ? url : 'https://placeholder.supabase.co',
  isConfigured ? key : 'placeholder-key',
)

export const imageUrl = (path) =>
  supabase.storage.from('bean-images').getPublicUrl(path).data.publicUrl
