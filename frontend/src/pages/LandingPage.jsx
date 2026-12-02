import { useState } from 'react'
import { MotionConfig, motion } from 'framer-motion'
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Bell,
  CalendarDays,
  CarFront,
  ChevronDown,
  Fuel,
  House,
  LogOut,
  Mail,
  MapPin,
  Menu,
  Share2,
  Settings2,
  ShieldCheck,
  Store,
  UsersRound,
  UserRound,
  X,
} from 'lucide-react'
import heroImage from '../assets/login_page_hero.webp'
import NotificationBell from '../components/NotificationBell.jsx'
import './LandingPage.css'

const currentYear = new Date().getFullYear()

const navigation = [
  { label: 'Home', href: '#home', icon: House },
  { label: 'Browse Vehicles', href: '/vehicles', icon: CarFront },
]

const vehicles = [
  {
    name: 'City Sedan',
    category: 'Comfort',
    location: 'Brooklyn, New York',
    rate: '$48',
    seats: '5 seats',
    transmission: 'Automatic',
    fuel: 'Hybrid',
    image: 'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?auto=format&fit=crop&w=1000&q=85',
    alt: 'Dark blue performance sedan parked outdoors',
  },
  {
    name: 'Electric Touring',
    category: 'Electric',
    location: 'Queens, New York',
    rate: '$72',
    seats: '5 seats',
    transmission: 'Automatic',
    fuel: 'Electric',
    image: 'https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?auto=format&fit=crop&w=1000&q=85',
    alt: 'Modern vehicle ready for a city drive',
  },
  {
    name: 'Weekend Coupe',
    category: 'Premium',
    location: 'Jersey City, New Jersey',
    rate: '$96',
    seats: '4 seats',
    transmission: 'Automatic',
    fuel: 'Gasoline',
    image: 'https://images.unsplash.com/photo-1552519507-da3b142c6e3d?auto=format&fit=crop&w=1000&q=85',
    alt: 'Red sports coupe on a mountain road',
  },
]

const steps = [
  {
    number: '01',
    title: 'Create your profile',
    description: 'Set up your RideShareX account with email verification or Google sign-in.',
    icon: <UsersRound aria-hidden="true" />,
  },
  {
    number: '02',
    title: 'Explore the fleet',
    description: 'Compare vehicle types and example details to find a ride that suits your plans.',
    icon: <CarFront aria-hidden="true" />,
  },
  {
    number: '03',
    title: 'Plan your next trip',
    description: 'Review the vehicle information and connect with the owner as the marketplace grows.',
    icon: <ArrowUpRight aria-hidden="true" />,
  },
]

const benefits = [
  {
    number: '01',
    title: 'Choice for the journey',
    text: 'From practical city cars to weekend-ready rides, explore options for different kinds of travel.',
    icon: <CarFront aria-hidden="true" />,
  },
  {
    number: '02',
    title: 'Identity-aware accounts',
    text: 'Email verification and verified Google sign-in help people create accounts with confidence.',
    icon: <ShieldCheck aria-hidden="true" />,
  },
  {
    number: '03',
    title: 'A simpler starting point',
    text: 'Keep your profile and trip discovery in one place, with clear vehicle details to compare.',
    icon: <BadgeCheck aria-hidden="true" />,
  },
]

const testimonials = [
  {
    quote: 'Finding a car that fits the weekend plan felt straightforward. I knew what I wanted before I reached out.',
    name: 'Jordan M.',
    detail: 'Weekend traveler',
    initials: 'JM',
  },
  {
    quote: 'I like having a few different vehicle styles to compare instead of starting my search from scratch.',
    name: 'Taylor R.',
    detail: 'City driver',
    initials: 'TR',
  },
]

const reveal = {
  hidden: { opacity: 0, y: 22 },
  visible: { opacity: 1, y: 0 },
}

function Brand({ inverse = false, navigate }) {
  return (
    <a className={`landing-brand${inverse ? ' landing-brand-inverse' : ''}`} href="/" aria-label="RideShareX home" onClick={(event) => navigate?.(event, '/')}>
      <span className="landing-brand-mark"><CarFront aria-hidden="true" /></span>
      <span>RideShare<span className="landing-brand-accent">X</span></span>
    </a>
  )
}

