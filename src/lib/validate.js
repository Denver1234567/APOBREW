// Shared input validation. Each validator returns an error string, or '' when the value is fine.

// something@domain.tld : exactly one @, no spaces, a dot in the domain
const EMAIL_RE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/

export const isEmail = (v) => EMAIL_RE.test(String(v).trim())

export function emailError(v) {
  const s = String(v).trim()
  if (!s) return 'Email is required.'
  if (!s.includes('@')) return 'Email must contain an @ symbol.'
  if (!isEmail(s)) return 'Enter a valid email like name@example.com.'
  return ''
}

export function phoneError(v, { required = false } = {}) {
  const s = String(v)
  if (!s) return required ? 'Phone number is required.' : ''
  if (!/^\d+$/.test(s)) return 'Phone number can only contain digits.'
  if (s.length < 10 || s.length > 13) return 'Phone number must be 10 to 13 digits.'
  return ''
}

export function passwordError(v) {
  if (!v) return 'Password is required.'
  if (v.length < 8) return 'Password must be at least 8 characters.'
  return ''
}

export function requiredError(v, label) {
  return String(v).trim() ? '' : `${label} is required.`
}

/** Positive number (decimal allowed). Pass { min, max, integer } to tighten. */
export function numberError(v, label, { min = 0, max = Infinity, integer = false, required = true, positive = false } = {}) {
  const s = String(v).trim()
  if (!s) return required ? `${label} is required.` : ''
  if (!/^\d+(\.\d+)?$/.test(s)) return `${label} must be a number.`
  const n = Number(s)
  if (integer && !Number.isInteger(n)) return `${label} must be a whole number.`
  if (positive && n <= 0) return `${label} must be greater than 0.`
  if (n < min) return `${label} must be at least ${min}.`
  if (n > max) return `${label} must be at most ${max}.`
  return ''
}

export function dateNotFutureError(v, label) {
  if (!v) return ''
  if (v > new Date().toISOString().slice(0, 10)) return `${label} cannot be in the future.`
  return ''
}

export function futureDateTimeError(v, label) {
  if (!v) return `${label} is required.`
  if (new Date(v).getTime() <= Date.now()) return `${label} must be in the future.`
  return ''
}

/** True when every value in an errors object is empty. */
export const allClear = (errs) => Object.values(errs).every((e) => !e)
