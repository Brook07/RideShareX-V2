import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'framer-motion'
import {
  ArrowDown, ArrowLeftRight, ArrowRight, ArrowUpRight, Bell, CalendarDays, CarFront,
  Check, ChevronDown, House, LogOut, Mail, MapPin, Menu,
  Search, ShieldCheck, Store, UsersRound, UserRound, X,
} from 'lucide-react'
import NotificationBell from '../components/NotificationBell.jsx'
import './LandingPage.css'

const currentYear = new Date().getFullYear()
const currentDate = new Date().toISOString().slice(0, 10)
const vehicleCategories = [
  { value: 'motorcycle', label: 'Bikes & Scooters', description: 'For city rides and weekend adventures.', icon: CarFront },
  { value: 'car', label: 'Cars', description: 'Comfortable rides for everyday journeys.', icon: CarFront },
  { value: 'suv', label: 'SUVs', description: 'Space for longer trips and bigger plans.', icon: CarFront },
]
const navigation = [
  { label: 'Home', href: '#home', icon: House },
  { label: 'Explore Vehicles', href: '/vehicles', icon: CarFront },
  { label: 'How It Works', href: '#how-it-works', icon: CalendarDays },
  { label: 'Become a Partner', href: '/shop', icon: Store },
]
const reveal = { hidden: { opacity: 0, y: 18 }, visible: { opacity: 1, y: 0 } }

function Brand({ inverse = false, navigate }) {
  return <a className={`landing-brand${inverse ? ' landing-brand-inverse' : ''}`} href="/" aria-label="RideShareX home" onClick={(event) => navigate?.(event, '/')}>
    <span className="landing-brand-mark"><CarFront aria-hidden="true" /></span>
    <span>RideShare<span className="landing-brand-accent">X</span></span>
  </a>
}

