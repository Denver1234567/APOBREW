import { gradeFromDefects } from './constants'
import { gradioPredict } from './gradio'

const DEFECT_TYPES = ['black', 'sour', 'broken', 'insect_damaged', 'fungus_damaged', 'immature']

/**
 * Grade a bean photo.
 *
 * If VITE_AI_URL is set, the image is POSTed to the trained model service (FastAPI /predict), which must return:
 *   { total_beans, defect_beans, defect_percentage, breakdown, confidence, model_version }
 *
 * Otherwise a clearly-labelled MOCK result is produced so the rest of the system can be built and demoed
 * before the CNN is trained. Mock output is NOT a real assessment (model_version = 'mock-v0').
 */
export async function assessImage(file) {
  const gradioUrl = import.meta.env.VITE_GRADIO_URL   // e.g. https://your-name-apobrew-ai.hf.space
  const aiUrl = import.meta.env.VITE_AI_URL           // optional local FastAPI service
  const quality = await checkImageQuality(file)

  let r
  if (gradioUrl) {
    r = await gradioPredict(gradioUrl, file)
  } else if (aiUrl) {
    const fd = new FormData()
    fd.append('file', file)
    let res
    try {
      res = await fetch(aiUrl, { method: 'POST', body: fd })
    } catch {
      throw new Error('Cannot reach the AI grading service. Start it (see apobrewai_train/README.md) and try again.')
    }
    if (!res.ok) {
      const detail = await res.json().catch(() => ({}))
      throw new Error(detail.detail || `AI service error (${res.status})`)
    }
    r = await res.json()
  } else {
    r = mockPredict()
  }
  const defect_percentage = Number(Number(r.defect_percentage).toFixed(2))
  return {
    total_beans: r.total_beans,
    defect_beans: r.defect_beans,
    defect_percentage,
    grade: gradeFromDefects(defect_percentage),
    breakdown: r.breakdown ?? {},
    confidence: r.confidence ?? null,
    model_version: r.model_version ?? (aiUrl ? 'unknown' : 'mock-v0'),
    quality,
  }
}

function mockPredict() {
  const total = 80 + Math.floor(Math.random() * 60)
  const pct = 4 + Math.random() * 34
  const defects = Math.round((pct / 100) * total)
  const breakdown = {}
  let left = defects
  DEFECT_TYPES.forEach((t, i) => {
    const n = i === DEFECT_TYPES.length - 1 ? left : Math.floor(Math.random() * (left + 1) * 0.5)
    breakdown[t] = n
    left -= n
  })
  return {
    total_beans: total,
    defect_beans: defects,
    defect_percentage: (defects / total) * 100,
    breakdown,
    confidence: Number((0.6 + Math.random() * 0.3).toFixed(3)),
    model_version: 'mock-v0',
  }
}

/** Cheap client-side check: rejects images that are too dark, too bright or too small. */
export function checkImageQuality(file) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      URL.revokeObjectURL(url)
      const w = 128
      const h = Math.max(1, Math.round((128 * img.height) / img.width))
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      const ctx = c.getContext('2d')
      ctx.drawImage(img, 0, 0, w, h)
      const d = ctx.getImageData(0, 0, w, h).data
      let sum = 0
      for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
      const brightness = sum / (d.length / 4)
      if (img.width < 400 || img.height < 400) return reject(new Error('Image is too small. Use at least 400x400 px.'))
      if (brightness < 40) return reject(new Error('Image is too dark. Retake it in better light.'))
      if (brightness > 225) return reject(new Error('Image is overexposed. Avoid direct glare.'))
      resolve({ brightness: Math.round(brightness), width: img.width, height: img.height })
    }
    img.onerror = () => reject(new Error('Could not read that image file.'))
    img.src = url
  })
}
