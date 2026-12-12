import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { Alert, GradeBadge, Spinner, StatusBadge, peso, timeLeft, useNow } from '../components/ui'

export default function Auctions() {
  const [rows, setRows] = useState(null)
  const [tab, setTab] = useState('open')
  const [error, setError] = useState('')
  const now = useNow(1000)

  useEffect(() => {
    setRows(null)
    let cancelled = false
    const fetchAuctions = () => supabase
      .from('auctions')
      .select('*, lot:coffee_lots(id, name, variety, municipality, grade, weight_kg, lot_code)')
      .eq('status', tab)
      .order(tab === 'open' ? 'ends_at' : 'created_at', { ascending: tab === 'open' })
    ;(async () => {
      setError('')
      let { data, error } = await fetchAuctions()
      if (error) return setError(error.message)
      // Auctions whose end time has passed are closed here (the server picks the winner), so "Open" is never stale.
      const expired = tab === 'open' ? data.filter((a) => new Date(a.ends_at).getTime() <= Date.now()) : []
      if (expired.length) {
        await Promise.allSettled(expired.map((a) => supabase.rpc('close_auction', { p_auction_id: a.id })))
        ;({ data, error } = await fetchAuctions())
        if (error) return setError(error.message)
      }
      if (cancelled) return
      const ids = data.map((a) => a.id)
      const top = {}
      if (ids.length) {
        const { data: bids } = await supabase.from('bids').select('auction_id, amount').in('auction_id', ids)
        bids?.forEach((b) => { top[b.auction_id] = Math.max(top[b.auction_id] ?? 0, Number(b.amount)) })
      }
      if (!cancelled) setRows(data.map((a) => ({ ...a, topBid: top[a.id] ?? null })))
    })()
    return () => { cancelled = true }
  }, [tab])

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Micro-lot auctions</h1>
        <div className="flex gap-1">
          {['open', 'closed'].map((t) => (
            <button key={t} onClick={() => setTab(t)} className={tab === t ? 'btn-primary !py-1' : 'btn-ghost !py-1'}>
              {t === 'open' ? 'Open' : 'Closed'}
            </button>
          ))}
        </div>
      </div>
      <Alert>{error}</Alert>
      {!rows && !error && <Spinner />}
      {rows?.length === 0 && <p className="py-8 text-center text-sm text-muted">No {tab} auctions.</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rows?.map((a) => (
          <Link key={a.id} to={`/auctions/${a.id}`} className="card block hover:border-muted">
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-semibold">{a.lot?.name}</h2>
              <GradeBadge grade={a.lot?.grade} />
            </div>
            <p className="text-sm text-muted">{a.lot?.variety} · {a.lot?.municipality}{a.lot?.weight_kg ? ` · ${a.lot.weight_kg} kg` : ''}</p>
            <div className="mt-3 flex items-end justify-between">
              <div>
                <div className="label !mb-0">{a.status === 'closed' ? 'Final price' : a.topBid ? 'Current bid' : 'Starting price'}</div>
                <div className="text-xl font-semibold tracking-tight">
                  {peso(a.status === 'closed' ? a.winning_amount : a.topBid ?? a.starting_price)}
                </div>
              </div>
              {a.status === 'open' ? (
                <span className="text-sm font-medium text-accent">{timeLeft(a.ends_at, now)}</span>
              ) : (
                <StatusBadge status={a.status} />
              )}
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
