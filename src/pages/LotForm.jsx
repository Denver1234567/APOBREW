import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'
import { MUNICIPALITIES, PROCESSES, VARIETIES } from '../lib/constants'
import { Alert, Field, NumInput } from '../components/ui'
import { allClear, dateNotFutureError, numberError, requiredError } from '../lib/validate'

export default function LotForm() {
  const { user, profile } = useAuth()
  const navigate = useNavigate()
  const [f, setF] = useState({
    name: '', variety: 'Arabica', farm_name: '', municipality: profile?.municipality || 'Santa Cruz',
    barangay: '', altitude_masl: '', harvest_date: '', processing_method: 'Washed', weight_kg: '', description: '',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [errors, setErrors] = useState({})
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const setVal = (k) => (v) => setF((s) => ({ ...s, [k]: v }))

  const validate = () => ({
    name: requiredError(f.name, 'Lot name'),
    altitude_masl: numberError(f.altitude_masl, 'Altitude', { integer: true, max: 3000, required: false }),
    weight_kg: numberError(f.weight_kg, 'Weight', { positive: true, max: 100000 }),
    harvest_date: dateNotFutureError(f.harvest_date, 'Harvest date'),
  })
  const touch = (k) => () => setErrors((e) => ({ ...e, [k]: validate()[k] }))

  async function submit(e) {
    e.preventDefault()
    setError('')
    const errs = validate()
    setErrors(errs)
    if (!allClear(errs)) return setError('Please fix the highlighted fields.')
    setBusy(true)
    const row = {
      farmer_id: user.id,
      name: f.name.trim(),
      variety: f.variety,
      farm_name: f.farm_name.trim() || null,
      municipality: f.municipality,
      barangay: f.barangay.trim() || null,
      altitude_masl: f.altitude_masl ? Number(f.altitude_masl) : null,
      harvest_date: f.harvest_date || null,
      processing_method: f.processing_method,
      weight_kg: f.weight_kg ? Number(f.weight_kg) : null,
      description: f.description.trim() || null,
    }
    const { data, error } = await supabase.from('coffee_lots').insert(row).select().single()
    if (error) {
      setBusy(false)
      return setError(
        error.message.includes('row-level security')
          ? 'Only verified farmers can register lots. Ask your cooperative admin to verify your account.'
          : error.message,
      )
    }
    // First trace event: harvest
    if (row.harvest_date) {
      await supabase.from('trace_events').insert({
        lot_id: data.id, stage: 'harvest', event_date: row.harvest_date,
        notes: `Harvested at ${[row.farm_name, row.barangay, row.municipality].filter(Boolean).join(', ')}`,
        created_by: user.id,
      })
    }
    navigate(`/lots/${data.id}`)
  }

  return (
    <form onSubmit={submit} noValidate className="card mx-auto max-w-2xl space-y-4">
      <h1 className="text-xl font-semibold tracking-tight">Register a coffee lot</h1>
      <Alert>{error}</Alert>
      <Field label="Lot name" error={errors.name}>
        <input className="input" value={f.name} onChange={set('name')} onBlur={touch('name')} placeholder="e.g. Bansalan Highland Natural" />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Variety">
          <select className="input" value={f.variety} onChange={set('variety')}>
            {VARIETIES.map((v) => <option key={v}>{v}</option>)}
          </select>
        </Field>
        <Field label="Processing method">
          <select className="input" value={f.processing_method} onChange={set('processing_method')}>
            {PROCESSES.map((v) => <option key={v}>{v}</option>)}
          </select>
        </Field>
        <Field label="Farm name">
          <input className="input" value={f.farm_name} onChange={set('farm_name')} />
        </Field>
        <Field label="Municipality">
          <select className="input" value={f.municipality} onChange={set('municipality')}>
            {MUNICIPALITIES.map((v) => <option key={v}>{v}</option>)}
          </select>
        </Field>
        <Field label="Barangay">
          <input className="input" value={f.barangay} onChange={set('barangay')} />
        </Field>
        <Field label="Altitude (masl, numbers only)" error={errors.altitude_masl}>
          <NumInput value={f.altitude_masl} onChange={setVal('altitude_masl')} maxLength={4}
            invalid={!!errors.altitude_masl} onBlur={touch('altitude_masl')} placeholder="e.g. 1200" />
        </Field>
        <Field label="Harvest date" error={errors.harvest_date}>
          <input className="input" type="date" max={new Date().toISOString().slice(0, 10)} value={f.harvest_date}
            onChange={set('harvest_date')} onBlur={touch('harvest_date')} />
        </Field>
        <Field label="Weight (kg, numbers only)" error={errors.weight_kg}>
          <NumInput decimal maxLength={9} value={f.weight_kg} onChange={setVal('weight_kg')}
            invalid={!!errors.weight_kg} onBlur={touch('weight_kg')} placeholder="e.g. 25.5" />
        </Field>
      </div>
      <Field label="Description / tasting notes">
        <textarea className="input" rows={3} value={f.description} onChange={set('description')} />
      </Field>
      <p className="text-xs text-muted">
        After saving, upload bean photos for AI grading. A cooperative admin must verify the lot before it can be auctioned.
      </p>
      <div className="flex gap-2">
        <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save lot'}</button>
        <button type="button" className="btn-ghost" onClick={() => navigate(-1)}>Cancel</button>
      </div>
    </form>
  )
}
