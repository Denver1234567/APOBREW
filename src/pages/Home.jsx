import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { supabase } from '../lib/supabase'
import { ROLE_LABEL } from '../lib/constants'
import { Alert } from '../components/ui'

const count = async (q) => {
  const { count: c } = await q
  return c ?? 0
}

export default function Home() {
  const { user, profile, isStaff } = useAuth()
  const [stats, setStats] = useState(null)

  useEffect(() => {
    if (!user || !profile) return
    ;(async () => {
      const s = {}
      s.openAuctions = await count(
        supabase.from('auctions').select('id', { count: 'exact', head: true }).eq('status', 'open'),
      )
      s.verifiedLots = await count(
        supabase.from('coffee_lots').select('id', { count: 'exact', head: true }).eq('status', 'verified'),
      )
      if (profile.role === 'farmer') {
        s.myLots = await count(
          supabase.from('coffee_lots').select('id', { count: 'exact', head: true }).eq('farmer_id', user.id),
        )
        s.mySold = await count(
          supabase
            .from('coffee_lots')
            .select('id', { count: 'exact', head: true })
            .eq('farmer_id', user.id)
            .not('sold_at', 'is', null),
        )
        s.myPending = await count(
          supabase
            .from('coffee_lots')
            .select('id', { count: 'exact', head: true })
            .eq('farmer_id', user.id)
            .eq('status', 'pending'),
        )
      }
      if (profile.role === 'buyer') {
        s.myBids = await count(
          supabase.from('bids').select('id', { count: 'exact', head: true }).eq('bidder_id', user.id),
        )
        s.myWon = await count(
          supabase.from('coffee_lots').select('id', { count: 'exact', head: true }).eq('sold_to', user.id),
        )
      }
      if (isStaff) {
        s.pendingLots = await count(
          supabase.from('coffee_lots').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        )
        s.pendingFarmers = await count(
          supabase
            .from('profiles')
            .select('id', { count: 'exact', head: true })
            .eq('role', 'farmer')
            .eq('verified', false),
        )
      }
      setStats(s)
    })()
  }, [user, profile, isStaff])

  if (!user) return <Landing />

  const tiles = [
    ['Verified lots', stats?.verifiedLots, '/lots'],
    ['Open auctions', stats?.openAuctions, '/auctions'],
    ...(profile?.role === 'farmer'
      ? [['My lots', stats?.myLots, '/my-lots'], ['Sold at auction', stats?.mySold, '/my-lots'], ['Awaiting verification', stats?.myPending, '/my-lots']]
      : []),
    ...(profile?.role === 'buyer' ? [['My bids placed', stats?.myBids, '/auctions'], ['Lots won', stats?.myWon, '/lots']] : []),
    ...(isStaff
      ? [['Lots to review', stats?.pendingLots, '/review'], ['Farmers to verify', stats?.pendingFarmers, '/review']]
      : []),
  ]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Welcome, {profile?.full_name || 'friend'}</h1>
        <p className="text-sm text-muted">Signed in as {ROLE_LABEL[profile?.role]}</p>
      </div>

      {profile?.role === 'farmer' && !profile.verified && (
        <Alert kind="info">
          Your farmer account is waiting for verification by your cooperative admin. You can register lots once you are verified.
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {tiles.map(([label, value, to]) => (
          <Link key={label} to={to} className="card hover:border-muted">
            <div className="text-3xl font-semibold tracking-tight">{value ?? '…'}</div>
            <div className="text-sm text-muted">{label}</div>
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {profile?.role === 'farmer' && profile.verified && (
          <Link to="/lots/new" className="btn-primary">+ Register a coffee lot</Link>
        )}
        <Link to="/auctions" className="btn-ghost">Browse auctions</Link>
        <Link to="/lots" className="btn-ghost">Browse coffee lots</Link>
      </div>
    </div>
  )
}

function Landing() {
  const features = [
    ['01', 'Traceability', 'Every lot carries a stage-by-stage record from harvest to sale, with a QR code buyers can scan to verify origin.'],
    ['02', 'Quality assessment', 'Upload a photo of the beans. The system estimates the defect percentage and assigns a Grade 1 to 4.'],
    ['03', 'Micro-lot auction', 'Verified, graded lots are listed for competitive bidding by registered buyers.'],
  ]
  const steps = [
    ['Register the lot', 'Farm, variety, process and harvest details.'],
    ['Grade the beans', 'Photo upload and AI defect analysis.'],
    ['Get verified', 'The cooperative reviews the record.'],
    ['Auction it', 'Buyers bid until the closing time.'],
  ]
  return (
    <div className="space-y-20">
      <section className="max-w-3xl pt-4 sm:pt-10">
        <p className="mb-4 text-sm font-medium text-accent">Davao del Sur specialty coffee</p>
        <h1 className="text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">
          Know where your coffee comes from, and what it is worth.
        </h1>
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">
          ApoBrew AI connects farmers and buyers through transparent origin records, image-based quality grading
          and a micro-lot auction.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link to="/register" className="btn-primary !px-5 !py-2.5">Create an account</Link>
          <Link to="/lots" className="btn-ghost !px-5 !py-2.5">Browse coffee lots</Link>
        </div>
      </section>

      <section className="grid gap-10 border-t border-line pt-10 md:grid-cols-3">
        {features.map(([n, t, d]) => (
          <div key={t}>
            <div className="text-sm font-medium text-muted">{n}</div>
            <h2 className="mt-2 text-lg font-semibold tracking-tight">{t}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">{d}</p>
          </div>
        ))}
      </section>

      <section>
        <h2 className="text-xl font-semibold tracking-tight">How it works</h2>
        <ol className="mt-6 grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
          {steps.map(([t, d], i) => (
            <li key={t} className="bg-surface p-5">
              <div className="text-xs font-medium text-muted">Step {i + 1}</div>
              <div className="mt-1 font-medium">{t}</div>
              <div className="mt-1 text-sm text-muted">{d}</div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}
