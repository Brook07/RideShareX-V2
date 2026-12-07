import { useCallback, useEffect, useRef, useState } from 'react'
import { Bell, Check, LoaderCircle } from 'lucide-react'
import './NotificationBell.css'

function formatTime(value) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

export default function NotificationBell({ accessToken, role, navigate, onSelectNotification }) {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState([])
  const [unread, setUnread] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)
  const rootRef = useRef(null)
  const loadingRef = useRef(false)
  const busyRef = useRef(null)

  const load = useCallback(async () => {
    if (!accessToken || loadingRef.current) return
    loadingRef.current = true
    setLoading(true)
    try {
      const headers = { Authorization: `Bearer ${accessToken}` }
      const [bookingResponse, shopResponse] = await Promise.all([
        fetch('/api/bookings/notifications/', { headers }),
        fetch('/api/auth/shops/notifications/', { headers }),
      ])
      const [bookingData, shopData] = await Promise.all([
        bookingResponse.json().catch(() => ({})),
        shopResponse.json().catch(() => ({})),
      ])
      if (!bookingResponse.ok || !shopResponse.ok) throw new Error(bookingData.detail || shopData.detail || 'Notifications could not be loaded.')
      const notifications = [...(bookingData.results || []), ...(shopData.results || [])]
        .sort((first, second) => new Date(second.created_at) - new Date(first.created_at))
      setItems(notifications)
      setUnread((bookingData.unread_count || 0) + (shopData.unread_count || 0))
      setError('')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      loadingRef.current = false
      setLoading(false)
    }
  }, [accessToken])

  useEffect(() => {
    const initialLoad = window.setTimeout(() => { void load() }, 0)
    const interval = window.setInterval(load, 30000)
    const refresh = () => { void load() }
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(interval)
      window.clearTimeout(initialLoad)
      window.removeEventListener('focus', refresh)
    }
  }, [load])

  useEffect(() => {
    if (!open) return undefined
    const closeOnEscape = (event) => { if (event.key === 'Escape') setOpen(false) }
    const closeOnOutsideClick = (event) => { if (!rootRef.current?.contains(event.target)) setOpen(false) }
    window.addEventListener('keydown', closeOnEscape)
    document.addEventListener('pointerdown', closeOnOutsideClick)
    return () => {
      window.removeEventListener('keydown', closeOnEscape)
      document.removeEventListener('pointerdown', closeOnOutsideClick)
    }
  }, [open])

  async function openNotification(item) {
    if (busyRef.current !== null) return
    setError('')
    if (!item.is_read) {
      busyRef.current = item.id
      setBusyId(item.id)
      try {
        const readPath = item.type === 'shop_application'
          ? `/api/auth/shops/notifications/${item.id}/read/`
          : `/api/bookings/notifications/${item.id}/read/`
        const response = await fetch(readPath, {
          method: 'POST', headers: { Authorization: `Bearer ${accessToken}` },
        })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.detail || 'This notification could not be marked as read.')
        setItems((current) => current.map((notification) => notification.id === item.id && notification.type === item.type ? { ...notification, is_read: true } : notification))
        setUnread((current) => Math.max(0, current - 1))
      } catch (requestError) {
        setError(requestError.message)
        busyRef.current = null
        setBusyId(null)
        return
      }
      busyRef.current = null
      setBusyId(null)
    }
    setOpen(false)
    if (item.type === 'shop_application' && onSelectNotification) onSelectNotification(item)
    else if (item.type === 'shop_application') navigate?.(null, '/shop')
    else if (role === 'CUSTOMER') navigate?.(null, `/bookings/${item.booking_id}`)
    else if (onSelectNotification) onSelectNotification(item)
    else navigate?.(null, '/shop')
  }

  return <div className="notification-bell-wrap" ref={rootRef}>
    <button className={`notification-bell${open ? ' notification-bell-open' : ''}`} type="button" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} aria-expanded={open} aria-controls="notification-bell-menu" onClick={() => { setOpen((current) => !current); if (!open) void load() }}>
      <Bell aria-hidden="true" />{unread > 0 && <span className="notification-bell-count">{unread > 99 ? '99+' : unread}</span>}
    </button>
    {open && <section className="notification-bell-menu" id="notification-bell-menu" aria-label="Notifications">
      <header><div><strong>Notifications</strong><span>{unread} unread</span></div><button type="button" onClick={() => void load()} aria-label="Refresh notifications" disabled={loading}>{loading ? 'Refreshing…' : 'Refresh'}</button></header>
      {error && <p className="notification-bell-error" role="alert">{error}</p>}
      {loading && !items.length ? <p className="notification-bell-state"><LoaderCircle aria-hidden="true" /> Loading notifications…</p> : items.length ? <ul>{items.slice(0, 8).map((item) => <li key={`${item.type || 'booking'}-${item.id}`}><button type="button" className={item.is_read ? '' : 'notification-unread'} disabled={busyId === item.id} onClick={() => void openNotification(item)}><span className="notification-item-icon">{busyId === item.id ? <LoaderCircle aria-hidden="true" /> : item.is_read ? <Check aria-hidden="true" /> : <Bell aria-hidden="true" />}</span><span className="notification-item-copy"><strong>{item.title}</strong><span>{item.message}</span><time>{formatTime(item.created_at)}</time></span></button></li>)}</ul> : !error ? <p className="notification-bell-state">You’re all caught up.</p> : null}
      <footer><button type="button" onClick={() => { setOpen(false); if (role === 'CUSTOMER') navigate?.(null, '/notifications'); else if (onSelectNotification) onSelectNotification(null); else navigate?.(null, '/shop') }}>{role === 'CUSTOMER' ? 'View all notifications' : 'View booking activity'}</button></footer>
    </section>}
  </div>
}
