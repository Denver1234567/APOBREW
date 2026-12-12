import { useEffect, useState } from 'react'
import { GRADES } from '../lib/constants'
import { supabase } from '../lib/supabase'

export function Spinner({ label = 'Loading…' }) {
  return <div className="py-10 text-center text-sm text-muted">{label}</div>
}

export function Alert({ kind = 'error', children }) {
  if (!children) return null
  const cls = {
    error: 'border-bad-fg/30 bg-bad-bg text-bad-fg',
    ok: 'border-ok-fg/30 bg-ok-bg text-ok-fg',
    info: 'border-warn-fg/30 bg-warn-bg text-warn-fg',
  }[kind]
  return <div className={`rounded-lg border px-3 py-2 text-sm ${cls}`}>{children}</div>
}

export function GradeBadge({ grade }) {
  if (!grade) return <span className="rounded-full bg-subtle px-2 py-0.5 text-xs text-muted">Ungraded</span>
  const g = GRADES[grade]
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${g.color}`}>{g.label}</span>
}

export function StatusBadge({ status }) {
  const map = {
    pending: 'bg-warn-bg text-warn-fg',
    verified: 'bg-ok-bg text-ok-fg',
    rejected: 'bg-bad-bg text-bad-fg',
    open: 'bg-ok-bg text-ok-fg',
    closed: 'bg-subtle text-ink-2',
    cancelled: 'bg-bad-bg text-bad-fg',
  }
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${map[status] ?? 'bg-subtle'}`}>
      {status}
    </span>
  )
}

export function SoldBadge() {
  return <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-accent-ink">Sold</span>
}

export function Field({ label, children, hint, error }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {error ? (
        <span role="alert" className="mt-1 block text-xs font-medium text-bad-fg">{error}</span>
      ) : (
        hint && <span className="mt-1 block text-xs text-muted">{hint}</span>
      )}
    </label>
  )
}

/**
 * Numbers-only text input. Letters, symbols and spaces cannot be typed or pasted.
 * decimal: allow one '.' (max `places` digits after it). maxLength limits total characters.
 * onChange receives the cleaned string.
 */
export function NumInput({ value, onChange, decimal = false, places = 2, maxLength, invalid, className = '', ...rest }) {
  const clean = (raw) => {
    let v = String(raw).replace(decimal ? /[^\d.]/g : /\D/g, '')
    if (decimal) {
      const i = v.indexOf('.')
      if (i !== -1) v = v.slice(0, i + 1) + v.slice(i + 1).replace(/\./g, '').slice(0, places)
    }
    return maxLength ? v.slice(0, maxLength) : v
  }
  return (
    <input
      {...rest}
      type="text"
      inputMode={decimal ? 'decimal' : 'numeric'}
      autoComplete="off"
      value={value}
      aria-invalid={invalid ? 'true' : undefined}
      className={`input ${invalid ? '!border-bad-fg' : ''} ${className}`}
      onChange={(e) => onChange(clean(e.target.value))}
    />
  )
}

export const peso = (n) =>
  n == null ? '—' : new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(n)

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' }) : '—')
export const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }) : '—')

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return now
}

export function timeLeft(endsAt, now) {
  const ms = new Date(endsAt).getTime() - now
  if (ms <= 0) return 'Ended'
  const s = Math.floor(ms / 1000)
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (d > 0) return `${d}d ${h}h ${m}m`
  if (h > 0) return `${h}h ${m}m ${sec}s`
  return `${m}m ${sec}s`
}

/** Fetch non-sensitive profile info (name, org, municipality) for a list of user ids. */
export async function fetchProfiles(ids) {
  const uniq = [...new Set(ids.filter(Boolean))]
  if (!uniq.length) return {}
  const { data } = await supabase.from('public_profiles').select('*').in('id', uniq)
  return Object.fromEntries((data ?? []).map((p) => [p.id, p]))
}
