import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, CalendarClock, CarFront, Check, Clock3, CreditCard, History, Plus, RotateCw, UsersRound, X } from 'lucide-react'

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

function money(value) {
  return `NPR ${new Intl.NumberFormat('en-NP', { maximumFractionDigits: 2 }).format(Number(value || 0))}`
}

function requestError(data) {
  return data.detail || Object.values(data).flat().find((value) => typeof value === 'string') || 'The request could not be completed.'
}

export default function OwnerBookingManager({ accessToken, onBack, onAddVehicle, onManageVehicles }) {
  const [bookings, setBookings] = useState([])
  const [vehicles, setVehicles] = useState([])
  const [loading, setLoading] = useState(true)
  const [dashboardLoaded, setDashboardLoaded] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [busyAction, setBusyAction] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [selectedTab, setSelectedTab] = useState('active')
  const responseInFlight = useRef(false)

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
      setDashboardLoaded(true)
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
    if (responseInFlight.current) return
    responseInFlight.current = true
    setBusyId(booking.id)
    setBusyAction(action)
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
      responseInFlight.current = false
      setBusyId(null)
      setBusyAction('')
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
        {booking.payment_status && <p className="owner-booking-payment"><CreditCard aria-hidden="true" />{booking.payment_status === 'SUCCESS' ? 'Paid' : booking.payment_status.replaceAll('_', ' ').toLowerCase()}{booking.payment_amount ? ` · ${money(booking.payment_amount)}` : ''}{booking.payment_reference ? ` · Ref ${booking.payment_reference}` : ''}</p>}
        {actions && booking.status === 'pending' && <div className="owner-booking-actions"><button type="button" className="owner-booking-accept" onClick={() => respondToRequest(booking, 'accept')} disabled={busyId === booking.id}>{busyId === booking.id && busyAction === 'accept' ? <><span className="button-spinner" aria-hidden="true" /> Accepting…</> : <><Check aria-hidden="true" /> Accept</>}</button><button type="button" className="owner-booking-reject" onClick={() => respondToRequest(booking, 'reject')} disabled={busyId === booking.id}>{busyId === booking.id && busyAction === 'reject' ? <><span className="button-spinner" aria-hidden="true" /> Declining…</> : <><X aria-hidden="true" /> Decline</>}</button></div>}
      </div>
    </article>
  }

  const selectedBookings = selectedTab === 'active' ? activeRentals : selectedTab === 'upcoming' ? upcoming : history
  const tabs = [
    { id: 'active', label: 'Active rentals', icon: CarFront },
    { id: 'upcoming', label: 'Upcoming', icon: CalendarClock },
    { id: 'history', label: 'History', icon: History },
  ]

  return <section className="owner-booking-manager">
    <div className="owner-booking-page-heading">
      {onBack && <button type="button" className="owner-booking-back" onClick={onBack}><ArrowLeft aria-hidden="true" /> Shop dashboard</button>}
      <div className="owner-booking-title-row"><div><h2>{onBack ? 'Bookings' : 'Shop dashboard'}</h2></div><div className="owner-booking-header-actions">
        {onAddVehicle && <button type="button" className="owner-booking-shortcut owner-booking-shortcut-primary" onClick={onAddVehicle}><Plus aria-hidden="true" />Add vehicle</button>}
        {onManageVehicles && <button type="button" className="owner-booking-shortcut" onClick={onManageVehicles}><CarFront aria-hidden="true" />Manage vehicles</button>}
        <button type="button" className="owner-booking-refresh" onClick={() => { setLoading(true); void loadDashboard() }} disabled={loading} aria-label="Refresh bookings">{loading ? <span className="button-spinner" aria-hidden="true" /> : <RotateCw aria-hidden="true" />}</button>
      </div></div>
    </div>
    {error && <p className="shop-error" role="alert">{error}</p>}{notice && <p className="shop-notice" role="status">{notice}</p>}
    {loading && !dashboardLoaded && <p className="owner-booking-loading" role="status">Loading shop activity…</p>}
    {dashboardLoaded && <>
      <div className="owner-booking-stats" aria-label="Shop overview"><article><span><CarFront aria-hidden="true" /></span><div><strong>{vehicles.length}</strong><small>Total vehicles</small></div></article><article><span><Check aria-hidden="true" /></span><div><strong>{availableVehicles}</strong><small>Available vehicles</small></div></article><article><span><Clock3 aria-hidden="true" /></span><div><strong>{pending.length}</strong><small>Pending requests</small></div></article><article><span><CalendarClock aria-hidden="true" /></span><div><strong>{activeRentals.length}</strong><small>Active rentals</small></div></article></div>
      <div className="owner-booking-priority">
        <section className="owner-booking-section owner-booking-section-requests"><div className="owner-booking-section-heading"><h3><Clock3 aria-hidden="true" />Booking requests</h3></div>{pending.length ? <div className="owner-booking-list">{pending.map((booking) => <BookingCard key={booking.id} booking={booking} actions />)}</div> : <p className="owner-booking-empty"><Clock3 aria-hidden="true" />No new requests</p>}</section>
        <section className="owner-booking-section owner-booking-section-payments"><div className="owner-booking-section-heading"><h3><CreditCard aria-hidden="true" />Awaiting payment</h3>{awaitingPayment.length > 0 && <span>{awaitingPayment.length}</span>}</div>{awaitingPayment.length ? <div className="owner-booking-list">{awaitingPayment.map((booking) => <BookingCard key={booking.id} booking={booking} />)}</div> : <p className="owner-booking-empty"><CreditCard aria-hidden="true" />No payments due</p>}</section>
      </div>
      <section className="owner-booking-secondary">
        <div className="owner-booking-tabs" role="tablist" aria-label="Rental activity">{tabs.map(({ id, label, icon: Icon }) => <button key={id} id={`owner-booking-tab-${id}`} type="button" role="tab" aria-controls="owner-booking-tab-panel" aria-selected={selectedTab === id} className={selectedTab === id ? 'is-selected' : ''} onClick={() => setSelectedTab(id)}><Icon aria-hidden="true" />{label}</button>)}</div>
        <div id="owner-booking-tab-panel" className="owner-booking-tab-panel" role="tabpanel" aria-labelledby={`owner-booking-tab-${selectedTab}`}>{selectedBookings.length ? <div className="owner-booking-list">{selectedBookings.map((booking) => <BookingCard key={booking.id} booking={booking} />)}</div> : <p className="owner-booking-empty">{selectedTab === 'active' ? <CarFront aria-hidden="true" /> : selectedTab === 'upcoming' ? <CalendarClock aria-hidden="true" /> : <History aria-hidden="true" />}{selectedTab === 'active' ? 'No active rentals' : selectedTab === 'upcoming' ? 'No upcoming rentals' : 'No booking history'}</p>}</div>
      </section>
    </>}
  </section>
}