export function LandingNavigation({ user, accessToken, onLogout, navigate, onSelectNotification }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [activeHref, setActiveHref] = useState(window.location.pathname === '/' ? window.location.hash || '#home' : window.location.pathname.startsWith('/vehicles') ? '/vehicles' : '')
  const closeMenu = () => setMenuOpen(false)
  const closeProfile = () => setProfileOpen(false)
  const initials = (user?.name || user?.email || '?')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
  const shopPath = user?.is_staff ? '/shop/admin' : '/shop'
  const shopActionLabel = user?.is_staff
    ? 'Review applications'
    : user?.role === 'SHOP_OWNER'
      ? 'Shop dashboard'
      : 'Become a rental shop'

  return (
    <header className="landing-header">
      <Brand inverse navigate={navigate} />
      <button
        className="landing-menu-toggle"
        type="button"
        aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
        aria-expanded={menuOpen}
        aria-controls="landing-navigation"
        onClick={() => setMenuOpen((open) => !open)}
      >
        {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
      </button>
      <nav id="landing-navigation" className={`landing-navigation${menuOpen ? ' landing-navigation-open' : ''}`} aria-label="Main navigation">
        <div className="landing-nav-links">
          {navigation.map((item) => (
            <a key={item.href} className={activeHref === item.href ? 'landing-nav-link-active' : ''} href={item.href.startsWith('#') && window.location.pathname !== '/' ? '/' : item.href} aria-current={activeHref === item.href ? 'page' : undefined} onClick={(event) => { setActiveHref(item.href); closeMenu(); if (item.href.startsWith('/') || window.location.pathname !== '/') navigate(event, item.href.startsWith('#') ? '/' : item.href) }}>
              <item.icon aria-hidden="true" />{item.label}
            </a>
          ))}
        </div>
        <div className="landing-nav-actions">
          {user ? (
            <>
              <a className="landing-button landing-button-shop" href={shopPath} onClick={(event) => { closeMenu(); navigate(event, shopPath) }}><Store aria-hidden="true" />{shopActionLabel}</a>
              <div className="landing-profile">
                <button className="landing-profile-trigger" type="button" aria-label="Open profile menu" aria-expanded={profileOpen} aria-haspopup="true" onClick={() => setProfileOpen((open) => !open)}>
                  <span className="landing-profile-avatar">{user.picture ? <img src={user.picture} alt="" referrerPolicy="no-referrer" /> : initials || <UserRound aria-hidden="true" />}</span>
                  <span className="landing-profile-name">{(user.name || user.email).split(' ')[0]}</span>
                  <ChevronDown aria-hidden="true" />
                </button>
                {profileOpen && <div className="landing-profile-menu">
                  {user.role === 'CUSTOMER' && <><a href="/dashboard" onClick={(event) => { closeMenu(); closeProfile(); navigate(event, '/dashboard') }}><CarFront aria-hidden="true" /> Customer dashboard</a><a href="/bookings" onClick={(event) => { closeMenu(); closeProfile(); navigate(event, '/bookings') }}><CalendarDays aria-hidden="true" /> My bookings</a><a href="/notifications" onClick={(event) => { closeMenu(); closeProfile(); navigate(event, '/notifications') }}><Bell aria-hidden="true" /> Notifications</a></>}
                  <a href="/account" onClick={(event) => { closeMenu(); closeProfile(); navigate(event, '/account') }}><UserRound aria-hidden="true" /> My profile</a>
                  <button type="button" onClick={() => { closeMenu(); closeProfile(); onLogout() }}><LogOut aria-hidden="true" /> Sign out</button>
                </div>}
              </div>
            </>
          ) : <>
            <a className="landing-login-link" href="/signin" onClick={closeMenu}>Log in</a>
            <a className="landing-button landing-button-light" href="/signup" onClick={closeMenu}>
              Get started <ArrowUpRight aria-hidden="true" />
            </a>
          </>}
        </div>
      </nav>
      {user && <NotificationBell accessToken={accessToken} role={user.role} navigate={navigate} onSelectNotification={onSelectNotification} />}
    </header>
  )
}

function SectionHeading({ eyebrow, title, description, light = false }) {
  return (
    <div className={`landing-section-heading${light ? ' landing-section-heading-light' : ''}`}>
      <span className="landing-eyebrow">{eyebrow}</span>
      <h2>{title}</h2>
      {description && <p>{description}</p>}
    </div>
  )
}

function VehicleCard({ vehicle, index }) {
  const [imageReady, setImageReady] = useState(false)
  const [imageFailed, setImageFailed] = useState(false)

  return (
    <motion.article
      className="vehicle-card"
      variants={reveal}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.48, delay: index * 0.08 }}
      whileHover={{ y: -4 }}
    >
      <div className={`vehicle-card-image${imageReady ? ' vehicle-card-image-ready' : ''}`}>
        {!imageReady && <div className="vehicle-image-skeleton" aria-hidden="true" />}
        <img
          src={imageFailed ? heroImage : vehicle.image}
          alt={vehicle.alt}
          loading="lazy"
          decoding="async"
          onLoad={() => setImageReady(true)}
          onError={() => {
            if (!imageFailed) {
              setImageFailed(true)
              return
            }
            setImageReady(true)
          }}
        />
        <span className="vehicle-category">{vehicle.category}</span>
        <span className="vehicle-sample-label">Sample</span>
      </div>
      <div className="vehicle-card-body">
        <div className="vehicle-card-title-row">
          <div>
            <h3>{vehicle.name}</h3>
            <p className="vehicle-location"><MapPin aria-hidden="true" /> {vehicle.location}</p>
          </div>
          <p className="vehicle-rate"><strong>{vehicle.rate}</strong><span> / day</span></p>
        </div>
        <div className="vehicle-specs" aria-label="Vehicle details">
          <span><UsersRound aria-hidden="true" /> {vehicle.seats}</span>
          <span><Settings2 aria-hidden="true" /> {vehicle.transmission}</span>
          <span><Fuel aria-hidden="true" /> {vehicle.fuel}</span>
        </div>
      </div>
    </motion.article>
  )
}

