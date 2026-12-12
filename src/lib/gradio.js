/**
 * Minimal Gradio client (no dependency): upload the file, start the `predict` call, read the result stream.
 * Works with Gradio 5/6 servers, including Hugging Face Spaces (https://<user>-<space>.hf.space).
 */
export async function gradioPredict(baseUrl, file, apiName = 'predict') {
  const base = baseUrl.replace(/\/+$/, '')
  const net = (e) => new Error(`Cannot reach the AI grading service. ${e?.message ?? ''}`.trim())

  // 1) upload the image
  const fd = new FormData()
  fd.append('files', file, file.name || 'bean.jpg')
  let up
  try {
    up = await fetch(`${base}/gradio_api/upload`, { method: 'POST', body: fd })
  } catch (e) {
    throw net(e)
  }
  if (!up.ok) throw new Error(`AI service upload failed (${up.status}). The Space may still be starting; try again in a minute.`)
  const [path] = await up.json()

  // 2) start the prediction
  let call
  try {
    call = await fetch(`${base}/gradio_api/call/${apiName}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: [{ path, meta: { _type: 'gradio.FileData' } }] }),
    })
  } catch (e) {
    throw net(e)
  }
  if (!call.ok) throw new Error(`AI service error (${call.status}).`)
  const { event_id } = await call.json()

  // 3) read the server-sent-events stream until it completes
  const res = await fetch(`${base}/gradio_api/call/${apiName}/${event_id}`)
  if (!res.ok) throw new Error(`AI service error (${res.status}).`)
  const text = await res.text()
  const blocks = text.split(/\r?\n\r?\n/)
  for (const b of blocks) {
    const ev = /^event:\s*(.+)$/m.exec(b)?.[1]?.trim()
    const dataLine = /^data:\s*(.*)$/m.exec(b)?.[1]
    if (ev === 'complete' && dataLine) {
      const out = JSON.parse(dataLine)
      return Array.isArray(out) ? out[0] : out
    }
    if (ev === 'error') {
      let msg = 'The AI service could not grade that photo.'
      try { msg = JSON.parse(dataLine ?? 'null') || msg } catch { /* keep default */ }
      throw new Error(typeof msg === 'string' ? msg : 'The AI service could not grade that photo.')
    }
  }
  throw new Error('The AI service returned no result. Try again.')
}