export function LandingNavigation({ user, accessToken, onLogout, onSwitchAccount, navigate, onSelectNotification }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [activeHref, setActiveHref] = useState(window.location.pathname === '/' ? window.location.hash || '#home' : window.location.pathname.startsWith('/vehicles') ? '/vehicles' : ['/shop', '/shop/admin'].includes(window.location.pathname) ? '/shop' : '')
  const closeMenu = () => setMenuOpen(false)
  const closeProfile = () => setProfileOpen(false)
  const initials = (user?.name || user?.email || '?').split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
  const shopPath = '/shop'
  const visibleNavigation = navigation.filter((item) => {
    if (item.href !== '/shop' || !user) return true
    if (user.role === 'SHOP_OWNER') return false
    return user.is_staff || Boolean(user.shop_application_status)
  })

  return <header className="landing-header">
    <Brand inverse navigate={navigate} />
    <button className="landing-menu-toggle" type="button" aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={menuOpen} aria-controls="landing-navigation" onClick={() => setMenuOpen((open) => !open)}>
      {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
    </button>
    <nav id="landing-navigation" className={`landing-navigation${menuOpen ? ' landing-navigation-open' : ''}`} aria-label="Main navigation">
      <div className="landing-nav-links">{visibleNavigation.map((item) => <a key={item.href} className={activeHref === item.href ? 'landing-nav-link-active' : ''} href={item.href} aria-current={activeHref === item.href ? 'page' : undefined} onClick={(event) => {
        setActiveHref(item.href)
        closeMenu()
        if (item.href.startsWith('/') || window.location.pathname !== '/') navigate(event, item.href.startsWith('#') ? '/' : item.href)
      }}><item.icon aria-hidden="true" />{item.href === '/shop' && user?.shop_application_status ? 'Shop application' : item.label}</a>)}</div>
      <div className="landing-nav-actions">{user ? <>
        {user.role === 'SHOP_OWNER' && <a className="landing-button landing-button-shop" href={shopPath} onClick={(event) => { closeMenu(); navigate(event, shopPath) }}><Store aria-hidden="true" />Shop dashboard</a>}
      </> : <><a className="landing-login-link" href="/signin" onClick={(event) => { closeMenu(); navigate(event, '/signin') }}>Sign in</a><a className="landing-button landing-button-light" href="/signup" onClick={(event) => { closeMenu(); navigate(event, '/signup') }}>Get started <ArrowUpRight aria-hidden="true" /></a></>}</div>
    </nav>
    {user && <NotificationBell accessToken={accessToken} role={user.role} navigate={navigate} onSelectNotification={onSelectNotification} />}
    {user && <div className="landing-profile">
      <button className="landing-profile-trigger" type="button" aria-label="Open profile menu" aria-expanded={profileOpen} aria-haspopup="true" onClick={() => setProfileOpen((open) => !open)}>
        <span className="landing-profile-avatar">{user.picture ? <img src={user.picture} alt="" referrerPolicy="no-referrer" /> : initials || <UserRound aria-hidden="true" />}</span><span className="landing-profile-name">{(user.name || user.email).split(' ')[0]}</span><ChevronDown aria-hidden="true" />
      </button>
      {profileOpen && <div className="landing-profile-menu">
        {user.role === 'CUSTOMER' && <><a href="/dashboard" onClick={(event) => { closeMenu(); closeProfile(); navigate(event, '/dashboard') }}><CarFront aria-hidden="true" /> Customer dashboard</a><a href="/bookings" onClick={(event) => { closeMenu(); closeProfile(); navigate(event, '/bookings') }}><CalendarDays aria-hidden="true" /> My bookings</a><a href="/notifications" onClick={(event) => { closeMenu(); closeProfile(); navigate(event, '/notifications') }}><Bell aria-hidden="true" /> Notifications</a>{user.shop_application_status && <a href="/shop" onClick={(event) => { closeMenu(); closeProfile(); navigate(event, '/shop') }}><Store aria-hidden="true" /> Shop application</a>}</>}
        <a href="/account" onClick={(event) => { closeMenu(); closeProfile(); navigate(event, '/account') }}><UserRound aria-hidden="true" /> My profile</a>
        <button type="button" onClick={() => { closeMenu(); closeProfile(); onSwitchAccount?.() }}><ArrowLeftRight aria-hidden="true" /> Switch account</button>
        <button type="button" onClick={() => { closeMenu(); closeProfile(); onLogout() }}><LogOut aria-hidden="true" /> Sign out</button>
      </div>}
    </div>}
  </header>
}

function VehicleSearch({ onSearch }) {
  const [category, setCategory] = useState('')
  const [location, setLocation] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [error, setError] = useState('')

  function submit(event) {
    event.preventDefault()
    if (startDate && endDate && endDate < startDate) {
      setError('Return date must be on or after your pickup date.')
      return
    }
    setError('')
    onSearch({ category, location: location.trim(), startDate, endDate })
  }

  return <form className="hero-search" onSubmit={submit}>
    <div className="hero-search-fields">
      <label><span>Vehicle type</span><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All vehicles</option><option value="motorcycle">Motorcycles</option><option value="scooter">Scooters</option><option value="car">Cars</option><option value="suv">SUVs</option><option value="van">Vans</option><option value="other">Other</option></select></label>
      <label><span>Pickup location</span><span className="hero-search-input"><MapPin aria-hidden="true" /><input value={location} onChange={(event) => setLocation(event.target.value)} placeholder="City or rental shop" /></span></label>
      <label><span>Pickup date</span><input type="date" min={currentDate} value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label>
      <label><span>Return date</span><input type="date" min={startDate || currentDate} value={endDate} onChange={(event) => setEndDate(event.target.value)} /></label>
    </div>
    {error && <p className="hero-search-error" role="alert">{error}</p>}
    <button className="landing-button landing-button-primary" type="submit"><Search aria-hidden="true" />Search vehicles</button>
  </form>
}

const heroDemoSteps = [
  { number: '01', title: 'Explore vehicles', description: 'Compare available rides from approved rental shops.' },
  { number: '02', title: 'Choose your dates', description: 'Pick a vehicle and check availability for your trip.' },
  { number: '03', title: 'Send a request', description: "Track the rental shop's response from your account." },
]

function HeroBookingDemo() {
  const [activeStepIndex, setActiveStepIndex] = useState(0)
  const [hovered, setHovered] = useState(false)
  const reduceMotion = useReducedMotion()
  const activeStep = heroDemoSteps[activeStepIndex]

  useEffect(() => {
    if (hovered || reduceMotion) return undefined
    const timer = window.setTimeout(() => setActiveStepIndex((index) => (index + 1) % heroDemoSteps.length), 4000)
    return () => window.clearTimeout(timer)
  }, [activeStepIndex, hovered, reduceMotion])

  return <div className="hero-demo-panel" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
    <div className="hero-demo-intro"><span className="hero-demo-eyebrow">A SIMPLER WAY TO GET THERE</span><h2>From search to<br /><em>set for the road.</em></h2></div>
    <div className="hero-demo-current" role="group" aria-roledescription="slide" aria-label={`Step ${activeStep.number}: ${activeStep.title}`}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div className={`hero-demo-slide hero-demo-slide-text-only${activeStepIndex === 0 ? ' hero-demo-slide-featured' : ''}`} key={activeStep.number} initial={{ opacity: 0, x: reduceMotion ? 0 : 14 }} animate={{ opacity: 1, x: 0, transition: { duration: reduceMotion ? 0 : .35 } }} exit={{ opacity: 0, x: reduceMotion ? 0 : -10, transition: { duration: reduceMotion ? 0 : .2 } }}>
          <div className="hero-demo-step-copy"><motion.span className="hero-demo-step-number" initial={{ opacity: 0, y: reduceMotion ? 0 : 7 }} animate={{ opacity: 1, y: 0, transition: { delay: reduceMotion ? 0 : .05 } }}>{activeStep.number}</motion.span><div><motion.h3 initial={{ opacity: 0, y: reduceMotion ? 0 : 8 }} animate={{ opacity: 1, y: 0, transition: { delay: reduceMotion ? 0 : .1 } }}>{activeStep.title}</motion.h3><motion.p initial={{ opacity: 0, y: reduceMotion ? 0 : 8 }} animate={{ opacity: 1, y: 0, transition: { delay: reduceMotion ? 0 : .17 } }}>{activeStep.description}</motion.p></div></div>
        </motion.div>
      </AnimatePresence>
    </div>
    <div className="hero-demo-indicators" role="group" aria-label="Select a booking process step">{heroDemoSteps.map((step, index) => <button className={`hero-demo-indicator${index === activeStepIndex ? ' hero-demo-indicator-active' : ''}`} key={step.number} type="button" aria-label={`Show step ${step.number}: ${step.title}`} aria-pressed={index === activeStepIndex} aria-current={index === activeStepIndex ? 'step' : undefined} onClick={() => setActiveStepIndex(index)}><span className="hero-demo-indicator-dot" /></button>)}</div>
  </div>
}

function imageForCategory(vehicles, category) {
  const match = vehicles.find((vehicle) => vehicle.category?.toLowerCase() === category && vehicle.images?.length)
  return match?.images?.[0]?.image || ''
}

function CategoryFloatCards({ vehicles }) {
  return <div className="hero-category-cards" aria-label="Vehicle categories">
    {vehicleCategories.map(({ value, label, description, icon: Icon }, index) => {
      const image = imageForCategory(vehicles, value)
      return <motion.article className={`hero-category-card hero-category-card-${index + 1}`} key={value} initial="hidden" animate="visible" variants={reveal} transition={{ delay: .18 + index * .11, duration: .5 }}>
        <div className="hero-category-thumb">{image ? <img src={image} alt="" /> : <Icon aria-hidden="true" />}</div><div><h3>{label}</h3><p>{description}</p></div><ArrowUpRight aria-hidden="true" className="hero-category-arrow" />
      </motion.article>
    })}
  </div>
}

function HeroSection({ vehicles, loading, navigate }) {
  return <section id="home" className="landing-hero">
    <div className="landing-hero-inner">
      <motion.div className="landing-hero-copy" initial="hidden" animate="visible" variants={reveal} transition={{ duration: .55 }}>
        <span className="landing-hero-kicker"><span />Your journey, your choice</span>
        <h1>Find the <em>right ride</em><br />for what’s next.</h1>
        <p>Discover motorcycles, cars, and SUVs from trusted rental shops. Find the perfect vehicle for your next journey, whether it’s a city ride or a weekend escape.</p>
        <a className="hero-explore-button" href="/vehicles" onClick={(event) => navigate(event, '/vehicles')}>Explore vehicles <ArrowRight aria-hidden="true" /></a>
        <VehicleSearch onSearch={() => navigate(null, '/vehicles')} />
        <div className="landing-hero-trust"><span className="trust-icon-stack"><i><ShieldCheck aria-hidden="true" /></i><i><UsersRound aria-hidden="true" /></i><i><Check aria-hidden="true" /></i></span><span>Discover vehicles from trusted rental partners.</span></div>
      </motion.div>
      <div className="landing-hero-right">
        <div className="landing-hero-visual"><HeroBookingDemo /></div>
        <div className="landing-hero-stats" aria-label="RideShareX marketplace information">
          <Stat value={loading ? '—' : vehicles.length} label="Available vehicles" />
          <Stat value={loading ? '—' : new Set(vehicles.map((vehicle) => vehicle.shop?.id).filter(Boolean)).size} label="Rental partners" />
          <Stat value={loading ? '—' : new Set(vehicles.map((vehicle) => vehicle.category).filter(Boolean)).size} label="Vehicle categories" />
          <Stat value={<span className="stat-word">Online</span>} label="Booking requests" />
        </div>
      </div>
    </div>
  </section>
}

function Stat({ value, label }) {
  return <div className="landing-stat"><strong>{value}</strong><span>{label}</span></div>
}

function CategoryStoryCard({ category, vehicles }) {
  const image = imageForCategory(vehicles, category.value) || vehicles.find((vehicle) => vehicle.images?.[0]?.image)?.images?.[0]?.image
  const Icon = category.icon
  return <a className="category-story-card" href="#featured" onClick={(event) => { event.preventDefault(); document.querySelector('#featured')?.scrollIntoView({ behavior: 'smooth' }) }}>
    {image ? <img src={image} alt="" loading="lazy" /> : <div className="category-story-placeholder"><Icon aria-hidden="true" /></div>}
    <span className="category-story-shade" />
    <span className="category-story-icon"><Icon aria-hidden="true" /></span>
    <span className="category-story-copy"><strong>{category.label}</strong><small>{category.description}</small></span>
  </a>
}

function WhyRideShareX({ vehicles }) {
  return <section id="about" className="landing-section landing-about-section">
    <div className="about-copy"><span className="landing-eyebrow">Why RideShareX</span><h2>Your Journey,<br /><em>Your Choice.</em></h2><p>We make vehicle rentals simple, convenient, and accessible. Discover the right vehicle for every journey and connect with trusted rental partners.</p>
      <div className="about-actions"><a className="landing-button landing-button-primary" href="/vehicles">Explore vehicles <ArrowRight aria-hidden="true" /></a><a className="landing-text-link" href="#how-it-works">Learn more <ArrowDown aria-hidden="true" /></a></div>
      <div className="about-trust-line"><ShieldCheck aria-hidden="true" /><span>Browse available listings from approved rental shops.</span></div>
    </div>
    <div className="category-story-grid">{vehicleCategories.map((category) => <CategoryStoryCard key={category.value} category={category} vehicles={vehicles} />)}</div>
  </section>
}

function PartnerStrip({ partners }) {
  if (!partners.length) return null
  return <section className="partner-strip" aria-label="Rental partners"><span className="partner-strip-title">Our rental partners</span><div>{partners.slice(0, 5).map((partner) => <span className="partner-name" key={partner.id}><span aria-hidden="true">✳</span>{partner.name}</span>)}</div></section>
}

function HowItWorks() {
  const steps = [
    { icon: Search, title: 'Explore vehicles', text: 'Compare available rides from approved rental shops.' },
    { icon: CalendarDays, title: 'Choose your dates', text: 'Pick a vehicle and check availability for your trip.' },
    { icon: Check, title: 'Send a request', text: 'Track the rental shop’s response from your account.' },
  ]
  return <section id="how-it-works" className="landing-how-section"><div className="how-section-inner"><div className="how-section-heading"><span className="landing-eyebrow">A simpler way to get there</span><h2>From search to<br /><em>set for the road.</em></h2><p>Find a vehicle, send a booking request, and follow updates in one place.</p></div><div className="how-steps">{steps.map(({ icon: Icon, title, text }, index) => <motion.article className="how-step" key={title} variants={reveal} initial="hidden" whileInView="visible" viewport={{ once: true, amount: .3 }} transition={{ delay: index * .08 }}><span className="how-step-number">0{index + 1}</span><span className="how-step-icon"><Icon aria-hidden="true" /></span><h3>{title}</h3><p>{text}</p></motion.article>)}</div></div></section>
}

function LandingFooter({ navigate, user }) {
  const pageUrl = typeof window === 'undefined' ? '' : encodeURIComponent(window.location.href)
  const shareText = encodeURIComponent('Find your next ride with RideShareX.')
  return <footer className="landing-footer">
    <div className="landing-footer-main">
      <div className="landing-footer-brand-block"><Brand navigate={navigate} /><p>Making every journey easier with convenient vehicle rentals and trusted rental partners.</p></div>
      <div className="landing-footer-column"><h3>Explore</h3><a href="#home">Home</a><a href="/vehicles">Vehicles</a><a href="/vehicles">Vehicle categories</a><a href="#how-it-works">How it works</a></div>
      {(!user || user.is_staff || user.role === 'SHOP_OWNER' || user.shop_application_status) && <div className="landing-footer-column"><h3>Partners</h3>{!user ? <><a href="/shop">Become a partner</a><a href="/signin">Rental shop login</a></> : user.is_staff ? <a href="/shop/admin">Review applications</a> : user.role === 'SHOP_OWNER' ? <a href="/shop">Shop dashboard</a> : <a href="/shop">Shop application</a>}</div>}
      <div className="landing-footer-column"><h3>Support</h3><a href="mailto:hello@ridesharex.com">Contact us</a><a href="mailto:hello@ridesharex.com?subject=RideShareX%20support">Ask a question</a></div>
      <div className="landing-footer-social"><h3>Share RideShareX</h3><div><a href={`https://www.facebook.com/sharer/sharer.php?u=${pageUrl}`} target="_blank" rel="noreferrer" aria-label="Share on Facebook"><UsersRound aria-hidden="true" /></a><a href={`https://twitter.com/intent/tweet?url=${pageUrl}&text=${shareText}`} target="_blank" rel="noreferrer" aria-label="Share on X"><ArrowUpRight aria-hidden="true" /></a><a href={`mailto:?subject=RideShareX&body=${shareText}%20${pageUrl}`} aria-label="Share by email"><Mail aria-hidden="true" /></a></div></div>
    </div>
    <div className="landing-footer-bottom"><span>© {currentYear} RideShareX</span><span>Find the right ride for what’s next.</span></div>
  </footer>
}

export default function LandingPage({ user = null, accessToken, onLogout, onSwitchAccount, navigate }) {
  const [vehicles, setVehicles] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    fetch('/api/vehicles/')
      .then(async (response) => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.detail || 'Available vehicles could not be loaded.')
        return Array.isArray(data) ? data : data.results || []
      })
      .then((data) => { if (active) setVehicles(data) })
      .catch(() => { if (active) setVehicles([]) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const partners = useMemo(() => [...new Map(vehicles.filter((vehicle) => vehicle.shop?.id).map((vehicle) => [vehicle.shop.id, { id: vehicle.shop.id, name: vehicle.shop.shop_name }])).values()], [vehicles])

  return <MotionConfig reducedMotion="user"><main className="landing-page">
    <LandingNavigation user={user} accessToken={accessToken} onLogout={onLogout} onSwitchAccount={onSwitchAccount} navigate={navigate} />
    <HeroSection vehicles={vehicles} loading={loading} navigate={navigate} />
    <WhyRideShareX vehicles={vehicles} />
    <PartnerStrip partners={partners} />
    <HowItWorks />
    <LandingFooter navigate={navigate} user={user} />
  </main></MotionConfig>
}
