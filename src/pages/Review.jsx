import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { Alert, GradeBadge, Spinner, fetchProfiles, fmtDateTime } from '../components/ui'

export default function Review() {
  const [farmers, setFarmers] = useState(null)
  const [lots, setLots] = useState(null)
  const [logs, setLogs] = useState([])
  const [owners, setOwners] = useState({})
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const [f, l, a] = await Promise.all([
      supabase.from('profiles').select('*').eq('role', 'farmer').eq('verified', false).order('created_at'),
      supabase.from('coffee_lots').select('*').eq('status', 'pending').order('created_at'),
      supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(15),
    ])
    const err = f.error || l.error
    if (err) return setError(err.message)
    setFarmers(f.data)
    setLots(l.data)
    setLogs(a.data ?? [])
    setOwners(await fetchProfiles(l.data.map((x) => x.farmer_id)))
  }, [])

  useEffect(() => { load() }, [load])

  async function verifyFarmer(id) {
    const { error } = await supabase.from('profiles').update({ verified: true }).eq('id', id)
    if (error) setError(error.message)
    else load()
  }
  async function setLot(id, status) {
    const { error } = await supabase.from('coffee_lots').update({ status }).eq('id', id)
    if (error) setError(error.message)
    else load()
  }

  if (!farmers || !lots) return error ? <Alert>{error}</Alert> : <Spinner />

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Cooperative review</h1>
      <Alert>{error}</Alert>

      <section className="card">
        <h2 className="mb-3 font-semibold">Farmers awaiting verification ({farmers.length})</h2>
        {farmers.length === 0 && <p className="text-sm text-muted">Nothing to verify.</p>}
        <ul className="divide-y divide-line">
          {farmers.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <div>
                <div className="font-medium">{p.full_name || '(no name)'}</div>
                <div className="text-xs text-muted">
                  {[p.organization, p.municipality, p.phone].filter(Boolean).join(' · ')}
                </div>
              </div>
              <button className="btn-green !py-1" onClick={() => verifyFarmer(p.id)}>Verify farmer</button>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2 className="mb-3 font-semibold">Lots awaiting verification ({lots.length})</h2>
        {lots.length === 0 && <p className="text-sm text-muted">Nothing to verify.</p>}
        <ul className="divide-y divide-line">
          {lots.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <div>
                <Link to={`/lots/${l.id}`} className="font-medium underline">{l.name}</Link>{' '}
                <GradeBadge grade={l.grade} />
                <div className="text-xs text-muted">
                  {l.lot_code} · {owners[l.farmer_id]?.full_name} · {l.variety} · {l.municipality}
                </div>
              </div>
              <div className="flex gap-2">
                <button className="btn-green !py-1" onClick={() => setLot(l.id, 'verified')}>Verify</button>
                <button className="btn-danger !py-1" onClick={() => setLot(l.id, 'rejected')}>Reject</button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2 className="mb-3 font-semibold">Recent activity (audit log)</h2>
        <ul className="space-y-1 text-xs text-ink-2">
          {logs.map((g) => (
            <li key={g.id}>
              {fmtDateTime(g.created_at)} · <b>{g.action}</b> on {g.entity}
              {g.details?.status ? ` (${g.details.status})` : ''}
            </li>
          ))}
          {logs.length === 0 && <li>No activity yet.</li>}
        </ul>
      </section>
    </div>
  )
}
