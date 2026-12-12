import { Routes, Route, Navigate } from 'react-router-dom'
import Layout, { RequireAuth } from './components/Layout'
import Home from './pages/Home'
import Auth from './pages/Auth'
import Lots from './pages/Lots'
import LotForm from './pages/LotForm'
import LotDetail from './pages/LotDetail'
import Auctions from './pages/Auctions'
import AuctionDetail from './pages/AuctionDetail'
import Review from './pages/Review'
import Evaluation from './pages/Evaluation'

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="login" element={<Auth mode="login" />} />
        <Route path="register" element={<Auth mode="register" />} />
        <Route path="lots" element={<Lots scope="directory" />} />
        <Route
          path="my-lots"
          element={<RequireAuth roles={['farmer']}><Lots scope="mine" /></RequireAuth>}
        />
        <Route
          path="lots/new"
          element={<RequireAuth roles={['farmer']}><LotForm /></RequireAuth>}
        />
        {/* /lots/:id and /trace/:id are the same page; the trace link is public for verified lots */}
        <Route path="lots/:id" element={<LotDetail />} />
        <Route path="trace/:id" element={<LotDetail />} />
        <Route path="auctions" element={<Auctions />} />
        <Route path="auctions/:id" element={<AuctionDetail />} />
        <Route
          path="review"
          element={<RequireAuth roles={['coop_admin', 'admin']}><Review /></RequireAuth>}
        />
        <Route path="evaluation" element={<RequireAuth><Evaluation /></RequireAuth>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
