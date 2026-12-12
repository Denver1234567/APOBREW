import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { MUNICIPALITIES } from '../lib/constants'
import { Alert, Field, NumInput } from '../components/ui'
import { allClear, emailError, passwordError, phoneError, requiredError } from '../lib/validate'

export default function Auth({ mode }) {
  const isRegister = mode === 'register'
  const navigate = useNavigate()
  const [form, setForm] = useState({
    full_name: '', email: '', password: '', role: 'farmer', organization: '', phone: '', municipality: 'Santa Cruz',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [errors, setErrors] = useState({})
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const setVal = (k) => (v) => setForm((f) => ({ ...f, [k]: v }))

  function validate(f = form) {
    const errs = {
      email: emailError(f.email),
      password: isRegister ? passwordError(f.password) : requiredError(f.password, 'Password'),
    }
    if (isRegister) {
      errs.full_name = requiredError(f.full_name, 'Full name')
      errs.phone = phoneError(f.phone)
    }
    return errs
  }
  const touch = (k) => () => setErrors((e) => ({ ...e, [k]: validate()[k] }))

  async function submit(e) {
    e.preventDefault()
    setError('')
    setNotice('')
    const errs = validate()
    setErrors(errs)
    if (!allClear(errs)) return setError('Please fix the highlighted fields.')
    setBusy(true)
    try {
      if (isRegister) {
        const { data, error } = await supabase.auth.signUp({
          email: form.email.trim(),
          password: form.password,
          options: {
            data: {
              full_name: form.full_name.trim(),
              role: form.role,
              organization: form.organization.trim(),
              phone: form.phone.trim(),
              municipality: form.municipality,
            },
          },
        })
        if (error) throw error
        if (data.session) navigate('/')
        else setNotice('Account created. Check your email to confirm your address, then sign in.')
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: form.email.trim(),
          password: form.password,
        })
        if (error) throw error
        navigate('/')
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-md">
      <form onSubmit={submit} noValidate className="card space-y-4">
        <h1 className="text-xl font-semibold tracking-tight">{isRegister ? 'Create your account' : 'Sign in'}</h1>
        <Alert>{error}</Alert>
        <Alert kind="ok">{notice}</Alert>

        {isRegister && (
          <>
            <Field label="I am a">
              <select className="input" value={form.role} onChange={set('role')}>
                <option value="farmer">Farmer (register and sell lots)</option>
                <option value="buyer">Buyer (bid on lots)</option>
              </select>
            </Field>
            <Field label="Full name" error={errors.full_name}>
              <input className="input" value={form.full_name} onChange={set('full_name')} onBlur={touch('full_name')} />
            </Field>
            <Field label={form.role === 'farmer' ? 'Association / cooperative' : 'Company / organization'}>
              <input className="input" value={form.organization} onChange={set('organization')} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Municipality">
                <select className="input" value={form.municipality} onChange={set('municipality')}>
                  {MUNICIPALITIES.map((m) => <option key={m}>{m}</option>)}
                </select>
              </Field>
              <Field label="Phone (numbers only)" error={errors.phone}>
                <NumInput value={form.phone} onChange={setVal('phone')} maxLength={13} invalid={!!errors.phone}
                  onBlur={touch('phone')} placeholder="09123456789" />
              </Field>
            </div>
          </>
        )}

        <Field label="Email" error={errors.email}>
          <input className={`input ${errors.email ? '!border-bad-fg' : ''}`} type="email" value={form.email}
            onChange={set('email')} onBlur={touch('email')} autoComplete="email" placeholder="name@example.com" />
        </Field>
        <Field label="Password" hint={isRegister ? 'At least 8 characters.' : undefined} error={errors.password}>
          <input
            className={`input ${errors.password ? '!border-bad-fg' : ''}`}
            type="password"
            value={form.password}
            onChange={set('password')}
            onBlur={touch('password')}
            autoComplete={isRegister ? 'new-password' : 'current-password'}
          />
        </Field>

        <button className="btn-primary w-full" disabled={busy}>
          {busy ? 'Please wait…' : isRegister ? 'Create account' : 'Sign in'}
        </button>
        <p className="text-center text-sm text-muted">
          {isRegister ? (
            <>Already registered? <Link to="/login" className="font-medium underline">Sign in</Link></>
          ) : (
            <>New here? <Link to="/register" className="font-medium underline">Create an account</Link></>
          )}
        </p>
      </form>
    </div>
  )
}