function StepCard({ step }) {
  return (
    <motion.article
      className="step-card"
      variants={reveal}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.3 }}
      transition={{ duration: 0.5, delay: Number(step.number) * 0.06 }}
    >
      <div className="step-card-top"><span>{step.number}</span><span className="step-icon">{step.icon}</span></div>
      <h3>{step.title}</h3>
      <p>{step.description}</p>
    </motion.article>
  )
}

function LandingFooter() {
  const pageUrl = typeof window === 'undefined' ? '' : encodeURIComponent(window.location.href)
  const shareText = encodeURIComponent('Discover RideShareX, a new way to explore your next ride.')

  return (
    <footer id="contact" className="landing-footer">
      <div className="landing-footer-main">
        <div className="landing-footer-brand-block">
          <Brand />
          <p>More ways to move, made for the journeys ahead.</p>
        </div>
        <div className="landing-footer-links">
          <div>
            <h3>Explore</h3>
            <a href="#fleet">Explore rides</a>
            <a href="#how-it-works">How it works</a>
            <a href="#why-ridesharex">About us</a>
          </div>
          <div>
            <h3>Account</h3>
            <a href="/signin">Log in</a>
            <a href="/signup">Get started</a>
            <a href="mailto:hello@ridesharex.com">Contact RideShareX</a>
          </div>
        </div>
        <div className="landing-footer-social">
          <h3>Share the journey</h3>
          <div>
            <a href={`https://www.facebook.com/sharer/sharer.php?u=${pageUrl}`} target="_blank" rel="noreferrer" aria-label="Share RideShareX on Facebook"><Share2 aria-hidden="true" /></a>
            <a href={`https://twitter.com/intent/tweet?url=${pageUrl}&text=${shareText}`} target="_blank" rel="noreferrer" aria-label="Share RideShareX on X"><ArrowUpRight aria-hidden="true" /></a>
            <a href={`mailto:?subject=${encodeURIComponent('RideShareX')}&body=${shareText}%20${pageUrl}`} aria-label="Share RideShareX by email"><Mail aria-hidden="true" /></a>
          </div>
        </div>
      </div>
      <div className="landing-footer-bottom">
        <span>© {currentYear} RideShareX</span>
        <span>Built for the road ahead.</span>
      </div>
    </footer>
  )
}

