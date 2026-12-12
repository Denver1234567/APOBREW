import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'
import { GRADES, MUNICIPALITIES, VARIETIES } from '../lib/constants'
import { Alert, GradeBadge, SoldBadge, Spinner, StatusBadge, fetchProfiles, fmtDate, peso } from '../components/ui'

export default function Lots({ scope }) {
  const { user, profile } = useAuth()
  const mine = scope === 'mine'
  const [lots, setLots] = useState(null)
  const [owners, setOwners] = useState({})
  const [error, setError] = useState('')
  const [f, setF] = useState({ q: '', variety: '', municipality: '', grade: '', avail: '' })

  useEffect(() => {
    setLots(null)
    ;(async () => {
      let q = supabase.from('coffee_lots').select('*').order('created_at', { ascending: false })
      q = mine ? q.eq('farmer_id', user.id) : q.eq('status', 'verified')
      const { data, error } = await q
      if (error) return setError(error.message)
      setLots(data)
      setOwners(await fetchProfiles(data.map((l) => l.farmer_id)))
    })()
  }, [mine, user?.id])

  const shown = useMemo(() => {
    if (!lots) return []
    const needle = f.q.trim().toLowerCase()
    return lots.filter(
      (l) =>
        (!f.variety || l.variety === f.variety) &&
        (!f.municipality || l.municipality === f.municipality) &&
        (!f.grade || String(l.grade) === f.grade) &&
        (!f.avail || (f.avail === 'sold' ? !!l.sold_at : !l.sold_at)) &&
        (!needle ||
          [l.name, l.lot_code, l.farm_name, owners[l.farmer_id]?.full_name].some((v) =>
            v?.toLowerCase().includes(needle),
          )),
    )
  }, [lots, f, owners])

  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{mine ? 'My coffee lots' : 'Specialty coffee lots'}</h1>
        {mine && (
          <Link to="/lots/new" className="btn-primary">+ New lot</Link>
        )}
      </div>

      {mine && profile && !profile.verified && (
        <Alert kind="info">Your account is not verified yet, so you cannot register lots. Ask your cooperative admin to verify you.</Alert>
      )}

      <div className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <input className="input" placeholder="Search name, code, farmer…" value={f.q} onChange={set('q')} />
        <select className="input" value={f.variety} onChange={set('variety')}>
          <option value="">All varieties</option>
          {VARIETIES.map((v) => <option key={v}>{v}</option>)}
        </select>
        <select className="input" value={f.municipality} onChange={set('municipality')}>
          <option value="">All municipalities</option>
          {MUNICIPALITIES.map((v) => <option key={v}>{v}</option>)}
        </select>
        <select className="input" value={f.grade} onChange={set('grade')}>
          <option value="">All grades</option>
          {Object.entries(GRADES).map(([g, v]) => <option key={g} value={g}>{v.label} ({v.range})</option>)}
        </select>
        <select className="input" value={f.avail} onChange={set('avail')} aria-label="Availability">
          <option value="">Available and sold</option>
          <option value="available">Available</option>
          <option value="sold">Sold</option>
        </select>
      </div>

      <Alert>{error}</Alert>
      {!lots && !error && <Spinner />}
      {lots && shown.length === 0 && <p className="py-8 text-center text-sm text-muted">No lots found.</p>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((l) => (
          <Link key={l.id} to={`/lots/${l.id}`} className="card block hover:border-muted">
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-semibold">{l.name}</h2>
              <div className="flex items-center gap-1.5"><GradeBadge grade={l.grade} />{l.sold_at && <SoldBadge />}</div>
            </div>
            <p className="text-xs text-muted">{l.lot_code}</p>
            <dl className="mt-3 space-y-1 text-sm text-ink-2">
              <div>{l.variety}{l.processing_method ? ` · ${l.processing_method}` : ''}</div>
              <div>{[l.barangay, l.municipality].filter(Boolean).join(', ') || '—'}</div>
              <div>{l.weight_kg ? `${l.weight_kg} kg` : ''} {l.harvest_date ? `· harvested ${fmtDate(l.harvest_date)}` : ''}</div>
              <div className="text-muted">by {owners[l.farmer_id]?.full_name || '—'}</div>
            </dl>
            {l.sold_at && <p className="mt-2 text-sm font-medium text-accent">Sold for {peso(l.sold_price)} · {fmtDate(l.sold_at)}</p>}
            {mine && <div className="mt-3"><StatusBadge status={l.status} /></div>}
          </Link>
        ))}
      </div>
    </div>
  )
}
