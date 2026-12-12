import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'
import {
  Alert, GradeBadge, NumInput, Spinner, StatusBadge, fetchProfiles, fmtDateTime, peso, timeLeft, useNow,
} from '../components/ui'

export default function AuctionDetail() {
  const { id } = useParams()
  const { user, profile } = useAuth()
  const now = useNow(1000)
  const [auction, setAuction] = useState(undefined)
  const [lot, setLot] = useState(null)
  const [bids, setBids] = useState([])
  const [names, setNames] = useState({})
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')
  const closing = useRef(false)

  const load = useCallback(async () => {
    const { data: a, error } = await supabase.from('auctions').select('*').eq('id', id).maybeSingle()
    if (error) return setError(error.message)
    setAuction(a)
    if (!a) return
    const [{ data: l }, { data: b }] = await Promise.all([
      supabase.from('coffee_lots').select('*').eq('id', a.lot_id).maybeSingle(),
      supabase.from('bids').select('*').eq('auction_id', id).order('amount', { ascending: false }),
    ])
    setLot(l)
    setBids(b ?? [])
    setNames(await fetchProfiles([a.seller_id, a.winner_id, ...(b ?? []).map((x) => x.bidder_id)]))
  }, [id])

  useEffect(() => { load() }, [load])

  // Live updates: new bids and auction status changes
  useEffect(() => {
    const ch = supabase
      .channel(`auction-${id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bids', filter: `auction_id=eq.${id}` }, load)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'auctions', filter: `id=eq.${id}` }, load)
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [id, load])

  // Close the auction (server decides the winner) once the end time passes
  useEffect(() => {
    if (auction?.status === 'open' && new Date(auction.ends_at).getTime() <= now && !closing.current) {
      closing.current = true
      supabase.rpc('close_auction', { p_auction_id: id }).then(({ error }) => {
        if (error) {
          // keep closing=true so a failing call is not retried every second; the reason is shown to the user
          setError(`Could not close the auction: ${error.message}`)
          return
        }
        closing.current = false
        load()
      })
    }
  }, [now, auction, id, load])

  if (auction === undefined) return error ? <Alert>{error}</Alert> : <Spinner />
  if (auction === null) return <div className="card text-center">Auction not found. <Link to="/auctions" className="underline">Back</Link></div>

  const top = bids[0]
  const minimum = top ? Number(top.amount) + Number(auction.min_increment) : Number(auction.starting_price)
  const live = auction.status === 'open' && new Date(auction.ends_at).getTime() > now
  const isSeller = user?.id === auction.seller_id
  const name = (uid) => (uid === user?.id ? 'You' : names[uid]?.full_name || 'Bidder')

  async function bid(e) {
    e.preventDefault()
    setError('')
    setOk('')
    if (!/^\d+(\.\d{1,2})?$/.test(amount)) return setError('Enter your bid as a number, for example 1500 or 1500.50.')
    if (Number(amount) < minimum) return setError(`Your bid must be at least ${peso(minimum)}.`)
    setBusy(true)
    const { error } = await supabase.rpc('place_bid', { p_auction_id: id, p_amount: Number(amount) })
    setBusy(false)
    if (error) return setError(error.message)
    setAmount('')
    setOk('Bid placed!')
    load()
  }

  async function cancel() {
    if (!confirm('Cancel this auction?')) return
    const { error } = await supabase.rpc('cancel_auction', { p_auction_id: id })
    if (error) setError(error.message)
    else load()
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{lot?.name ?? 'Auction'}</h1>
          {lot && (
            <p className="text-sm text-muted">
              {lot.variety} · {lot.municipality} · {lot.weight_kg ? `${lot.weight_kg} kg · ` : ''}
              <Link to={`/lots/${lot.id}`} className="underline">full traceability record</Link>
            </p>
          )}
        </div>
        <div className="flex items-center gap-2"><GradeBadge grade={lot?.grade} /><StatusBadge status={auction.status} /></div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <section className="card lg:col-span-1">
          <div className="label">{auction.status === 'closed' ? 'Final price' : top ? 'Current highest bid' : 'Starting price'}</div>
          <div className="text-3xl font-semibold tracking-tight">
            {peso(auction.status === 'closed' ? auction.winning_amount : top?.amount ?? auction.starting_price)}
          </div>
          <div className="mt-3 text-sm text-muted">
            {live ? (
              <>Ends in <b className="text-accent">{timeLeft(auction.ends_at, now)}</b></>
            ) : (
              <>Ended {fmtDateTime(auction.ends_at)}</>
            )}
          </div>
          <div className="text-xs text-muted">Seller: {names[auction.seller_id]?.full_name || '—'}</div>

          {auction.status === 'closed' && (
            <div className="mt-3 rounded-lg bg-subtle p-3 text-sm">
              {auction.winner_id ? <>Won by <b>{name(auction.winner_id)}</b></> : 'Closed with no bids.'}
            </div>
          )}

          {live && profile?.role === 'buyer' && !isSeller && (
            <form onSubmit={bid} noValidate className="mt-4 space-y-2">
              <NumInput
                decimal
                maxLength={12}
                placeholder={`Min ${minimum}`}
                value={amount}
                onChange={setAmount}
                aria-label="Bid amount in PHP"
              />
              <button className="btn-primary w-full" disabled={busy}>{busy ? 'Placing…' : 'Place bid'}</button>
              <p className="text-xs text-muted">Minimum next bid: {peso(minimum)}</p>
            </form>
          )}
          {live && !user && <Link to="/login" className="btn-primary mt-4 w-full">Sign in to bid</Link>}
          {live && user && profile && profile.role !== 'buyer' && (
            <p className="mt-3 text-xs text-muted">Only buyer accounts can place bids.</p>
          )}
          {isSeller && auction.status === 'open' && bids.length === 0 && (
            <button className="btn-ghost mt-3 w-full text-bad-fg" onClick={cancel}>Cancel auction</button>
          )}
          <div className="mt-3 space-y-2"><Alert>{error}</Alert><Alert kind="ok">{ok}</Alert></div>
        </section>

        <section className="card lg:col-span-2">
          <h2 className="mb-3 font-semibold">Bid history ({bids.length})</h2>
          {bids.length === 0 && <p className="text-sm text-muted">No bids yet. Be the first!</p>}
          <ul className="divide-y divide-line">
            {bids.map((b, i) => (
              <li key={b.id} className="flex items-center justify-between py-2 text-sm">
                <div>
                  <span className="font-medium">{name(b.bidder_id)}</span>
                  {i === 0 && <span className="ml-2 rounded-full bg-ok-bg px-2 py-0.5 text-xs text-ok-fg">highest</span>}
                  <div className="text-xs text-muted">{fmtDateTime(b.created_at)}</div>
                </div>
                <div className="font-semibold">{peso(b.amount)}</div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
