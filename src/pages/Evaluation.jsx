import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'
import { ISO_25010, LIKERT } from '../lib/constants'
import { Alert, Spinner } from '../components/ui'

export default function Evaluation() {
  const { user, isStaff } = useAuth()
  const [answers, setAnswers] = useState({})
  const [comments, setComments] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [all, setAll] = useState(null)

  useEffect(() => {
    if (!isStaff) return
    supabase.from('evaluation_responses').select('*').then(({ data }) => setAll(data ?? []))
  }, [isStaff, done])

  const total = ISO_25010.reduce((n, c) => n + c.items.length, 0)
  const answered = Object.keys(answers).length

  async function submit(e) {
    e.preventDefault()
    if (answered < total) return setError('Please answer every statement.')
    setError('')
    setBusy(true)
    const payload = {}
    ISO_25010.forEach((c) => { payload[c.key] = c.items.map((_, i) => answers[`${c.key}.${i}`]) })
    const { error } = await supabase
      .from('evaluation_responses')
      .insert({ user_id: user.id, answers: payload, comments: comments.trim() || null })
    setBusy(false)
    if (error) return setError(error.message)
    setDone(true)
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">System evaluation</h1>
        <p className="text-sm text-muted">
          Based on ISO/IEC 25010. Rate each statement: 5 = Strongly Agree … 1 = Strongly Disagree. Responses are anonymous in the summary.
        </p>
      </div>

      {done ? (
        <Alert kind="ok">Thank you! Your evaluation was submitted.</Alert>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {ISO_25010.map((c) => (
            <section key={c.key} className="card">
              <h2 className="mb-2 font-semibold">{c.title}</h2>
              <div className="space-y-4">
                {c.items.map((text, i) => {
                  const k = `${c.key}.${i}`
                  return (
                    <div key={k}>
                      <p className="mb-1 text-sm">{text}</p>
                      <div className="flex flex-wrap gap-2">
                        {LIKERT.map(([v, lbl]) => (
                          <label
                            key={v}
                            className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs ${
                              answers[k] === v ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-surface'
                            }`}
                          >
                            <input
                              type="radio" className="sr-only" name={k} value={v}
                              checked={answers[k] === v}
                              onChange={() => setAnswers((a) => ({ ...a, [k]: v }))}
                            />
                            {v} · {lbl}
                          </label>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          ))}
          <textarea className="input" rows={3} placeholder="Comments or suggestions (optional)" value={comments} onChange={(e) => setComments(e.target.value)} />
          <Alert>{error}</Alert>
          <button className="btn-primary" disabled={busy}>{busy ? 'Submitting…' : `Submit (${answered}/${total} answered)`}</button>
        </form>
      )}

      {isStaff && <Summary all={all} />}
    </div>
  )
}

function Summary({ all }) {
  if (!all) return <Spinner />
  const mean = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null)
  const rows = ISO_25010.map((c) => {
    const vals = all.flatMap((r) => r.answers?.[c.key] ?? [])
    return { title: c.title, mean: mean(vals) }
  })
  const interpret = (m) =>
    m == null ? '—' : m >= 4.5 ? 'Strongly Agree' : m >= 3.5 ? 'Agree' : m >= 2.5 ? 'Neutral' : m >= 1.5 ? 'Disagree' : 'Strongly Disagree'
  const overall = mean(rows.map((r) => r.mean).filter((m) => m != null))

  return (
    <section className="card">
      <h2 className="mb-1 font-semibold">Results summary ({all.length} respondents)</h2>
      <p className="mb-3 text-xs text-muted">Visible to cooperative admins only. Mean per ISO/IEC 25010 characteristic.</p>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs uppercase text-muted">
            <th className="py-1">Characteristic</th><th>Mean</th><th>Interpretation</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.title} className="border-b border-line">
              <td className="py-1.5">{r.title}</td>
              <td>{r.mean?.toFixed(2) ?? '—'}</td>
              <td>{interpret(r.mean)}</td>
            </tr>
          ))}
          <tr className="font-semibold">
            <td className="py-1.5">Overall</td><td>{overall?.toFixed(2) ?? '—'}</td><td>{interpret(overall)}</td>
          </tr>
        </tbody>
      </table>
    </section>
  )
}
