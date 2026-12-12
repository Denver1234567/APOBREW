import { useCallback, useEffect, useRef, useState } from 'react'
import { prepareImage } from '../lib/image'
import { Alert } from './ui'

function cameraErrorMessage(err) {
  if (!window.isSecureContext) return 'The live camera needs a secure page (HTTPS or localhost). Use "Open phone camera" below, or upload a photo.'
  switch (err?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Camera permission was blocked. Allow camera access in your browser settings, or upload a photo instead.'
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No camera was found on this device. Upload a photo instead.'
    case 'NotReadableError':
      return 'The camera is being used by another app. Close it and try again.'
    default:
      return 'Could not start the camera. Upload a photo instead.'
  }
}

/**
 * Two ways to provide a bean photo: upload a file (click or drag & drop) or scan with the camera.
 * Calls onFile(File | null). The chosen photo is shown as a preview with a "Choose another" button.
 */
export default function BeanScanner({ file, onFile, disabled }) {
  const [mode, setMode] = useState('upload')
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState('')
  const [live, setLive] = useState(false)
  const [starting, setStarting] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [processing, setProcessing] = useState(false)
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const phoneCamRef = useRef(null)

  // preview URL follows the selected file, and is released afterwards
  useEffect(() => {
    if (!file) return setPreview(null)
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setLive(false)
  }, [])

  // always release the camera when leaving the tab or the page
  useEffect(() => stopCamera, [stopCamera])
  useEffect(() => { if (mode !== 'camera') stopCamera() }, [mode, stopCamera])

  async function startCamera() {
    setError('')
    setStarting(true)
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('unsupported'), { name: 'NotFoundError' })
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      })
      streamRef.current = stream
      const v = videoRef.current
      v.srcObject = stream
      await v.play()
      setLive(true)
    } catch (err) {
      stopCamera()
      setError(cameraErrorMessage(err))
    } finally {
      setStarting(false)
    }
  }

  async function accept(f) {
    setError('')
    setProcessing(true)
    try {
      onFile(await prepareImage(f))
    } catch (err) {
      onFile(null)
      setError(err.message)
    } finally {
      setProcessing(false)
    }
  }

  function snap() {
    const v = videoRef.current
    if (!v?.videoWidth) return setError('The camera is not ready yet. Wait a moment and try again.')
    const c = document.createElement('canvas')
    c.width = v.videoWidth
    c.height = v.videoHeight
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height)
    c.toBlob((blob) => {
      if (!blob) return setError('Could not capture the photo. Try again.')
      stopCamera()
      accept(new File([blob], `bean-scan-${Date.now()}.jpg`, { type: 'image/jpeg' }))
    }, 'image/jpeg', 0.92)
  }

  function onPick(e) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (f) accept(f)
  }

  function onDrop(e) {
    e.preventDefault()
    setDragging(false)
    if (disabled) return
    const f = e.dataTransfer.files?.[0]
    if (f) accept(f)
  }

  const tab = (id, label) => (
    <button
      type="button"
      role="tab"
      aria-selected={mode === id}
      onClick={() => { setError(''); setMode(id) }}
      disabled={disabled}
      className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
        mode === id ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'
      }`}
    >
      {label}
    </button>
  )

  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Photo source" className="flex gap-1 rounded-lg bg-line/60 p-1">
        {tab('upload', 'Upload photo')}
        {tab('camera', 'Scan with camera')}
      </div>

      <Alert>{error}</Alert>

      {file && preview ? (
        <div>
          <img src={preview} alt="Selected beans" className="max-h-72 w-full rounded-lg border border-line object-contain" />
          <div className="mt-2 flex items-center justify-between text-xs text-muted">
            <span>{file.name} · {(file.size / 1024).toFixed(0)} KB</span>
            <button type="button" className="btn-ghost !py-1" disabled={disabled} onClick={() => onFile(null)}>
              Choose another
            </button>
          </div>
        </div>
      ) : mode === 'upload' ? (
        <label
          onDragOver={(e) => { e.preventDefault(); if (!disabled) setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed px-4 py-10 text-center transition-colors ${
            dragging ? 'border-accent bg-accent/10' : 'border-line hover:border-muted'
          } ${disabled ? 'pointer-events-none opacity-50' : ''}`}
        >
          <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="text-muted" aria-hidden>
            <path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
          </svg>
          <span className="text-sm font-medium">{processing ? 'Preparing photo…' : 'Click to choose a photo, or drag it here'}</span>
          <span className="text-xs text-muted">JPG or PNG, up to 20 MB</span>
          <input type="file" accept="image/*" className="sr-only" onChange={onPick} disabled={disabled} />
        </label>
      ) : (
        <div>
          <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-line bg-black">
            <video ref={videoRef} playsInline muted className={`h-full w-full object-cover ${live ? '' : 'hidden'}`} />
            {live && (
              <div className="pointer-events-none absolute inset-0" aria-hidden>
                <div className="absolute inset-[10%] rounded-md border-2 border-white/70" />
                <div className="absolute left-1/3 top-0 h-full w-px bg-white/25" />
                <div className="absolute left-2/3 top-0 h-full w-px bg-white/25" />
                <div className="absolute left-0 top-1/3 h-px w-full bg-white/25" />
                <div className="absolute left-0 top-2/3 h-px w-full bg-white/25" />
              </div>
            )}
            {!live && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center text-white/80">
                <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13" r="3.5" />
                </svg>
                <span className="text-sm">{starting ? 'Starting camera…' : 'Point the camera at the beans'}</span>
              </div>
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {live ? (
              <>
                <button type="button" className="btn-primary" onClick={snap} disabled={disabled}>Capture photo</button>
                <button type="button" className="btn-ghost" onClick={stopCamera}>Stop camera</button>
              </>
            ) : (
              <>
                <button type="button" className="btn-primary" onClick={startCamera} disabled={disabled || starting}>
                  {starting ? 'Starting…' : 'Start camera'}
                </button>
                <button type="button" className="btn-ghost" onClick={() => phoneCamRef.current?.click()} disabled={disabled}>
                  Open phone camera
                </button>
                <input ref={phoneCamRef} type="file" accept="image/*" capture="environment" className="sr-only" onChange={onPick} />
              </>
            )}
          </div>
          <p className="mt-2 text-xs text-muted">
            Fill the frame with beans in a single layer. The "phone camera" button uses your phone's own camera app.
          </p>
        </div>
      )}
    </div>
  )
}
