import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import TraceQR from '../components/TraceQR'
import { supabase, imageUrl } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'
import { GRADES, STAGES } from '../lib/constants'
import { assessImage } from '../lib/ai'
import BeanScanner from '../components/BeanScanner'
import { allClear, futureDateTimeError, numberError } from '../lib/validate'
import {
  Alert, Field, GradeBadge, NumInput, SoldBadge, Spinner, StatusBadge, fetchProfiles, fmtDate, fmtDateTime, peso,
} from '../components/ui'

export default function LotDetail() {
  const { id } = useParams()
  const { user, isStaff } = useAuth()
  const navigate = useNavigate()
  const [lot, setLot] = useState(undefined)
  const [owner, setOwner] = useState(null)
  const [events, setEvents] = useState([])
  const [images, setImages] = useState([])
  const [assessments, setAssessments] = useState([])
  const [auction, setAuction] = useState(null)
  const [error, setError] = useState('')
  const closeTried = useRef(null)

  const load = useCallback(async () => {
    const { data: l, error } = await supabase.from('coffee_lots').select('*').eq('id', id).maybeSingle()
    if (error) return setError(error.message)
    setLot(l)
    if (!l) return
    const [ev, im, qa, au, prof] = await Promise.all([
      supabase.from('trace_events').select('*').eq('lot_id', id).order('event_date').order('created_at'),
      supabase.from('bean_images').select('*').eq('lot_id', id).order('created_at', { ascending: false }),
      supabase.from('quality_assessments').select('*').eq('lot_id', id).order('created_at', { ascending: false }),
      supabase.from('auctions').select('*').eq('lot_id', id).order('created_at', { ascending: false }).limit(1),
      fetchProfiles([l.farmer_id]),
    ])
    const a = au.data?.[0] ?? null
    // An auction whose time has passed is closed now (the server picks the winner and records the sale on the lot).
    if (a && a.status === 'open' && new Date(a.ends_at).getTime() <= Date.now() && closeTried.current !== a.id) {
      closeTried.current = a.id
      const { error: ce } = await supabase.rpc('close_auction', { p_auction_id: a.id })
      if (!ce) return load()
    }
    setEvents(ev.data ?? [])
    setImages(im.data ?? [])
    setAssessments(qa.data ?? [])
    setAuction(a)
    setOwner(prof[l.farmer_id] ?? null)
  }, [id])

  useEffect(() => { load() }, [load])

  if (lot === undefined) return error ? <Alert>{error}</Alert> : <Spinner />
  if (lot === null) {
    return (
      <div className="card text-center">
        <p>This lot was not found, or it has not been verified for public viewing yet.</p>
        <Link to="/lots" className="btn-ghost mt-3">Back to lots</Link>
      </div>
    )
  }

  const isOwner = user?.id === lot.farmer_id
  const latest = assessments[0]

  async function review(status) {
    const { error } = await supabase.from('coffee_lots').update({ status }).eq('id', lot.id)
    if (error) setError(error.message)
    else load()
  }

  async function remove() {
    if (!confirm('Delete this lot? This cannot be undone.')) return
    const { error } = await supabase.from('coffee_lots').delete().eq('id', lot.id)
    if (error) setError(error.message)
    else navigate('/my-lots')
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{lot.name}</h1>
          <p className="text-sm text-muted">Lot code {lot.lot_code}</p>
        </div>
        <div className="flex items-center gap-2">
          <GradeBadge grade={lot.grade} />
          {lot.sold_at && <SoldBadge />}
          {(isOwner || isStaff) && <StatusBadge status={lot.status} />}
        </div>
      </div>

      <Alert>{error}</Alert>
      {lot.status !== 'verified' && (isOwner || isStaff) && (
        <Alert kind="info">
          {lot.status === 'pending'
            ? 'This lot is awaiting verification by a cooperative admin. It is only visible to you and admins until then.'
            : 'This lot was rejected. Edit details by registering a new lot, or contact your cooperative.'}
        </Alert>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <h2 className="mb-3 font-semibold">Origin & details</h2>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
              {[
                ['Farmer', owner?.full_name],
                ['Association', owner?.organization],
                ['Farm', lot.farm_name],
                ['Location', [lot.barangay, lot.municipality].filter(Boolean).join(', ')],
                ['Altitude', lot.altitude_masl ? `${lot.altitude_masl} masl` : null],
                ['Variety', lot.variety],
                ['Processing', lot.processing_method],
                ['Harvest date', fmtDate(lot.harvest_date)],
                ['Weight', lot.weight_kg ? `${lot.weight_kg} kg` : null],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="label !mb-0">{k}</dt>
                  <dd>{v || '—'}</dd>
                </div>
              ))}
            </dl>
            {lot.description && <p className="mt-4 text-sm text-ink-2">{lot.description}</p>}
          </section>

          <Timeline lot={lot} events={events} canAdd={isOwner || isStaff} onAdded={load} userId={user?.id} setError={setError} />

          <Quality
            lot={lot} images={images} assessments={assessments} canUpload={isOwner}
            onDone={load} userId={user?.id} setError={setError}
          />
        </div>

        <aside className="space-y-5">
          <section className="card text-center">
            <h2 className="mb-3 font-semibold">Traceability QR</h2>
            {lot.status === 'verified' ? (
              <TraceQR lot={lot} />
            ) : (
              <p className="text-sm text-muted">Available once the lot is verified.</p>
            )}
          </section>

          {latest && (
            <section className="card">
              <h2 className="mb-2 font-semibold">Current grade</h2>
              <div className="flex items-center gap-2"><GradeBadge grade={lot.grade} /><span className="text-sm">{lot.defect_percentage}% defects</span></div>
              <p className="mt-1 text-xs text-muted">{GRADES[lot.grade]?.range}</p>
            </section>
          )}

          <AuctionPanel lot={lot} auction={auction} isOwner={isOwner} onDone={load} setError={setError} />

          {isStaff && lot.status !== 'verified' && (
            <section className="card space-y-2">
              <h2 className="font-semibold">Cooperative review</h2>
              {!lot.grade && <p className="text-xs text-muted">Tip: the farmer has not uploaded a graded bean image yet.</p>}
              <div className="flex gap-2">
                <button className="btn-green flex-1" onClick={() => review('verified')}>Verify</button>
                {lot.status !== 'rejected' && <button className="btn-danger flex-1" onClick={() => review('rejected')}>Reject</button>}
              </div>
            </section>
          )}

          {isOwner && lot.status === 'pending' && (
            <button className="btn-ghost w-full text-bad-fg" onClick={remove}>Delete lot</button>
          )}
        </aside>
      </div>
    </div>
  )
}

function Timeline({ lot, events, canAdd, onAdded, userId, setError }) {
  const [stage, setStage] = useState('processing')
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)

  async function add(e) {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase.from('trace_events').insert({
      lot_id: lot.id, stage, event_date: date, notes: notes.trim() || null, created_by: userId,
    })
    setBusy(false)
    if (error) return setError(error.message)
    setNotes('')
    onAdded()
  }

  return (
    <section className="card">
      <h2 className="mb-3 font-semibold">Chain of custody</h2>
      {events.length === 0 && <p className="text-sm text-muted">No events recorded yet.</p>}
      <ol className="relative space-y-4 border-l-2 border-line pl-5">
        {events.map((ev) => (
          <li key={ev.id} className="relative">
            <span className="absolute -left-[27px] top-1 h-3 w-3 rounded-full bg-accent ring-4 ring-surface" />
            <div className="text-sm font-medium capitalize">{ev.stage}</div>
            <div className="text-xs text-muted">{fmtDate(ev.event_date)}</div>
            {ev.notes && <p className="text-sm text-ink-2">{ev.notes}</p>}
          </li>
        ))}
      </ol>
      {canAdd && (
        <form onSubmit={add} className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-[1fr_1fr_2fr_auto]">
          <select className="input capitalize" value={stage} onChange={(e) => setStage(e.target.value)}>
            {STAGES.filter((s) => s !== 'sale').map((s) => <option key={s}>{s}</option>)}
          </select>
          <input className="input" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
          <input className="input" placeholder="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
          <button className="btn-primary" disabled={busy}>Add</button>
        </form>
      )}
    </section>
  )
}

