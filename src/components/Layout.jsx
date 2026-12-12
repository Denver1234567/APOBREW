import { Link, NavLink, Navigate, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { isConfigured } from '../lib/supabase'
import { ROLE_LABEL } from '../lib/constants'
import { Alert, Spinner } from './ui'
import ThemeToggle from './ThemeToggle'

const linkCls = ({ isActive }) =>
  `whitespace-nowrap border-b-2 px-1 py-2 text-sm font-medium transition-colors ${
    isActive ? 'border-accent text-ink' : 'border-transparent text-muted hover:text-ink'
  }`

function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2 text-[17px] font-semibold tracking-tight text-ink">
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
        <ellipse cx="12" cy="12" rx="6.5" ry="9.5" transform="rotate(35 12 12)" fill="var(--accent)" />
        <path d="M8.2 6.5c3.5 2.2 4.8 6.2 7.6 11" stroke="var(--surface)" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      </svg>
      ApoBrew<span className="text-muted font-normal">&nbsp;AI</span>
    </Link>
  )
}

export default function Layout() {
  const { user, profile, isStaff, signOut } = useAuth()
  const navigate = useNavigate()

  const nav = (
    <>
      <NavLink to="/lots" className={linkCls}>Coffee lots</NavLink>
      <NavLink to="/auctions" className={linkCls}>Auctions</NavLink>
      {user && profile?.role === 'farmer' && <NavLink to="/my-lots" className={linkCls}>My lots</NavLink>}
      {isStaff && <NavLink to="/review" className={linkCls}>Review</NavLink>}
      {user && <NavLink to="/evaluation" className={linkCls}>Evaluation</NavLink>}
    </>
  )

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 border-b border-line bg-surface/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4">
          <Logo />
          <nav className="hidden items-center gap-5 md:flex">{nav}</nav>
          <div className="ml-auto flex items-center gap-2">
            {user ? (
              <>
                <div className="hidden text-right leading-tight sm:block">
                  <div className="text-sm font-medium">{profile?.full_name || user.email}</div>
                  <div className="text-xs text-muted">{ROLE_LABEL[profile?.role] ?? ''}</div>
                </div>
                <button
                  className="btn-ghost"
                  onClick={async () => {
                    await signOut()
                    navigate('/')
                  }}
                >
                  Sign out
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="btn-ghost">Sign in</Link>
                <Link to="/register" className="btn-primary">Register</Link>
              </>
            )}
            <ThemeToggle />
          </div>
        </div>
        <nav className="mx-auto flex max-w-6xl items-center gap-5 overflow-x-auto px-4 md:hidden">{nav}</nav>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        {!isConfigured && (
          <div className="mb-4">
            <Alert kind="info">
              Supabase is not configured yet. Copy <code>.env.example</code> to <code>.env</code> and fill in
              <code> VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>, then restart the dev server.
            </Alert>
          </div>
        )}
        <Outlet />
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto max-w-6xl px-4 py-5 text-xs text-muted">
          ApoBrew AI · Traceability, quality assessment and micro-lot auction for Davao specialty coffee
        </div>
      </footer>
    </div>
  )
}

export function RequireAuth({ roles, children }) {
  const { user, profile, loading } = useAuth()
  if (loading) return <Spinner />
  if (!user) return <Navigate to="/login" replace />
  if (roles && profile && !roles.includes(profile.role)) {
    return <Alert>You do not have access to this page.</Alert>
  }
  return children
}
