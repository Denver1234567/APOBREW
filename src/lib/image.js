const MAX_SIDE = 1920
const MAX_BYTES = 20 * 1024 * 1024

/** Throws a user-friendly Error if the file is not an acceptable photo. */
export function assertPhoto(file) {
  if (!file) throw new Error('No file selected.')
  if (!file.type.startsWith('image/')) throw new Error('That file is not an image. Choose a JPG or PNG photo.')
  if (file.size > MAX_BYTES) throw new Error('That photo is larger than 20 MB. Choose a smaller one.')
}

/**
 * Downscale big phone photos (max 1920 px on the long side) and re-encode as JPEG.
 * Keeps uploads small and fast on weak connections and under the AI service's size limit.
 */
export async function prepareImage(file) {
  assertPhoto(file)
  let bmp
  try {
    bmp = await createImageBitmap(file)
  } catch {
    throw new Error('Could not read that image file.')
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height))
  if (scale === 1 && file.type === 'image/jpeg' && file.size <= 2 * 1024 * 1024) {
    bmp.close?.()
    return file
  }
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * scale)
  c.height = Math.round(bmp.height * scale)
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close?.()
  const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.9))
  if (!blob) throw new Error('Could not process that image.')
  const base = (file.name || 'bean-photo').replace(/\.[^.]+$/, '')
  return new File([blob], `${base}.jpg`, { type: 'image/jpeg' })
}