function Quality({ lot, images, assessments, canUpload, onDone, userId, setError }) {
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  function pick(f) {
    setFile(f)
    setMsg('')
  }

  async function grade() {
    setError('')
    setMsg('')
    setBusy(true)
    try {
      const result = await assessImage(file)
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '')
      const path = `${userId}/${lot.id}/${crypto.randomUUID()}.${ext}`
      const up = await supabase.storage.from('bean-images').upload(path, file, { contentType: file.type })
      if (up.error) throw up.error
      const { data: img, error: e1 } = await supabase
        .from('bean_images')
        .insert({ lot_id: lot.id, path, uploaded_by: userId })
        .select()
        .single()
      if (e1) throw e1
      const { error: e2 } = await supabase.from('quality_assessments').insert({
        lot_id: lot.id,
        image_id: img.id,
        total_beans: result.total_beans,
        defect_beans: result.defect_beans,
        defect_percentage: result.defect_percentage,
        grade: result.grade,
        breakdown: result.breakdown,
        confidence: result.confidence,
        model_version: result.model_version,
        created_by: userId,
      })
      if (e2) throw e2
      setFile(null)
      setMsg(`Assessment saved: Grade ${result.grade} (${result.defect_percentage}% defects).`)
      onDone()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const imgById = Object.fromEntries(images.map((i) => [i.id, i]))

  return (
    <section className="card">
      <h2 className="mb-3 font-semibold">AI quality assessment</h2>

      {canUpload && (
        <div className="mb-4 rounded-lg border border-dashed border-line bg-subtle p-4">
          <p className="mb-2 text-xs text-muted">
            Tips: spread beans in a single layer on a plain, light background · use daylight, no glare · hold the camera
            directly above · keep the photo sharp.
          </p>
          <BeanScanner file={file} onFile={pick} disabled={busy} />
          <button className="btn-primary mt-3" disabled={!file || busy} onClick={grade}>
            {busy ? 'Analyzing…' : 'Grade this photo'}
          </button>
          {busy && <p className="mt-2 text-xs text-muted">The first grade after a quiet period can take up to a minute while the AI service wakes up.</p>}
          <div className="mt-3"><Alert kind="ok">{msg}</Alert></div>
        </div>
      )}

      {assessments.length === 0 && <p className="text-sm text-muted">No assessments yet.</p>}
      <div className="space-y-3">
        {assessments.map((a) => {
          const im = imgById[a.image_id]
          return (
            <div key={a.id} className="flex gap-3 rounded-lg border border-line p-3">
              {im && <img src={imageUrl(im.path)} alt="" className="h-20 w-20 rounded-md object-cover" />}
              <div className="min-w-0 flex-1 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <GradeBadge grade={a.grade} />
                  <span className="font-medium">{a.defect_percentage}% defects</span>
                  <span className="text-muted">({a.defect_beans}/{a.total_beans} regions flagged)</span>
                </div>
                {Object.keys(a.breakdown ?? {}).length > 0 && (
                  <div className="mt-1 text-xs text-muted">
                    {Object.entries(a.breakdown).filter(([, n]) => n > 0).map(([k, n]) => `${k.replace(/_/g, ' ')}: ${n}`).join(' · ')}
                  </div>
                )}
                <div className="mt-1 text-xs text-muted">
                  {fmtDateTime(a.created_at)} · model {a.model_version}
                  {a.model_version === 'mock-v0' && (
                    <span className="ml-1 rounded bg-warn-bg px-1.5 py-0.5 text-warn-fg">demo result, not a real AI grade</span>
                  )}
                  {a.model_version?.startsWith('proto') && (
                    <span className="ml-1 rounded bg-warn-bg px-1.5 py-0.5 text-warn-fg">prototype model (synthetic defects), not validated</span>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

function AuctionPanel({ lot, auction, isOwner, onDone, setError }) {
  const navigate = useNavigate()
  const [price, setPrice] = useState('')
  const [inc, setInc] = useState('10')
  const [ends, setEnds] = useState('')
  const [busy, setBusy] = useState(false)
  const [errs, setErrs] = useState({})

  if (lot.sold_at) {
    return (
      <section className="card space-y-2">
        <h2 className="font-semibold">Sold at auction</h2>
        <p className="text-sm">{peso(lot.sold_price)} · {fmtDate(lot.sold_at)}</p>
        <p className="text-xs text-muted">This sale is recorded in the lot's chain of custody.</p>
        {auction && <Link to={`/auctions/${auction.id}`} className="btn-ghost w-full">View auction result</Link>}
      </section>
    )
  }

  if (auction && auction.status === 'open') {
    return (
      <section className="card space-y-2">
        <h2 className="font-semibold">Auction</h2>
        <p className="text-sm">Open · starts at {peso(auction.starting_price)}</p>
        <Link to={`/auctions/${auction.id}`} className="btn-primary w-full">View auction</Link>
      </section>
    )
  }

  if (auction && auction.status === 'closed') {
    return (
      <section className="card space-y-2">
        <h2 className="font-semibold">Last auction</h2>
        <p className="text-sm">{auction.winning_amount ? `Sold at ${peso(auction.winning_amount)}` : 'Closed with no bids'}</p>
        <Link to={`/auctions/${auction.id}`} className="btn-ghost w-full">View result</Link>
      </section>
    )
  }

  if (!isOwner || lot.status !== 'verified' || !lot.grade) {
    return isOwner ? (
      <section className="card text-sm text-muted">
        To auction this lot it must be <b>verified</b> by a cooperative admin and have an <b>AI quality assessment</b>.
      </section>
    ) : null
  }

  async function create(e) {
    e.preventDefault()
    const v = {
      price: numberError(price, 'Starting price', { positive: true, max: 100000000 }),
      inc: numberError(inc, 'Bid increment', { positive: true, max: 100000000 }),
      ends: futureDateTimeError(ends, 'End time'),
    }
    setErrs(v)
    if (!allClear(v)) return
    setBusy(true)
    const { data, error } = await supabase
      .from('auctions')
      .insert({
        lot_id: lot.id,
        starting_price: Number(price),
        min_increment: Number(inc),
        ends_at: new Date(ends).toISOString(),
      })
      .select()
      .single()
    setBusy(false)
    if (error) return setError(error.message)
    onDone()
    navigate(`/auctions/${data.id}`)
  }

  return (
    <form onSubmit={create} noValidate className="card space-y-3">
      <h2 className="font-semibold">Start a micro-lot auction</h2>
      <Field label="Starting price (PHP, numbers only)" error={errs.price}>
        <NumInput decimal maxLength={12} value={price} onChange={setPrice} invalid={!!errs.price} />
      </Field>
      <Field label="Minimum bid increment (PHP, numbers only)" error={errs.inc}>
        <NumInput decimal maxLength={12} value={inc} onChange={setInc} invalid={!!errs.inc} />
      </Field>
      <Field label="Ends at" error={errs.ends}>
        <input className="input" type="datetime-local" value={ends} onChange={(e) => setEnds(e.target.value)} />
      </Field>
      <button className="btn-primary w-full" disabled={busy}>{busy ? 'Creating…' : 'Open auction'}</button>
      <p className="text-xs text-muted">Payment and delivery are arranged outside the system.</p>
    </form>
  )
}
