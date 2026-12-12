import { useCallback, useEffect, useState } from 'react'

const KEY = 'apobrew-theme'

function stored() {
  try {
    const s = localStorage.getItem(KEY)
    return s === 'light' || s === 'dark' ? s : null
  } catch {
    return null
  }
}

export function systemTheme() {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function applyTheme(t) {
  document.documentElement.classList.toggle('dark', t === 'dark')
  document.documentElement.style.colorScheme = t
}

/** Light/dark theme. Defaults to the OS setting until the user picks one; the choice is remembered. */
export function useTheme() {
  const [theme, setTheme] = useState(() => stored() ?? systemTheme())

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  // follow OS changes only while the user has not chosen explicitly
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!mq) return
    const on = () => { if (!stored()) setTheme(mq.matches ? 'dark' : 'light') }
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  const toggle = useCallback(() => {
    setTheme((t) => {
      const next = t === 'dark' ? 'light' : 'dark'
      try { localStorage.setItem(KEY, next) } catch { /* private mode: fine */ }
      return next
    })
  }, [])

  return { theme, toggle }
}
