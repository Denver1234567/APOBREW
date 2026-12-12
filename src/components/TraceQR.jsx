import { useRef, useState } from 'react'
import { QRCodeCanvas } from 'qrcode.react'

/** Public address the QR points to. Set VITE_PUBLIC_URL to the deployed site (e.g. https://apobrew.vercel.app). */
export function publicBase() {
  const configured = (import.meta.env.VITE_PUBLIC_URL || '').trim().replace(/\/+$/, '')
  return configured || window.location.origin
}

const isLocal = (url) => /^https?:\/\/(localhost|127\.|192\.168\.|10\.|\[::1\])/i.test(url)

/**
 * QR code for a lot's public traceability page, with copy-link, open, download (PNG) and print actions.
 */
export default function TraceQR({ lot }) {
  const canvasWrap = useRef(null)
  const [note, setNote] = useState('')
  const url = `${publicBase()}/trace/${lot.id}`
  const local = isLocal(url)

  const flash = (m) => {
    setNote(m)
    setTimeout(() => setNote(''), 2500)
  }

  const dataUrl = () => canvasWrap.current?.querySelector('canvas')?.toDataURL('image/png')

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      flash('Link copied')
    } catch {
      flash('Could not copy. Select the link and copy it.')
    }
  }

  function download() {
    const href = dataUrl()
    if (!href) return flash('QR is not ready yet')
    const a = document.createElement('a')
    a.href = href
    a.download = `apobrew-${lot.lot_code}.png`
    a.click()
  }

  function print() {
    const href = dataUrl()
    if (!href) return flash('QR is not ready yet')
    const w = window.open('', '_blank', 'width=420,height=560')
    if (!w) return flash('Allow pop-ups to print the label')
    const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
    w.document.write(`<!doctype html><title>${esc(lot.lot_code)}</title>
      <body style="font-family:system-ui,sans-serif;text-align:center;margin:32px">
        <h2 style="margin:0 0 4px">${esc(lot.name)}</h2>
        <div style="color:#555;margin-bottom:16px">${esc(lot.variety)} &middot; ${esc(lot.municipality)}</div>
        <img src="${href}" width="280" height="280" alt="QR code"/>
        <div style="font-weight:600;margin-top:12px;letter-spacing:.5px">${esc(lot.lot_code)}</div>
        <div style="color:#555;font-size:12px;margin-top:4px">Scan to see this lot's origin and quality record</div>
        <script>window.onload=function(){setTimeout(function(){window.print()},200)}<\/script>
      </body>`)
    w.document.close()
  }

  return (
    <div>
      <div ref={canvasWrap} className="inline-block rounded-lg border border-line bg-[#ffffff] p-3">
        <QRCodeCanvas value={url} size={192} level="M" bgColor="#ffffff" fgColor="#111111" marginSize={0} />
      </div>
      <p className="mt-2 break-all text-xs text-muted">{url}</p>

      {local && (
        <p className="mt-2 rounded-lg border border-warn-fg/30 bg-warn-bg px-2 py-1.5 text-left text-xs text-warn-fg">
          This QR points to your own computer, so a phone cannot open it. Open the lot on the deployed site, or set
          <code> VITE_PUBLIC_URL</code> to your site address.
        </p>
      )}

      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-ghost !py-1" onClick={copy}>Copy link</button>
        <a href={url} target="_blank" rel="noreferrer" className="btn-ghost !py-1">Open</a>
        <button type="button" className="btn-ghost !py-1" onClick={download}>Download PNG</button>
        <button type="button" className="btn-ghost !py-1" onClick={print}>Print label</button>
      </div>
      <p className="mt-2 h-4 text-xs text-ok-fg" aria-live="polite">{note}</p>
    </div>
  )
}