export default function LandingPage({ user = null, accessToken, onLogout, navigate }) {
  return (
    <MotionConfig reducedMotion="user">
      <main className="landing-page">
        <section id="home" className="landing-hero">
          <img className="landing-hero-image" src={heroImage} alt="A car and scooter on a scenic city road at sunset" fetchPriority="high" />
          <div className="landing-hero-overlay" aria-hidden="true" />
          <LandingNavigation user={user} accessToken={accessToken} onLogout={onLogout} navigate={navigate} />
          <div className="landing-hero-content">
            <motion.div initial="hidden" animate="visible" variants={reveal} transition={{ duration: 0.55 }}>
              <span className="landing-hero-kicker"><span /> A better way to share the road</span>
              <h1>Your next ride.<br /><em>Your kind of journey.</em></h1>
              <p>Explore a sample fleet of cars and scooters shared by local owners. Find a ride that fits your plans and your pace.</p>
              <div className="landing-hero-actions">
                <a className="landing-button landing-button-accent" href="#fleet">Explore rides <ArrowRight aria-hidden="true" /></a>
                <a className="landing-button landing-button-outline" href="#how-it-works">How it works <ArrowDown aria-hidden="true" /></a>
              </div>
            </motion.div>
          </div>
          <a className="landing-scroll-cue" href="#fleet"><span>Scroll to explore</span><ArrowDown aria-hidden="true" /></a>
        </section>

        <section id="fleet" className="landing-section landing-fleet-section">
          <div className="landing-section-topline"><span>THE SAMPLE FLEET</span><span>01 — 03</span></div>
          <div className="landing-fleet-heading">
            <SectionHeading
              eyebrow="A RIDE FOR EVERY KIND OF DAY"
              title={<>Find the right fit<br />for the road ahead.</>}
              description="A few example listings to help you picture the RideShareX experience. Vehicle information and availability are samples for now."
            />
            <a className="landing-text-link" href="/vehicles" onClick={(event) => navigate(event, '/vehicles')}>Browse available vehicles <ArrowUpRight aria-hidden="true" /></a>
          </div>
          <div className="vehicle-grid">
            {vehicles.map((vehicle, index) => <VehicleCard key={vehicle.name} vehicle={vehicle} index={index} />)}
          </div>
        </section>

        <section id="how-it-works" className="landing-section landing-steps-section">
          <div className="landing-section-topline"><span>THE PROCESS</span><span>02 — 03</span></div>
          <SectionHeading
            eyebrow="THREE SIMPLE STEPS"
            title="Make the next trip yours."
            description="Start with a profile, explore the options, and choose a ride that feels right for your plans."
          />
          <div className="steps-grid">
            {steps.map((step) => <StepCard key={step.number} step={step} />)}
          </div>
        </section>

        <section id="why-ridesharex" className="landing-benefits-section">
          <div className="landing-benefits-inner">
            <div className="landing-benefits-intro">
              <span className="landing-eyebrow">WHY RIDESHAREX</span>
              <h2>Less searching.<br /><span>More going.</span></h2>
              <p>RideShareX brings a range of local vehicle options into one clear place, so the first step of your journey feels easier.</p>
              <a className="landing-button landing-button-accent" href="/signup">Get started <ArrowRight aria-hidden="true" /></a>
            </div>
            <div className="benefit-list">
              {benefits.map((benefit) => (
                <motion.article className="benefit-row" key={benefit.number} variants={reveal} initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.4 }} transition={{ duration: 0.45 }}>
                  <span className="benefit-number">{benefit.number}</span>
                  <span className="benefit-icon">{benefit.icon}</span>
                  <div><h3>{benefit.title}</h3><p>{benefit.text}</p></div>
                  <ArrowUpRight className="benefit-arrow" aria-hidden="true" />
                </motion.article>
              ))}
            </div>
          </div>
        </section>

        <section className="landing-testimonials-section">
          <div className="landing-section-topline"><span>COMMUNITY NOTES</span><span>03 — 03</span></div>
          <div className="landing-testimonials-heading">
            <SectionHeading
              eyebrow="SAMPLE CUSTOMER REVIEWS"
              title="Good trips start with a good fit."
              description="These illustrative quotes show how community feedback could appear as RideShareX grows."
            />
            <span className="testimonial-sample-note">Illustrative content</span>
          </div>
          <div className="testimonial-grid">
            {testimonials.map((testimonial, index) => (
              <motion.figure className="testimonial" key={testimonial.initials} variants={reveal} initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.3 }} transition={{ duration: 0.45, delay: index * 0.1 }}>
                <div className="testimonial-stars" aria-label="Five out of five stars">★★★★★</div>
                <blockquote>“{testimonial.quote}”</blockquote>
                <figcaption><span className="testimonial-avatar">{testimonial.initials}</span><span><strong>{testimonial.name}</strong><small>{testimonial.detail} · sample review</small></span></figcaption>
              </motion.figure>
            ))}
          </div>
        </section>

        <section className="landing-cta-section">
          <div className="landing-cta-orbit" aria-hidden="true"><span /><span /><span /></div>
          <div className="landing-cta-copy">
            <span className="landing-eyebrow">READY WHEN YOU ARE</span>
            <h2>Your next story<br />starts with a ride.</h2>
            <p>Create a profile and explore the RideShareX sample fleet.</p>
          </div>
          <a className="landing-button landing-button-dark" href="/signup">Get started <ArrowUpRight aria-hidden="true" /></a>
        </section>

        <LandingFooter />
      </main>
    </MotionConfig>
  )
}
