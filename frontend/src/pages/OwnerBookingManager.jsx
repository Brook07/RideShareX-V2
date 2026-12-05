import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, CalendarClock, CarFront, Check, Clock3, History, RotateCw, UsersRound, X } from 'lucide-react'

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

function money(value) {
  return `NPR ${new Intl.NumberFormat('en-NP', { maximumFractionDigits: 2 }).format(Number(value || 0))}`
}

function requestError(data) {
  return data.detail || Object.values(data).flat().find((value) => typeof value === 'string') || 'The request could not be completed.'
}

export default function OwnerBookingManager({ accessToken, onBack }) {
  const [bookings, setBookings] = useState([])
  const [vehicles, setVehicles] = useState([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadDashboard = useCallback(async () => {
    try {
      const headers = { Authorization: `Bearer ${accessToken}` }
      const [bookingResponse, vehicleResponse] = await Promise.all([
        fetch('/api/bookings/owner/', { headers }),
        fetch('/api/vehicles/mine/', { headers }),
      ])
      const [bookingData, vehicleData] = await Promise.all([
        bookingResponse.json().catch(() => ({})),
        vehicleResponse.json().catch(() => ({})),
      ])
      if (!bookingResponse.ok) throw new Error(requestError(bookingData))
      if (!vehicleResponse.ok) throw new Error(requestError(vehicleData))
      setBookings(bookingData)
      setVehicles(vehicleData)
      setError('')
    } catch (requestFailure) {
      setError(requestFailure.message)
    } finally {
      setLoading(false)
    }
  }, [accessToken])

  useEffect(() => { void loadDashboard() }, [loadDashboard])

  const pending = useMemo(() => bookings.filter((booking) => booking.status === 'pending'), [bookings])
  const awaitingPayment = useMemo(() => bookings.filter((booking) => booking.status === 'approved'), [bookings])
  const activeRentals = useMemo(() => bookings.filter((booking) => booking.status === 'ongoing' || (booking.status === 'confirmed' && new Date(booking.starts_at) <= new Date() && new Date(booking.ends_at) > new Date())), [bookings])
  const upcoming = useMemo(() => bookings.filter((booking) => booking.status === 'confirmed' && new Date(booking.starts_at) > new Date()), [bookings])
  const history = useMemo(() => bookings.filter((booking) => ['rejected', 'cancelled', 'expired', 'completed'].includes(booking.status)), [bookings])
  const availableVehicles = vehicles.filter((vehicle) => vehicle.is_available && vehicle.is_active).length

  async function respondToRequest(booking, action) {
    setBusyId(booking.id)
    setError('')
    setNotice('')
    try {
      const response = await fetch(`/api/bookings/${booking.id}/${action}/`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(requestError(data))
      setBookings((current) => current.map((item) => item.id === data.id ? data : item))
      setNotice(action === 'accept' ? 'Booking request accepted.' : 'Booking request declined.')
    } catch (requestFailure) {
      setError(requestFailure.message)
      await loadDashboard()
    } finally {
      setBusyId(null)
    }
  }

  function BookingCard({ booking, actions = false }) {
    const statusLabel = booking.status === 'approved'
      ? 'Approved · awaiting payment'
      : booking.status === 'confirmed' && booking.payment_status === 'SUCCESS'
        ? 'Paid and confirmed'
        : booking.status

    return <article className="owner-booking-card">
      <div className="owner-booking-photo">{booking.vehicle.image ? <img src={booking.vehicle.image} alt="" /> : <CarFront aria-hidden="true" />}<span className={`owner-booking-status owner-booking-status-${booking.status}`}>{statusLabel}</span></div>
      <div className="owner-booking-body"><div className="owner-booking-heading"><div><p>{booking.vehicle.brand}{booking.vehicle.model ? ` · ${booking.vehicle.model}` : ''}</p><h4>{booking.vehicle.name}</h4></div><strong>{money(booking.quoted_price)}</strong></div>
        <p className="owner-booking-customer"><UsersRound aria-hidden="true" /> {booking.customer_name} <span>{booking.customer_email}</span></p>
        <p className="owner-booking-dates"><CalendarClock aria-hidden="true" /><span>{formatDate(booking.starts_at)}<small>to</small>{formatDate(booking.ends_at)}</span></p>
        {booking.customer_note && <p className="owner-booking-note">“{booking.customer_note}”</p>}
        {booking.status === 'pending' && <p className="owner-booking-expiry"><Clock3 aria-hidden="true" /> Request expires {formatDate(booking.expires_at)}</p>}
        {booking.status === 'approved' && booking.payment_expires_at && <p className="owner-booking-expiry"><Clock3 aria-hidden="true" /> Payment due {formatDate(booking.payment_expires_at)}</p>}
        {booking.payment_status && <p className="owner-booking-expiry">Payment: {booking.payment_status === 'SUCCESS' ? 'Paid' : booking.payment_status.replaceAll('_', ' ').toLowerCase()}{booking.payment_amount ? ` · ${money(booking.payment_amount)}` : ''}{booking.payment_reference ? ` · Ref ${booking.payment_reference}` : ''}</p>}
        {actions && booking.status === 'pending' && <div className="owner-booking-actions"><button type="button" className="owner-booking-accept" onClick={() => respondToRequest(booking, 'accept')} disabled={busyId === booking.id}>{busyId === booking.id ? 'Please wait…' : <><Check aria-hidden="true" /> Accept</>}</button><button type="button" className="owner-booking-reject" onClick={() => respondToRequest(booking, 'reject')} disabled={busyId === booking.id}>{busyId === booking.id ? 'Please wait…' : <><X aria-hidden="true" /> Decline</>}</button></div>}
      </div>
    </article>
  }

  return <section className="owner-booking-manager">
    <div className="owner-booking-page-heading"><button type="button" className="owner-booking-back" onClick={onBack}><ArrowLeft aria-hidden="true" /> Shop dashboard</button><p className="shop-eyebrow">OPERATIONS OVERVIEW</p><div className="owner-booking-title-row"><div><h2>Vehicles &amp; bookings</h2><p>Respond to requests and keep track of every rental.</p></div><button type="button" className="owner-booking-refresh" onClick={() => { setLoading(true); void loadDashboard() }} aria-label="Refresh bookings"><RotateCw aria-hidden="true" /></button></div></div>
    {error && <p className="shop-error" role="alert">{error}</p>}{notice && <p className="shop-notice" role="status">{notice}</p>}
    <div className="owner-booking-stats"><article><span><CarFront aria-hidden="true" /></span><div><strong>{vehicles.length}</strong><small>Total vehicles</small></div></article><article><span><Check aria-hidden="true" /></span><div><strong>{availableVehicles}</strong><small>Available to rent</small></div></article><article><span><Clock3 aria-hidden="true" /></span><div><strong>{pending.length}</strong><small>Pending requests</small></div></article><article><span><CalendarClock aria-hidden="true" /></span><div><strong>{awaitingPayment.length}</strong><small>Awaiting payment</small></div></article><article><span><Check aria-hidden="true" /></span><div><strong>{activeRentals.length + upcoming.length}</strong><small>Paid active &amp; upcoming</small></div></article></div>
    {loading ? <p className="shop-empty" role="status">Loading your booking activity…</p> : <>
      <section className="owner-booking-section"><div className="owner-booking-section-heading"><div><p className="shop-eyebrow">ACTION NEEDED</p><h3>Booking requests</h3></div><span>{pending.length}</span></div>{pending.length ? <div className="owner-booking-list">{pending.map((booking) => <BookingCard key={booking.id} booking={booking} actions />)}</div> : <p className="owner-booking-empty"><Clock3 aria-hidden="true" />No new booking requests right now.</p>}</section>
      <section className="owner-booking-section"><div className="owner-booking-section-heading"><div><p className="shop-eyebrow">PAYMENT NEEDED</p><h3>Awaiting customer payment</h3></div><span>{awaitingPayment.length}</span></div>{awaitingPayment.length ? <div className="owner-booking-list">{awaitingPayment.map((booking) => <BookingCard key={booking.id} booking={booking} />)}</div> : <p className="owner-booking-empty">Approved bookings awaiting payment will appear here.</p>}</section>
      <section className="owner-booking-section"><div className="owner-booking-section-heading"><div><p className="shop-eyebrow">ON THE ROAD</p><h3>Active rentals</h3></div><span>{activeRentals.length}</span></div>{activeRentals.length ? <div className="owner-booking-list">{activeRentals.map((booking) => <BookingCard key={booking.id} booking={booking} />)}</div> : <p className="owner-booking-empty">No vehicles are currently rented.</p>}</section>
      <section className="owner-booking-section"><div className="owner-booking-section-heading"><div><p className="shop-eyebrow">SCHEDULED</p><h3>Upcoming rentals</h3></div><span>{upcoming.length}</span></div>{upcoming.length ? <div className="owner-booking-list">{upcoming.map((booking) => <BookingCard key={booking.id} booking={booking} />)}</div> : <p className="owner-booking-empty">No confirmed upcoming rentals.</p>}</section>
      <section className="owner-booking-section"><div className="owner-booking-section-heading"><div><p className="shop-eyebrow">PAST ACTIVITY</p><h3>Booking history</h3></div><span><History aria-hidden="true" /> {history.length}</span></div>{history.length ? <div className="owner-booking-list">{history.map((booking) => <BookingCard key={booking.id} booking={booking} />)}</div> : <p className="owner-booking-empty">Completed, declined, cancelled, and expired requests will appear here.</p>}</section>
    </>}
  </section>
}
