import { useCallback, useEffect, useRef, useState } from 'react'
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
const bookingStatusLabel = (booking) => booking.status === 'approved'
  ? 'Approved · awaiting payment'
  : booking.status === 'confirmed' && booking.payment_status === 'SUCCESS'
    ? 'Paid and confirmed'
    : booking.status.charAt(0).toUpperCase() + booking.status.slice(1)
const paymentStatusLabel = (status) => ({
  PENDING: 'Payment pending',
  SUCCESS: 'Paid',
  FAILED: 'Payment failed',
  EXPIRED: 'Payment expired',
  VERIFICATION_REQUIRED: 'Payment status being checked',
}[status] || status)

export default function CustomerHub({ user, accessToken, path, navigate, onLogout }) {
  const [bookings, setBookings] = useState([])
  const [summary, setSummary] = useState(null)
  const [notifications, setNotifications] = useState([])
  const [unread, setUnread] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(null)
  const [payments, setPayments] = useState([])
  const actionInFlight = useRef(false)
  const notificationInFlight = useRef(null)
  const load = useCallback(async () => {
    try {
      const headers = { Authorization: `Bearer ${accessToken}` }
      const [bookingResponse, summaryResponse, notificationResponse, paymentResponse] = await Promise.all([
        fetch('/api/bookings/mine/', { headers }), fetch('/api/bookings/dashboard/', { headers }), fetch('/api/bookings/notifications/', { headers }), fetch('/api/payments/mine/', { headers }),
      ])
      const [bookingData, summaryData, notificationData, paymentData] = await Promise.all([bookingResponse.json(), summaryResponse.json(), notificationResponse.json(), paymentResponse.json()])
      if (!bookingResponse.ok) throw new Error(message(bookingData))
      if (!summaryResponse.ok) throw new Error(message(summaryData))
      if (!notificationResponse.ok) throw new Error(message(notificationData))
      if (!paymentResponse.ok) throw new Error(message(paymentData))
      setBookings(bookingData); setSummary(summaryData); setNotifications(notificationData.results); setUnread(notificationData.unread_count); setPayments(Array.isArray(paymentData) ? paymentData : paymentData.results || []); setError('')
    } catch (requestError) { setError(requestError.message) } finally { setLoading(false) }
  }, [accessToken])
  useEffect(() => {
    const timer = window.setTimeout(() => { void load() }, 0)
    return () => window.clearTimeout(timer)
  }, [load])

  useEffect(() => {
    const outcome = new URLSearchParams(window.location.search).get('payment')
    if (outcome) {
      const timer = window.setTimeout(() => {
        setNotice('Checking the latest booking and payment status…')
        void load()
      }, 0)
      return () => window.clearTimeout(timer)
    }
  }, [load])

  const bookingMatch = path.match(/^\/bookings\/(\d+)$/)
  const detail = bookingMatch && bookings.find((booking) => String(booking.id) === bookingMatch[1])
  let list = bookings
  if (path === '/bookings/upcoming') list = bookings.filter((booking) => booking.status === 'confirmed' && new Date(booking.starts_at) > new Date())
  if (path === '/bookings/history') list = bookings.filter((booking) => ['completed', 'cancelled', 'rejected', 'expired'].includes(booking.status))
  if (path === '/bookings') list = bookings

  async function cancel(booking) {
    if (actionInFlight.current) return
    actionInFlight.current = true
    setBusy(booking.id); setNotice(''); setError('')
    try {
      const response = await fetch(`/api/bookings/${booking.id}/cancel/`, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }, body: '{}' })
      const data = await response.json(); if (!response.ok) throw new Error(message(data))
      setNotice('Your booking was cancelled.'); await load()
    } catch (requestError) { setError(requestError.message) } finally { actionInFlight.current = false; setBusy(null) }
  }
  async function markRead(item) {
    if (item.is_read) return true
    if (notificationInFlight.current !== null) return false
    notificationInFlight.current = item.id
    setBusy(`notification-${item.id}`)
    try {
      const response = await fetch(`/api/bookings/notifications/${item.id}/read/`, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` } })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(message(data))
      setNotifications((all) => all.map((n) => n.id === item.id ? { ...n, is_read: true } : n)); setUnread((n) => Math.max(0, n - 1))
      return true
    } catch (requestError) { setError(requestError.message); return false } finally { notificationInFlight.current = null; setBusy(null) }
  }

  async function checkout(booking) {
    if (actionInFlight.current) return
    actionInFlight.current = true
    setBusy(booking.id); setError(''); setNotice('')
    try {
      const response = await fetch(`/api/payments/bookings/${booking.id}/esewa/checkout/`, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }, body: '{}' })
      const data = await response.json(); if (!response.ok) throw new Error(message(data))
      const form = document.createElement('form'); form.method = 'POST'; form.action = data.checkout_url
      Object.entries(data.fields).forEach(([name, value]) => { const input = document.createElement('input'); input.type = 'hidden'; input.name = name; input.value = value; form.appendChild(input) })
      document.body.appendChild(form); form.submit()
    } catch (requestError) { setError(requestError.message); setBusy(null); actionInFlight.current = false }
  }

  async function verifyPayment(payment) {
    if (actionInFlight.current) return
    actionInFlight.current = true
    setBusy(payment.booking_id); setError(''); setNotice('Checking payment with eSewa…')
    try {
      const response = await fetch(`/api/payments/${payment.id}/verify/`, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }, body: '{}' })
      const data = await response.json(); if (!response.ok) throw new Error(message(data))
      setNotice(data.booking_confirmed ? 'Payment verified and booking confirmed.' : data.payment.status === 'FAILED' ? 'eSewa reports that payment failed.' : 'Payment is still being verified. Please check again shortly.')
      await load()
    } catch (requestError) { setError(requestError.message) } finally { actionInFlight.current = false; setBusy(null) }
  }

  const latestPayment = (bookingId) => payments.find((payment) => payment.booking_id === bookingId)

  const title = path === '/dashboard' ? 'Your dashboard' : path === '/bookings/upcoming' ? 'Upcoming rentals' : path === '/bookings/history' ? 'Booking history' : path === '/notifications' ? 'Notifications' : path === '/payments' ? 'Payment history' : detail ? `Booking #${detail.id}` : 'My bookings'
  return <main className="customer-hub">
    <header className="customer-hub-header"><a href="/" onClick={(e) => navigate(e, '/')} className="customer-hub-brand">RideShare<span>X</span></a><div className="customer-hub-account-actions"><span>{user.name || user.email}</span><button onClick={onLogout}><LogOut size={16} /> Sign out</button><NotificationBell accessToken={accessToken} role={user.role} navigate={navigate} /></div></header>
    <div className="customer-hub-layout"><nav className="customer-hub-nav" aria-label="Customer navigation"><p>YOUR ACCOUNT</p>{[['/dashboard', 'Dashboard', LayoutDashboard], ['/bookings', 'My bookings', CalendarClock], ['/bookings/upcoming', 'Upcoming rentals', Clock3], ['/bookings/history', 'Booking history', Check], ['/payments', 'Payment history', Check], ['/notifications', `Notifications${unread ? ` (${unread})` : ''}`, Bell]].map(([href, label, Icon]) => <a key={href} className={path === href ? 'active' : ''} href={href} onClick={(e) => navigate(e, href)}><Icon size={17} />{label}</a>)}</nav>
      <section className="customer-hub-main"><button className="customer-hub-back" type="button" onClick={(e) => navigate(e, '/vehicles')}><ArrowLeft size={16} aria-hidden="true" /> Back to vehicles</button><p className="customer-hub-eyebrow">RIDESHAREX · CUSTOMER</p><h1>{title}</h1>{error && <p className="hub-error" role="alert">{error}</p>}{notice && <p className="hub-notice" role="status">{notice}</p>}
        {loading ? <p role="status">Loading your activity…</p> : path === '/dashboard' ? <>
          <div className="hub-stats">{[['Total bookings', summary?.total], ['Upcoming rentals', summary?.upcoming], ['Active rentals', summary?.active], ['Completed', summary?.completed], ['Pending requests', summary?.pending], ['Awaiting payment', summary?.awaiting_payment]].map(([label, value]) => <article key={label}><span>{label}</span><strong>{value ?? 0}</strong></article>)}</div>
          <h2>Upcoming confirmed rentals</h2>{renderBookings(bookings.filter((b) => b.status === 'confirmed' && new Date(b.starts_at) > new Date()).slice(0, 3), navigate, cancel, busy)}
          <a className="hub-more" href="/bookings" onClick={(e) => navigate(e, '/bookings')}>View all bookings →</a>
        </> : path === '/payments' ? <PaymentHistory payments={payments} navigate={navigate} onVerify={verifyPayment} busy={busy} /> : path === '/notifications' ? <div className="hub-notifications">{notifications.length ? notifications.map((item) => <button key={item.id} className={item.is_read ? '' : 'unread'} disabled={busy === `notification-${item.id}`} onClick={async () => { if (await markRead(item)) navigate(null, `/bookings/${item.booking_id}`) }}>{busy === `notification-${item.id}` ? 'Opening…' : <><span><strong>{item.title}</strong><small>{item.message}</small><time>{date(item.created_at)}</time></span><ArrowLeft size={16} /></>}</button>) : <p className="hub-empty">You have no notifications yet.</p>}</div>
          : detail ? <article className="hub-detail"><button className="hub-back" onClick={(e) => navigate(e, '/bookings')}><ArrowLeft size={16} /> All bookings</button><div className="hub-detail-vehicle">{detail.vehicle.image ? <img src={detail.vehicle.image} alt="" /> : <CarFront />}<div><small>{detail.shop_name}</small><h2>{detail.vehicle.brand} {detail.vehicle.name}</h2><span className={`hub-status status-${detail.status}`}>{bookingStatusLabel(detail)}</span></div></div><dl><div><dt>Booking reference</dt><dd>#{detail.id}</dd></div><div><dt>Pickup</dt><dd>{date(detail.starts_at)}</dd></div><div><dt>Return</dt><dd>{date(detail.ends_at)}</dd></div><div><dt>Rental duration</dt><dd>{detail.duration_units} {detail.vehicle.pricing_unit}{detail.duration_units === 1 ? '' : 's'}</dd></div><div><dt>Rate</dt><dd>{money(detail.vehicle.daily_price)} / {detail.vehicle.pricing_unit}</dd></div><div><dt>Total price</dt><dd>{money(detail.quoted_price)}</dd></div>{detail.payment_expires_at && detail.status === 'approved' && <div><dt>Payment deadline</dt><dd>{date(detail.payment_expires_at)}</dd></div>}{detail.payment_status && <div><dt>Payment status</dt><dd>{paymentStatusLabel(detail.payment_status)}</dd></div>}{detail.payment_reference && <div><dt>Transaction reference</dt><dd>{detail.payment_reference}</dd></div>}{detail.payment_verified_at && <div><dt>Paid on</dt><dd>{date(detail.payment_verified_at)}</dd></div>}<div><dt>Requested</dt><dd>{date(detail.created_at)}</dd></div></dl><div className="hub-timeline"><strong>Booking timeline</strong><span className="done">Request submitted · {date(detail.created_at)}</span>{detail.responded_at && <span className="done">Shop response · {date(detail.responded_at)}</span>}{detail.status === 'approved' && detail.payment_expires_at && <span>Payment required by {date(detail.payment_expires_at)}</span>}{detail.cancelled_at && <span className="done">Cancelled · {date(detail.cancelled_at)}</span>}{detail.status === 'ongoing' && <span className="done">Rental in progress</span>}{detail.status === 'completed' && <span className="done">Rental completed</span>}</div>{detail.owner_response_note && <p>{detail.owner_response_note}</p>}{detail.payment_can_start && <div className="hub-payment-actions">{(!latestPayment(detail.id) || ['FAILED', 'EXPIRED'].includes(latestPayment(detail.id).status)) && <button className="hub-pay-button" disabled={busy === detail.id} onClick={() => checkout(detail)}>{busy === detail.id ? 'Connecting…' : 'Pay with eSewa'}</button>}{latestPayment(detail.id) && !['FAILED', 'EXPIRED', 'SUCCESS'].includes(latestPayment(detail.id).status) && <button disabled={busy === detail.id} onClick={() => verifyPayment(latestPayment(detail.id))}>Check payment status</button>}</div>}{latestPayment(detail.id) && ['PENDING', 'VERIFICATION_REQUIRED', 'EXPIRED'].includes(latestPayment(detail.id).status) && !detail.payment_can_start && <button className="hub-payment-actions" disabled={busy === detail.id} onClick={() => verifyPayment(latestPayment(detail.id))}>Check payment status</button>}{detail.can_cancel && <button className="hub-cancel" disabled={busy === detail.id} onClick={() => cancel(detail)}>{busy === detail.id ? 'Cancelling…' : 'Cancel booking'}</button>}</article>
          : <>{path === '/bookings' && <label className="hub-filter">Filter by status <select onChange={(e) => { const value = e.target.value; document.querySelectorAll('[data-status]').forEach((el) => { el.hidden = Boolean(value) && el.dataset.status !== value }) }}><option value="">All statuses</option>{['pending', 'approved', 'confirmed', 'ongoing', 'completed', 'rejected', 'cancelled', 'expired'].map((s) => <option key={s}>{s}</option>)}</select></label>}{renderBookings(list, navigate, cancel, busy, checkout, latestPayment, verifyPayment)}</>}
      </section>
    </div>
  </main>
}

function renderBookings(items, navigate, cancel, busy, checkout, latestPayment, verifyPayment) {
  if (!items.length) return <p className="hub-empty">No bookings to show yet.</p>
  return <div className="hub-bookings">{items.map((booking) => { const payment = latestPayment?.(booking.id); return <article key={booking.id} data-status={booking.status}><div className="hub-booking-image">{booking.vehicle.image ? <img src={booking.vehicle.image} alt="" /> : <CarFront />}<span className={`hub-status status-${booking.status}`}>{bookingStatusLabel(booking)}</span></div><div className="hub-booking-info"><div><small>{booking.shop_name}</small><h3>{booking.vehicle.brand} {booking.vehicle.name}</h3></div><strong>{money(booking.quoted_price)}</strong><p>{date(booking.starts_at)} – {date(booking.ends_at)}{booking.status === 'confirmed' && new Date(booking.starts_at) > new Date() ? ` · ${countdown(booking.starts_at)}` : ''}</p>{booking.status === 'approved' && booking.payment_expires_at && <p className="hub-payment-deadline">Payment due {date(booking.payment_expires_at)}</p>}{payment && <p>{paymentStatusLabel(payment.status)}{payment.gateway_reference ? ` · ${payment.gateway_reference}` : ''}</p>}<div className="hub-booking-actions"><button onClick={(e) => navigate(e, `/bookings/${booking.id}`)}>View details</button>{booking.payment_can_start && (!payment || ['FAILED', 'EXPIRED'].includes(payment.status)) && <button className="hub-pay-button" disabled={busy === booking.id} onClick={() => checkout(booking)}>Pay with eSewa</button>}{payment && ['PENDING', 'VERIFICATION_REQUIRED', 'EXPIRED'].includes(payment.status) && <button disabled={busy === booking.id} onClick={() => verifyPayment(payment)}>Check payment</button>}{booking.can_cancel && <button className="hub-cancel" disabled={busy === booking.id} onClick={() => cancel(booking)}>{busy === booking.id ? 'Cancelling…' : 'Cancel booking'}</button>}</div></div></article> })}</div>
}

function PaymentHistory({ payments, navigate, onVerify, busy }) {
  if (!payments.length) return <p className="hub-empty">Your payment history will appear here after checkout is started.</p>
  return <div className="hub-payment-history">{payments.map((payment) => <article key={payment.id}><div><small>{payment.vehicle.brand} {payment.vehicle.name}</small><h2>Booking #{payment.booking_id}</h2><p>{payment.provider === 'ESEWA' ? 'eSewa' : payment.provider} · {payment.transaction_uuid}</p></div><strong>{money(payment.amount)}</strong><span className={`hub-status payment-${payment.status.toLowerCase()}`}>{paymentStatusLabel(payment.status)}</span><time>{payment.verified_at ? date(payment.verified_at) : date(payment.created_at)}</time><div className="hub-booking-actions"><button onClick={(e) => navigate(e, `/bookings/${payment.booking_id}`)}>View booking</button>{['PENDING', 'VERIFICATION_REQUIRED', 'EXPIRED'].includes(payment.status) && <button disabled={busy === payment.booking_id} onClick={() => onVerify(payment)}>Check status</button>}{payment.status === 'SUCCESS' && payment.gateway_reference && <small>Reference: {payment.gateway_reference}</small>}</div></article>)}</div>
}
