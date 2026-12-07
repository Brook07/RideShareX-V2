import { useCallback, useEffect, useRef, useState } from 'react'
import { CalendarClock, CarFront, Clock3, X } from 'lucide-react'
import './CustomerBookings.css'

function displayDate(value) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

function displayPrice(value) {
  return `NPR ${new Intl.NumberFormat('en-NP', { maximumFractionDigits: 2 }).format(Number(value || 0))}`
}

function bookingError(data) {
  return data.detail || Object.values(data).flat().find((value) => typeof value === 'string') || 'The booking request failed.'
}

export default function CustomerBookings({ accessToken }) {
  const [bookings, setBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const cancelInFlight = useRef(false)

  const loadBookings = useCallback(async () => {
    try {
      const response = await fetch('/api/bookings/mine/', { headers: { Authorization: `Bearer ${accessToken}` } })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(bookingError(data))
      setBookings(data)
      setError('')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [accessToken])

  useEffect(() => { void loadBookings() }, [loadBookings])

  async function cancelBooking(booking) {
    if (cancelInFlight.current) return
    if (!window.confirm(`Cancel your ${booking.vehicle.brand} ${booking.vehicle.name} booking request?`)) return
    cancelInFlight.current = true
    setBusyId(booking.id)
    setError('')
    setNotice('')
    try {
      const response = await fetch(`/api/bookings/${booking.id}/cancel/`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(bookingError(data))
      setBookings((current) => current.map((item) => item.id === data.id ? data : item))
      setNotice('Your booking was cancelled.')
    } catch (requestError) {
      setError(requestError.message)
      await loadBookings()
    } finally {
      cancelInFlight.current = false
      setBusyId(null)
    }
  }

  return <section className="customer-bookings">
    <div className="customer-bookings-heading"><div><p className="shop-eyebrow">TRIP ACTIVITY</p><h2>Your bookings</h2><p>Track requests and manage your upcoming rentals.</p></div><span>{bookings.length} total</span></div>
    {error && <p className="shop-error" role="alert">{error}</p>}{notice && <p className="shop-notice" role="status">{notice}</p>}
    {loading ? <p className="customer-bookings-empty" role="status">Loading bookings…</p> : bookings.length ? <div className="customer-bookings-list">{bookings.map((booking) => <article className="customer-booking-card" key={booking.id}>
      <div className="customer-booking-image">{booking.vehicle.image ? <img src={booking.vehicle.image} alt="" /> : <CarFront aria-hidden="true" />}<span className={`customer-booking-status customer-booking-status-${booking.status}`}>{booking.status}</span></div>
      <div className="customer-booking-info"><div className="customer-booking-title"><div><p>{booking.vehicle.shop_name}</p><h3>{booking.vehicle.brand} {booking.vehicle.name}</h3></div><strong>{displayPrice(booking.quoted_price)}</strong></div><p className="customer-booking-dates"><CalendarClock aria-hidden="true" />{displayDate(booking.starts_at)} <span>to</span> {displayDate(booking.ends_at)}</p>{booking.status === 'pending' && <p className="customer-booking-expiry"><Clock3 aria-hidden="true" />The shop has until {displayDate(booking.expires_at)} to respond.</p>}{booking.can_cancel && <button type="button" className="customer-booking-cancel" onClick={() => cancelBooking(booking)} disabled={busyId === booking.id}>{busyId === booking.id ? 'Cancelling…' : <><X aria-hidden="true" /> Cancel booking</>}</button>}</div>
    </article>)}</div> : <div className="customer-bookings-empty"><CalendarClock aria-hidden="true" /><strong>No bookings yet</strong><span>Your vehicle requests and rental history will show here.</span></div>}
  </section>
}
