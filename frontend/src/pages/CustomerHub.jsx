import { useCallback, useEffect, useState } from 'react'
import { CalendarClock, CarFront, Check, Clock3, LayoutDashboard, LogOut, Bell, ArrowLeft } from 'lucide-react'
import NotificationBell from '../components/NotificationBell.jsx'
import './CustomerHub.css'

const money = (value) => `NPR ${new Intl.NumberFormat('en-NP', { maximumFractionDigits: 2 }).format(Number(value || 0))}`
const date = (value) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
const countdown = (value) => {
  const hours = Math.max(0, Math.floor((new Date(value).getTime() - Date.now()) / 3600000))
  const days = Math.floor(hours / 24)
  return days ? `${days} day${days === 1 ? '' : 's'} until pickup` : `${hours} hour${hours === 1 ? '' : 's'} until pickup`
}
const message = (data) => data.detail || Object.values(data).flat().find((value) => typeof value === 'string') || 'Could not load your account activity.'

export default function CustomerHub({ user, accessToken, path, navigate, onLogout }) {
  const [bookings, setBookings] = useState([])
  const [summary, setSummary] = useState(null)
  const [notifications, setNotifications] = useState([])
  const [unread, setUnread] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(null)
  const load = useCallback(async () => {
    try {
      const headers = { Authorization: `Bearer ${accessToken}` }
      const [bookingResponse, summaryResponse, notificationResponse] = await Promise.all([
        fetch('/api/bookings/mine/', { headers }), fetch('/api/bookings/dashboard/', { headers }), fetch('/api/bookings/notifications/', { headers }),
      ])
      const [bookingData, summaryData, notificationData] = await Promise.all([bookingResponse.json(), summaryResponse.json(), notificationResponse.json()])
      if (!bookingResponse.ok) throw new Error(message(bookingData))
      if (!summaryResponse.ok) throw new Error(message(summaryData))
      if (!notificationResponse.ok) throw new Error(message(notificationData))
      setBookings(bookingData); setSummary(summaryData); setNotifications(notificationData.results); setUnread(notificationData.unread_count); setError('')
    } catch (requestError) { setError(requestError.message) } finally { setLoading(false) }
  }, [accessToken])
  useEffect(() => {
    const timer = window.setTimeout(() => { void load() }, 0)
    return () => window.clearTimeout(timer)
  }, [load])

  const bookingMatch = path.match(/^\/bookings\/(\d+)$/)
  const detail = bookingMatch && bookings.find((booking) => String(booking.id) === bookingMatch[1])
  let list = bookings
  if (path === '/bookings/upcoming') list = bookings.filter((booking) => booking.status === 'confirmed' && new Date(booking.starts_at) > new Date())
  if (path === '/bookings/history') list = bookings.filter((booking) => ['completed', 'cancelled', 'rejected', 'expired'].includes(booking.status))
  if (path === '/bookings') list = bookings

  async function cancel(booking) {
    setBusy(booking.id); setNotice(''); setError('')
    try {
      const response = await fetch(`/api/bookings/${booking.id}/cancel/`, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }, body: '{}' })
      const data = await response.json(); if (!response.ok) throw new Error(message(data))
      setNotice('Your booking was cancelled.'); await load()
    } catch (requestError) { setError(requestError.message) } finally { setBusy(null) }
  }
  async function markRead(item) {
    if (item.is_read) return
    const response = await fetch(`/api/bookings/notifications/${item.id}/read/`, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` } })
    if (response.ok) { setNotifications((all) => all.map((n) => n.id === item.id ? { ...n, is_read: true } : n)); setUnread((n) => Math.max(0, n - 1)) }
  }

  const title = path === '/dashboard' ? 'Your dashboard' : path === '/bookings/upcoming' ? 'Upcoming rentals' : path === '/bookings/history' ? 'Booking history' : path === '/notifications' ? 'Notifications' : detail ? `Booking #${detail.id}` : 'My bookings'
  return <main className="customer-hub">
    <header className="customer-hub-header"><a href="/" onClick={(e) => navigate(e, '/')} className="customer-hub-brand">RideShare<span>X</span></a><div className="customer-hub-account-actions"><span>{user.name || user.email}</span><button onClick={onLogout}><LogOut size={16} /> Sign out</button><NotificationBell accessToken={accessToken} role={user.role} navigate={navigate} /></div></header>
    <div className="customer-hub-layout"><nav className="customer-hub-nav" aria-label="Customer navigation"><p>YOUR ACCOUNT</p>{[['/dashboard', 'Dashboard', LayoutDashboard], ['/bookings', 'My bookings', CalendarClock], ['/bookings/upcoming', 'Upcoming rentals', Clock3], ['/bookings/history', 'Booking history', Check], ['/notifications', `Notifications${unread ? ` (${unread})` : ''}`, Bell]].map(([href, label, Icon]) => <a key={href} className={path === href ? 'active' : ''} href={href} onClick={(e) => navigate(e, href)}><Icon size={17} />{label}</a>)}</nav>
      <section className="customer-hub-main"><p className="customer-hub-eyebrow">RIDESHAREX · CUSTOMER</p><h1>{title}</h1>{error && <p className="hub-error" role="alert">{error}</p>}{notice && <p className="hub-notice" role="status">{notice}</p>}
        {loading ? <p role="status">Loading your activity…</p> : path === '/dashboard' ? <>
          <div className="hub-stats">{[['Total bookings', summary?.total], ['Upcoming rentals', summary?.upcoming], ['Active rentals', summary?.active], ['Completed', summary?.completed], ['Pending requests', summary?.pending]].map(([label, value]) => <article key={label}><span>{label}</span><strong>{value ?? 0}</strong></article>)}</div>
          <h2>Upcoming confirmed rentals</h2>{renderBookings(bookings.filter((b) => b.status === 'confirmed' && new Date(b.starts_at) > new Date()).slice(0, 3), navigate, cancel, busy)}
          <a className="hub-more" href="/bookings" onClick={(e) => navigate(e, '/bookings')}>View all bookings →</a>
        </> : path === '/notifications' ? <div className="hub-notifications">{notifications.length ? notifications.map((item) => <button key={item.id} className={item.is_read ? '' : 'unread'} onClick={() => { void markRead(item); navigate(null, `/bookings/${item.booking_id}`) }}><span><strong>{item.title}</strong><small>{item.message}</small><time>{date(item.created_at)}</time></span><ArrowLeft size={16} /></button>) : <p className="hub-empty">You have no notifications yet.</p>}</div>
          : detail ? <article className="hub-detail"><button className="hub-back" onClick={(e) => navigate(e, '/bookings')}><ArrowLeft size={16} /> All bookings</button><div className="hub-detail-vehicle">{detail.vehicle.image ? <img src={detail.vehicle.image} alt="" /> : <CarFront />}<div><small>{detail.shop_name}</small><h2>{detail.vehicle.brand} {detail.vehicle.name}</h2><span className={`hub-status status-${detail.status}`}>{detail.status}</span></div></div><dl><div><dt>Booking reference</dt><dd>#{detail.id}</dd></div><div><dt>Pickup</dt><dd>{date(detail.starts_at)}</dd></div><div><dt>Return</dt><dd>{date(detail.ends_at)}</dd></div><div><dt>Rental duration</dt><dd>{detail.duration_units} {detail.vehicle.pricing_unit}{detail.duration_units === 1 ? '' : 's'}</dd></div><div><dt>Rate</dt><dd>{money(detail.vehicle.daily_price)} / {detail.vehicle.pricing_unit}</dd></div><div><dt>Total price</dt><dd>{money(detail.quoted_price)}</dd></div><div><dt>Requested</dt><dd>{date(detail.created_at)}</dd></div></dl><div className="hub-timeline"><strong>Booking timeline</strong><span className="done">Request submitted · {date(detail.created_at)}</span>{detail.responded_at && <span className="done">Shop response · {date(detail.responded_at)}</span>}{detail.cancelled_at && <span className="done">Cancelled · {date(detail.cancelled_at)}</span>}{detail.status === 'ongoing' && <span className="done">Rental in progress</span>}{detail.status === 'completed' && <span className="done">Rental completed</span>}</div>{detail.owner_response_note && <p>{detail.owner_response_note}</p>}{detail.can_cancel && <button className="hub-cancel" disabled={busy === detail.id} onClick={() => cancel(detail)}>{busy === detail.id ? 'Cancelling…' : 'Cancel booking'}</button>}</article>
          : <>{path === '/bookings' && <label className="hub-filter">Filter by status <select onChange={(e) => { const value = e.target.value; document.querySelectorAll('[data-status]').forEach((el) => { el.hidden = Boolean(value) && el.dataset.status !== value }) }}><option value="">All statuses</option>{['pending', 'confirmed', 'ongoing', 'completed', 'rejected', 'cancelled', 'expired'].map((s) => <option key={s}>{s}</option>)}</select></label>}{renderBookings(list, navigate, cancel, busy)}</>}
      </section>
    </div>
  </main>
}

function renderBookings(items, navigate, cancel, busy) {
  if (!items.length) return <p className="hub-empty">No bookings to show yet.</p>
  return <div className="hub-bookings">{items.map((booking) => <article key={booking.id} data-status={booking.status}><div className="hub-booking-image">{booking.vehicle.image ? <img src={booking.vehicle.image} alt="" /> : <CarFront />}<span className={`hub-status status-${booking.status}`}>{booking.status}</span></div><div className="hub-booking-info"><div><small>{booking.shop_name}</small><h3>{booking.vehicle.brand} {booking.vehicle.name}</h3></div><strong>{money(booking.quoted_price)}</strong><p>{date(booking.starts_at)} – {date(booking.ends_at)}{booking.status === 'confirmed' && new Date(booking.starts_at) > new Date() ? ` · ${countdown(booking.starts_at)}` : ''}</p><div className="hub-booking-actions"><button onClick={(e) => navigate(e, `/bookings/${booking.id}`)}>View details</button>{booking.can_cancel && <button className="hub-cancel" disabled={busy === booking.id} onClick={() => cancel(booking)}>{busy === booking.id ? 'Cancelling…' : 'Cancel booking'}</button>}</div></div></article>)}</div>
}
