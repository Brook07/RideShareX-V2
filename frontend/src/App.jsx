import { useCallback, useEffect, useRef, useState } from 'react'
import { GoogleLogin, GoogleOAuthProvider } from '@react-oauth/google'
import { CarFront, Store } from 'lucide-react'
import LandingPage from './pages/LandingPage.jsx'
import ShopPortal from './pages/ShopPortal.jsx'
import VehicleMarketplace from './pages/VehicleMarketplace.jsx'
import CustomerHub from './pages/CustomerHub.jsx'
import './App.css'

const routes = { signIn: '/signin', signUp: '/signup', forgotPassword: '/forgot-password' }
const accountRoute = '/account'
const shopRoute = '/shop'
const adminShopRoute = '/shop/admin'
const vehicleListRoute = '/vehicles'
const copyrightYear = new Date().getFullYear()
const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || ''

async function authRequest(path, options = {}) {
  const response = await fetch(`/api/auth/${path}`, {
    credentials: 'include',
    ...options,
  })
  let data = {}
  if (response.status !== 204) {
    try {
      data = await response.json()
    } catch {
      data = {}
    }
  }
  if (!response.ok) {
    const message = data.detail || Object.values(data).flat().find((value) => typeof value === 'string')
    const error = new Error(message || 'Authentication failed. Please try again.')
    error.retryAfter = Number(response.headers.get('Retry-After') || data.retry_after || 0)
    error.fieldErrors = data
    throw error
  }
  return data
}

function BrandMark({ inverse = false }) {
  return (
    <a className={`brand${inverse ? ' brand-inverse' : ''}`} href={routes.signUp} aria-label="RideShareX home">
      <span className="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 38 38" fill="none">
          <path d="M5 25.5 9.3 14c.7-1.8 2.1-2.8 4-2.8h11.4c1.9 0 3.3 1 4 2.8L33 25.5v4.2H5v-4.2Z" stroke="currentColor" strokeWidth="1.7" />
          <path d="M9 21h20M12.5 15.5l-2 5.5m15-5.5 2 5.5M10.5 29.7v2m17-2v2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          <circle cx="11" cy="25.5" r="1.2" fill="currentColor" /><circle cx="27" cy="25.5" r="1.2" fill="currentColor" />
        </svg>
      </span>
      <span className="brand-name">RideShare<span>X</span></span>
    </a>
  )
}

function FieldIcon({ name }) {
  const paths = {
    person: <><circle cx="12" cy="8" r="3.3" /><path d="M5 20c.5-3.3 3.2-5 7-5s6.5 1.7 7 5" /></>,
    mail: <><rect x="3.5" y="5" width="17" height="14" rx="2" /><path d="m4.5 7 7.5 6 7.5-6" /></>,
    lock: <><rect x="4.5" y="10" width="15" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" /></>,
  }
  return <svg className="field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function AuthInput({ id, label, icon, type = 'text', value, onChange, onBlur, autoComplete, error, helper, placeholder, trailing }) {
  return (
    <div className={`field${error ? ' field-invalid' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <div className="input-wrap">
        <FieldIcon name={icon} />
        <input id={id} name={id} type={type} value={value} onChange={onChange} onBlur={onBlur} autoComplete={autoComplete} placeholder={placeholder} aria-invalid={Boolean(error)} aria-describedby={[helper && `${id}-helper`, error && `${id}-error`].filter(Boolean).join(' ') || undefined} />
        {trailing}
      </div>
      {helper && <span className="field-helper" id={`${id}-helper`}>{helper}</span>}
      {error && <span className="field-error" id={`${id}-error`}>{error}</span>}
    </div>
  )
}

function GoogleAuthControl({ configured, registrationType = 'CUSTOMER', onAuthenticated, onVerificationRequired, onError }) {
  const [isSubmitting, setIsSubmitting] = useState(false)
  const requestActive = useRef(false)
  if (!configured) {
    return <p className="google-unavailable" role="status">Set VITE_GOOGLE_CLIENT_ID to enable Google sign-in.</p>
  }
  return <div className="google-login">
    <GoogleLogin
      text="continue_with"
      shape="rectangular"
      width="400"
      onSuccess={async ({ credential }) => {
        if (requestActive.current) return
        if (!credential) {
          onError('Google did not return a sign-in credential.')
          return
        }
        requestActive.current = true
        setIsSubmitting(true)
        try {
          const data = await authRequest('google/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ credential, registration_type: registrationType || 'CUSTOMER' }),
          })
          if (data.verification_required) onVerificationRequired(data)
          else onAuthenticated(data)
        } catch (error) {
          onError(error.message)
        } finally {
          requestActive.current = false
          setIsSubmitting(false)
        }
      }}
      onError={() => { if (!requestActive.current) onError('Google sign-in failed. Please try again.') }}
    />
    {isSubmitting && <p className="auth-action-status" role="status"><span className="button-spinner" aria-hidden="true" /> Signing in with Google…</p>}
  </div>
}

function AuthLayout({ children }) {
  return (
    <main className="auth-shell">
      <section className="auth-side">
        <header className="auth-header"><BrandMark /><span className="header-note">A better way to get there</span></header>
        <div className="form-stage">{children}</div>
        <footer className="auth-footer">© {copyrightYear} RideShareX. All rights reserved.</footer>
      </section>
      <aside className="motion-side" aria-label="About RideShareX">
        <svg className="route-art" viewBox="0 0 780 900" fill="none" aria-hidden="true">
          <path className="route-outline" d="M590 -40C438 92 715 190 516 332S660 550 464 690 451 842 310 950" />
          <path className="route-road" d="M590 -40C438 92 715 190 516 332S660 550 464 690 451 842 310 950" />
          <path className="route-center" d="M590 -40C438 92 715 190 516 332S660 550 464 690 451 842 310 950" />
          <circle className="route-stop" cx="590" cy="-12" r="13" />
          <circle className="route-stop route-stop-end" cx="310" cy="930" r="13" />
        </svg>
        <div className="panel-brand"><BrandMark inverse /></div>
        <div className="motion-content">
          <span className="motion-kicker">YOUR JOURNEY, YOUR CHOICE</span>
          <h2>The right ride<br />for <span>what's next.</span></h2>
          <p>Find a vehicle that fits the way you want to travel, from a quick city trip to a longer escape.</p>
          <ul className="trust-points">
            <li><span aria-hidden="true">✓</span> Verified community</li>
            <li><span aria-hidden="true">✓</span> Simple, secure bookings</li>
          </ul>
        </div>
      </aside>
    </main>
  )
}

function PasswordToggle({ visible, onToggle, id }) {
  return <button className="password-toggle" type="button" onClick={onToggle} aria-label={visible ? 'Hide password' : 'Show password'} aria-controls={id}>{visible ? 'Hide' : 'Show'}</button>
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
}

function getPasswordChecks(password) {
  return [
    { label: 'At least 8 characters', valid: password.length >= 8 },
    { label: 'One uppercase letter', valid: /[A-Z]/.test(password) },
    { label: 'One number', valid: /\d/.test(password) },
  ]
}

function PasswordGuidance({ password }) {
  const checks = getPasswordChecks(password)
  const score = checks.filter((check) => check.valid).length
  const strength = password.length === 0 ? '' : score === 3 ? 'Strong' : score > 0 ? 'In progress' : 'Needs work'
  return (
    <div className="password-guidance" aria-live="polite">
      <div className="strength-heading"><span>Password strength</span><span>{strength}</span></div>
      <div className="strength-track" aria-hidden="true"><span className={`strength-fill strength-${score}`} /></div>
      <ul className="password-checks">
        {checks.map((check) => <li className={check.valid ? 'check-valid' : ''} key={check.label}>{check.label}</li>)}
      </ul>
    </div>
  )
}

function SignUp({ navigate, onAuthenticated, onVerificationRequired, googleConfigured }) {
  const [values, setValues] = useState({ name: '', email: '', password: '', confirm: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [terms, setTerms] = useState(false)
  const [registrationType, setRegistrationType] = useState('')
  const [errors, setErrors] = useState({})
  const [touched, setTouched] = useState({})
  const [notice, setNotice] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const passwordChecks = getPasswordChecks(values.password)
  const validForm = values.name.trim() && isValidEmail(values.email) && passwordChecks.every((check) => check.valid) && values.password === values.confirm && terms

  function validateField(key, nextValues = values) {
    if (key === 'name') return nextValues.name.trim() ? '' : 'Enter your full name.'
    if (key === 'email') return isValidEmail(nextValues.email) ? '' : 'Enter a valid email address.'
    if (key === 'password') return getPasswordChecks(nextValues.password).every((check) => check.valid) ? '' : 'Meet all password requirements.'
    if (key === 'confirm') return nextValues.confirm && nextValues.password === nextValues.confirm ? '' : 'Passwords do not match.'
    return ''
  }

  function update(key) {
    return (event) => {
      const nextValues = { ...values, [key]: event.target.value }
      setValues(nextValues)
      setNotice('')
      if (touched[key] || event.target.value) setErrors((current) => ({ ...current, [key]: validateField(key, nextValues) }))
      if (key === 'password' && touched.confirm) setErrors((current) => ({ ...current, confirm: validateField('confirm', nextValues) }))
    }
  }

  function touch(key) {
    setTouched((current) => ({ ...current, [key]: true }))
    setErrors((current) => ({ ...current, [key]: validateField(key) }))
  }

  async function submit(event) {
    event.preventDefault()
    const next = Object.fromEntries(['name', 'email', 'password', 'confirm'].map((key) => [key, validateField(key)]).filter(([, error]) => error))
    if (!registrationType) next.registrationType = 'Choose how you would like to use RideShareX.'
    if (!terms) next.terms = 'Please accept the terms to continue.'
    setErrors(next)
    setTouched({ name: true, email: true, password: true, confirm: true })
    if (Object.keys(next).length) return
    setIsSubmitting(true)
    setNotice('')
    try {
      const data = await authRequest('register/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: values.name.trim(), email: values.email.trim(), password: values.password, registration_type: registrationType }),
      })
      if (data.verification_required) onVerificationRequired(data)
      else onAuthenticated(data, registrationType)
    } catch (error) {
      const fieldErrors = Object.fromEntries(['name', 'email', 'password'].flatMap((field) => {
        const messages = error.fieldErrors?.[field]
        return messages ? [[field, Array.isArray(messages) ? messages.join(' ' ) : messages]] : []
      }))
      if (Object.keys(fieldErrors).length) {
        setErrors((current) => ({ ...current, ...fieldErrors, ...(error.fieldErrors?.registration_type ? { registrationType: error.fieldErrors.registration_type.join(' ') } : {}) }))
        setNotice('')
      } else if (error.fieldErrors?.registration_type) {
        setErrors((current) => ({ ...current, registrationType: error.fieldErrors.registration_type.join(' ') }))
        setNotice('')
      } else {
        setNotice(error.message)
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return <AuthLayout><div className="auth-card">
    <div className="eyebrow"><span /> YOUR NEXT CHAPTER STARTS HERE</div>
    <h1>Create your account</h1><p className="intro">Join RideShareX and discover a better way to travel.</p>
    <form onSubmit={submit} noValidate>
      <div className="form-fields">
        <AuthInput id="signup-name" label="Full name" icon="person" value={values.name} onChange={update('name')} onBlur={() => touch('name')} autoComplete="name" placeholder="e.g. Alex Morgan" error={errors.name} />
        <AuthInput id="signup-email" label="Email address" icon="mail" type="email" value={values.email} onChange={update('email')} onBlur={() => touch('email')} autoComplete="email" placeholder="you@example.com" helper="Use an email you can access." error={errors.email} />
        <div className="password-field">
          <AuthInput id="signup-password" label="Password" icon="lock" type={showPassword ? 'text' : 'password'} value={values.password} onChange={update('password')} onBlur={() => touch('password')} autoComplete="new-password" placeholder="Create a strong password" error={errors.password} trailing={<PasswordToggle id="signup-password" visible={showPassword} onToggle={() => setShowPassword((visible) => !visible)} />} />
          <PasswordGuidance password={values.password} />
        </div>
        <AuthInput id="signup-confirm" label="Confirm password" icon="lock" type={showConfirm ? 'text' : 'password'} value={values.confirm} onChange={update('confirm')} onBlur={() => touch('confirm')} autoComplete="new-password" placeholder="Re-enter your password" error={errors.confirm} trailing={<PasswordToggle id="signup-confirm" visible={showConfirm} onToggle={() => setShowConfirm((visible) => !visible)} />} />
      </div>
      <fieldset className="registration-type-picker">
        <legend>How would you like to use RideShareX?</legend>
        <div className="registration-type-options">
          <button className={`registration-type-card${registrationType === 'CUSTOMER' ? ' is-selected' : ''}`} type="button" aria-pressed={registrationType === 'CUSTOMER'} onClick={() => { setRegistrationType('CUSTOMER'); setErrors((current) => ({ ...current, registrationType: '' })) }}>
            <CarFront aria-hidden="true" /><span><strong>I'm a Customer</strong><small>Explore vehicles and manage your bookings.</small></span>
          </button>
          <button className={`registration-type-card${registrationType === 'RENTAL_SHOP' ? ' is-selected' : ''}`} type="button" aria-pressed={registrationType === 'RENTAL_SHOP'} onClick={() => { setRegistrationType('RENTAL_SHOP'); setErrors((current) => ({ ...current, registrationType: '' })) }}>
            <Store aria-hidden="true" /><span><strong>I Want to Register My Rental Shop</strong><small>Submit your business for admin approval.</small></span>
          </button>
        </div>
        {errors.registrationType && <span className="field-error" role="alert">{errors.registrationType}</span>}
      </fieldset>
      <div className="terms-row"><label className="check-label"><input type="checkbox" checked={terms} onChange={(event) => { setTerms(event.target.checked); setErrors((current) => ({ ...current, terms: '' })) }} /><span className="custom-check" /> <span>I agree to the <a href="#terms" onClick={(event) => { event.preventDefault(); setNotice('Terms and Conditions will be available soon.') }}>Terms and Conditions</a></span></label>{errors.terms && <span className="field-error">{errors.terms}</span>}</div>
      <button className="primary-button" type="submit" disabled={!validForm || !registrationType || isSubmitting}>{isSubmitting ? <><span className="button-spinner" aria-hidden="true" /> Creating account…</> : <>Create Account <span className="button-arrow" aria-hidden="true">↗</span></>}</button>
    </form>
    {registrationType && <><Divider /><GoogleAuthControl configured={googleConfigured} registrationType={registrationType} onAuthenticated={onAuthenticated} onVerificationRequired={onVerificationRequired} onError={setNotice} /></>}
    {notice && <p className="form-notice form-notice-error" role="alert">{notice}</p>}
    <p className="switch-copy">Already have an account? <a href={routes.signIn} onClick={(event) => navigate(event, routes.signIn)}>Sign in</a></p>
  </div></AuthLayout>
}

function SignIn({ navigate, onAuthenticated, onVerificationRequired, googleConfigured }) {
  const [values, setValues] = useState({ email: '', password: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(false)
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const update = (key) => (event) => setValues((current) => ({ ...current, [key]: event.target.value }))
  const validForm = isValidEmail(values.email) && values.password.length > 0

  async function submit(event) {
    event.preventDefault()
    const next = {}
    if (!isValidEmail(values.email)) next.email = 'Enter a valid email address.'
    if (!values.password) next.password = 'Enter your password.'
    setErrors(next)
    if (Object.keys(next).length) return
    setIsSubmitting(true)
    setNotice('')
    try {
      const data = await authRequest('login/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: values.email.trim(), password: values.password, remember_me: remember }),
      })
      onAuthenticated(data)
    } catch (error) {
      setNotice(error.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return <AuthLayout><div className="auth-card signin-card">
    <div className="eyebrow"><span /> GOOD TO HAVE YOU BACK</div>
    <h1>Welcome back</h1><p className="intro">Sign in to continue your journey.</p>
    <form onSubmit={submit} noValidate>
      <div className="form-fields">
        <AuthInput id="signin-email" label="Email address" icon="mail" type="email" value={values.email} onChange={update('email')} autoComplete="email" placeholder="you@example.com" error={errors.email} />
        <AuthInput id="signin-password" label="Password" icon="lock" type={showPassword ? 'text' : 'password'} value={values.password} onChange={update('password')} autoComplete="current-password" placeholder="Enter your password" error={errors.password} trailing={<PasswordToggle id="signin-password" visible={showPassword} onToggle={() => setShowPassword((visible) => !visible)} />} />
      </div>
      <div className="signin-options"><label className="check-label"><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} /><span className="custom-check" /> <span>Remember me</span></label><button className="text-link" type="button" onClick={(event) => navigate(event, routes.forgotPassword)}>Forgot password?</button></div>
      <button className="primary-button" type="submit" disabled={!validForm || isSubmitting}>{isSubmitting ? <><span className="button-spinner" aria-hidden="true" /> Signing in…</> : <>Sign In <span className="button-arrow" aria-hidden="true">↗</span></>}</button>
    </form>
    <Divider /><GoogleAuthControl configured={googleConfigured} onAuthenticated={onAuthenticated} onVerificationRequired={onVerificationRequired} onError={setNotice} />
    {notice && <p className="form-notice form-notice-error" role="alert">{notice}</p>}
    <p className="switch-copy">Don't have an account? <a href={routes.signUp} onClick={(event) => navigate(event, routes.signUp)}>Create one</a></p>
  </div></AuthLayout>
}

function Divider() { return <div className="divider"><span /> <span>OR</span> <span /></div> }

function AccountPage({ user, accessToken, onUserUpdated, onLogout, navigate }) {
  const [imageFailed, setImageFailed] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [form, setForm] = useState({ name: user.name || '', phone_number: user.phone_number || '' })
    const name = user.name?.trim() || user.email
  const roleName = user.role === 'SHOP_OWNER' ? 'Rental shop owner' : user.account_type === 'RENTAL_SHOP' ? 'Rental shop applicant' : 'Customer'
  const initials = name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()

  async function saveProfile(event) {
    event.preventDefault()
    if (!form.name.trim()) {
      setNotice('Enter your name to save profile changes.')
      return
    }
    setIsSaving(true)
    setNotice('')
    try {
      const data = await authRequest('me/', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ name: form.name.trim(), phone_number: form.phone_number.trim() }),
      })
      onUserUpdated(data.user)
      setForm({ name: data.user.name, phone_number: data.user.phone_number || '' })
      setIsEditing(false)
      setNotice('Your profile has been updated.')
    } catch (error) {
      setNotice(error.message)
    } finally {
      setIsSaving(false)
    }
  }

  return <AuthLayout><><div className="auth-card account-card">
    <a className="account-home-link" href="/" onClick={(event) => navigate(event, '/')} aria-label="Back to the RideShareX home page">
      <span aria-hidden="true">←</span> Back to home
    </a>
    <div className="eyebrow"><span /> YOUR RIDESHAREX PROFILE</div>
    <div className="profile-identity">
      <div className="profile-avatar">
        {user.picture && !imageFailed
          ? <img src={user.picture} alt={`${name} profile`} referrerPolicy="no-referrer" onError={() => setImageFailed(true)} />
          : <span aria-hidden="true">{initials}</span>}
      </div>
      <h1>{name}</h1>
    </div>
    {isEditing ? <form className="profile-edit-form" onSubmit={saveProfile}>
      <label>Full name<input autoComplete="name" maxLength={150} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} /></label>
      <label>Phone number<input autoComplete="tel" type="tel" maxLength={15} value={form.phone_number} onChange={(event) => setForm((current) => ({ ...current, phone_number: event.target.value }))} /></label>
      <p className="profile-readonly"><span>Email</span><strong>{user.email}</strong></p>
      <p className="profile-readonly"><span>Account type</span><strong>{roleName}</strong></p>
      <div className="profile-form-actions">
        <button className="primary-button" type="submit" disabled={isSaving}>{isSaving ? 'Saving…' : 'Save changes'}</button>
        <button className="profile-cancel" type="button" disabled={isSaving} onClick={() => { setForm({ name: user.name || '', phone_number: user.phone_number || '' }); setIsEditing(false); setNotice('') }}>Cancel</button>
      </div>
    </form> : <>
      <dl className="account-details">
        <div><dt>Email</dt><dd>{user.email}</dd></div>
        <div><dt>Phone</dt><dd>{user.phone_number || 'Not added'}</dd></div>
        <div><dt>Account type</dt><dd>{roleName}</dd></div>
      </dl>
      <div className="profile-actions">
        <button className="primary-button" type="button" onClick={() => { setForm({ name: user.name || '', phone_number: user.phone_number || '' }); setNotice(''); setIsEditing(true) }}>Edit profile</button>
        {(user.is_staff || user.role === 'SHOP_OWNER' || user.shop_application_status) && <button className="profile-cancel" type="button" onClick={(event) => navigate(event, user.is_staff ? adminShopRoute : shopRoute)}>{user.is_staff ? 'Review shop applications' : user.role === 'SHOP_OWNER' ? 'Manage rental shop' : 'View shop application'}</button>}
        <button className="profile-cancel" type="button" onClick={onLogout}>Sign out</button>
      </div>
    </>}
    {notice && <p className="form-notice" role="status">{notice}</p>}
  </div>{user.role === 'CUSTOMER' && <div className="auth-card account-card"><div className="customer-account-shortcut"><h2>Manage your rentals</h2><p>View upcoming trips, booking history, and updates from rental shops.</p><button className="primary-button" type="button" onClick={(event) => navigate(event, '/dashboard')}>Open customer dashboard</button></div></div>}</></AuthLayout>
}

function GoogleRegistration({ challenge, onAuthenticated, onCancel }) {
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [otp, setOtp] = useState('')
  const [notice, setNotice] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isResending, setIsResending] = useState(false)
  const [resendSeconds, setResendSeconds] = useState(challenge.resend_after || 0)
  const passwordValid = getPasswordChecks(password).every((check) => check.valid)

  useEffect(() => {
    if (resendSeconds <= 0) return undefined
    const timer = window.setTimeout(() => setResendSeconds((seconds) => Math.max(0, seconds - 1)), 1000)
    return () => window.clearTimeout(timer)
  }, [resendSeconds])

  async function submit(event) {
    event.preventDefault()
    setIsSubmitting(true)
    setNotice('')
    try {
      const data = await authRequest('google/complete/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challenge_id: challenge.challenge_id, name: name.trim(), password, otp }),
      })
      onAuthenticated(data, challenge.registration_type || 'CUSTOMER')
    } catch (error) {
      setNotice(error.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  async function resendCode() {
    if (isResending || resendSeconds > 0) return
    setIsResending(true)
    setNotice('')
    try {
      const data = await authRequest('google/resend/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challenge_id: challenge.challenge_id }),
      })
      setResendSeconds(data.resend_after || 60)
      setNotice(data.detail)
    } catch (error) {
      if (error.retryAfter) setResendSeconds(error.retryAfter)
      setNotice(error.message)
    } finally {
      setIsResending(false)
    }
  }

  return <AuthLayout><div className="auth-card google-registration-card">
    <div className="eyebrow"><span /> VERIFY YOUR GOOGLE ACCOUNT</div>
    <h1>Finish creating your account</h1>
    <p className="intro">We sent a six-digit code to <strong>{challenge.email}</strong>. Verify it within 5 minutes and choose a RideShareX password.</p>
    <form className="google-registration-form" onSubmit={submit} noValidate>
      <AuthInput id="google-registration-name" label="Full name" icon="person" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" placeholder="Your full name" />
      <AuthInput id="google-registration-password" label="RideShareX password" icon="lock" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" placeholder="Create a strong password" helper="Use at least 8 characters, one uppercase letter, and one number." />
      <AuthInput id="google-registration-otp" label="Email verification code" icon="lock" type="text" value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))} autoComplete="one-time-code" placeholder="6-digit code" />
      <div className="google-resend-row">
        <span>Code expires in 5 minutes.</span>
        <button className="text-link" type="button" onClick={resendCode} disabled={resendSeconds > 0 || isResending}>
          {isResending ? 'Sending code…' : resendSeconds > 0 ? `Resend in ${resendSeconds}s` : 'Resend code'}
        </button>
      </div>
      <button className="primary-button" type="submit" disabled={!name.trim() || !passwordValid || otp.length !== 6 || isSubmitting}>
        {isSubmitting ? <><span className="button-spinner" aria-hidden="true" /> Verifying…</> : <>Verify and create account <span className="button-arrow" aria-hidden="true">↗</span></>}
      </button>
    </form>
    {notice && <p className="form-notice form-notice-error" role="alert">{notice}</p>}
    <p className="switch-copy"><button className="text-link" type="button" onClick={onCancel}>Use another Google account</button></p>
  </div></AuthLayout>
}

function ForgotPassword({ navigate, onVerificationRequired }) {
  const [email, setEmail] = useState('')
  const [notice, setNotice] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (!isValidEmail(email)) {
      setNotice('Enter a valid email address.')
      return
    }
    setIsSubmitting(true)
    setNotice('')
    try {
      const data = await authRequest('password/forgot/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      })
      onVerificationRequired({ ...data, email: email.trim(), purpose: 'password_reset' })
    } catch (error) {
      setNotice(error.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return <AuthLayout><div className="auth-card signin-card">
    <div className="eyebrow"><span /> ACCOUNT RECOVERY</div>
    <h1>Reset your password</h1>
    <p className="intro">Enter your account email. If it’s registered, we’ll send a verification code.</p>
    <form className="google-registration-form" onSubmit={submit} noValidate>
      <AuthInput id="forgot-email" label="Email address" icon="mail" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" placeholder="you@example.com" />
      <button className="primary-button" type="submit" disabled={!email.trim() || isSubmitting}>
        {isSubmitting ? <><span className="button-spinner" aria-hidden="true" /> Sending code…</> : <>Send verification code <span className="button-arrow" aria-hidden="true">↗</span></>}
      </button>
    </form>
    {notice && <p className="form-notice form-notice-error" role="alert">{notice}</p>}
    <p className="switch-copy"><a href={routes.signIn} onClick={(event) => navigate(event, routes.signIn)}>Back to sign in</a></p>
  </div></AuthLayout>
}

function EmailOtpVerification({ challenge, onAuthenticated, onCancel }) {
  const [otp, setOtp] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [notice, setNotice] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isResending, setIsResending] = useState(false)
  const [resendSeconds, setResendSeconds] = useState(challenge.resend_after || 60)
  const isPasswordReset = challenge.purpose === 'password_reset'
  const passwordValid = getPasswordChecks(password).every((check) => check.valid)

  useEffect(() => {
    if (resendSeconds <= 0) return undefined
    const timer = window.setTimeout(() => setResendSeconds((seconds) => Math.max(0, seconds - 1)), 1000)
    return () => window.clearTimeout(timer)
  }, [resendSeconds])

  async function submit(event) {
    event.preventDefault()
    if (isPasswordReset && password !== confirmPassword) {
      setPasswordError('Passwords do not match.')
      return
    }
    setIsSubmitting(true)
    setNotice('')
    setPasswordError('')
    const endpoint = isPasswordReset ? 'password/reset/' : 'register/verify/'
    const body = isPasswordReset
      ? { challenge_id: challenge.challenge_id, otp, password }
      : { challenge_id: challenge.challenge_id, otp }
    try {
      const data = await authRequest(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      onAuthenticated(data, isPasswordReset ? undefined : (data.registration_type || challenge.registration_type || 'CUSTOMER'))
    } catch (error) {
      const messages = error.fieldErrors?.password
      if (messages) setPasswordError(Array.isArray(messages) ? messages.join(' ') : messages)
      else setNotice(error.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  async function resendCode() {
    if (isResending || resendSeconds > 0) return
    setIsResending(true)
    setNotice('')
    try {
      const data = await authRequest('otp/resend/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challenge_id: challenge.challenge_id }),
      })
      setResendSeconds(data.resend_after || 60)
      if (!isPasswordReset) setNotice(data.detail)
    } catch (error) {
      if (error.retryAfter) setResendSeconds(error.retryAfter)
      setNotice(error.message)
    } finally {
      setIsResending(false)
    }
  }

  return <AuthLayout><div className="auth-card google-registration-card">
    <div className="eyebrow"><span /> {isPasswordReset ? 'SECURE ACCOUNT RECOVERY' : 'VERIFY YOUR EMAIL'}</div>
    <h1>{isPasswordReset ? 'Choose a new password' : 'Verify your email'}</h1>
    <p className="intro">Enter the six-digit code sent to <strong>{challenge.email}</strong>. It expires in 5 minutes.</p>
    <form className="google-registration-form" onSubmit={submit} noValidate>
      <AuthInput id="email-otp" label="Verification code" icon="lock" type="text" value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))} autoComplete="one-time-code" placeholder="6-digit code" />
      {isPasswordReset && <>
        <div className="password-field">
          <AuthInput id="reset-password" label="New password" icon="lock" type="password" value={password} onChange={(event) => { setPassword(event.target.value); setPasswordError('') }} autoComplete="new-password" placeholder="Create a strong password" error={passwordError} />
          <PasswordGuidance password={password} />
        </div>
        <AuthInput id="reset-password-confirm" label="Confirm new password" icon="lock" type="password" value={confirmPassword} onChange={(event) => { setConfirmPassword(event.target.value); setPasswordError('') }} autoComplete="new-password" placeholder="Re-enter your password" error={passwordError === 'Passwords do not match.' ? passwordError : ''} />
      </>}
      <div className="google-resend-row">
        <span>Code expires in 5 minutes.</span>
        <button className="text-link" type="button" onClick={resendCode} disabled={resendSeconds > 0 || isResending}>
          {isResending ? 'Sending code…' : resendSeconds > 0 ? `Resend in ${resendSeconds}s` : 'Resend code'}
        </button>
      </div>
      <button className="primary-button" type="submit" disabled={otp.length !== 6 || (isPasswordReset && (!passwordValid || !confirmPassword)) || isSubmitting}>
        {isSubmitting ? <><span className="button-spinner" aria-hidden="true" /> Verifying…</> : <>{isPasswordReset ? 'Verify and reset password' : 'Verify and create account'} <span className="button-arrow" aria-hidden="true">↗</span></>}
      </button>
    </form>
    {notice && <p className="form-notice form-notice-error" role="alert">{notice}</p>}
    <p className="switch-copy"><button className="text-link" type="button" onClick={onCancel}>{isPasswordReset ? 'Back to sign in' : 'Back to sign up'}</button></p>
  </div></AuthLayout>
}

function AuthApp({ googleConfigured }) {
  const [path, setPath] = useState(window.location.pathname)
  const [auth, setAuth] = useState(null)
  const [verificationChallenge, setVerificationChallenge] = useState(null)
  const [sessionChecking, setSessionChecking] = useState(true)
  const updateAuthenticatedUser = useCallback((user) => setAuth((current) => ({ ...current, user })), [])

  useEffect(() => {
    let active = true
    authRequest('refresh/', { method: 'POST' })
      .then((data) => {
        if (active && data.access) setAuth(data)
      })
      .catch(() => {})
      .finally(() => {
        if (active) setSessionChecking(false)
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!auth?.access) return undefined
    let active = true
    fetch('/api/auth/me/', { headers: { Authorization: `Bearer ${auth.access}` } })
      .then(async (response) => {
        if (!response.ok) throw new Error('Session is no longer valid.')
        return response.json()
      })
      .then((data) => {
        if (active) setAuth((current) => ({ ...current, user: data.user }))
      })
      .catch(() => {
        if (active) setAuth(null)
      })
    return () => { active = false }
  }, [auth?.access])

  useEffect(() => {
    const onPopState = () => setPath(window.location.pathname)
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    const customerRoute = /^\/(dashboard|bookings|notifications)(\/.*)?$/.test(path)
    if (!sessionChecking && !auth && ([accountRoute, shopRoute, adminShopRoute].includes(path) || customerRoute)) {
      window.history.replaceState({}, '', routes.signIn)
    }
  }, [auth, path, sessionChecking])

  useEffect(() => {
    const vehicleRoute = path === vehicleListRoute || /^\/vehicles\/\d+$/.test(path)
    const customerRoute = /^\/(dashboard|bookings|notifications)(\/.*)?$/.test(path)
    if (auth?.user && path !== '/' && path !== accountRoute && path !== shopRoute && path !== adminShopRoute && !vehicleRoute && !customerRoute) {
      window.history.replaceState({}, '', '/')
    }
  }, [auth?.user, path])

  function navigate(event, nextPath) {
    if (event) event.preventDefault()
    window.history.pushState({}, '', nextPath)
    setPath(window.location.pathname)
    window.scrollTo(0, 0)
  }

  function onAuthenticated(data, registrationType) {
    setVerificationChallenge(null)
    setAuth(data)
    const selectedAccountType = registrationType || data.user?.account_type
    const shopPath = data.user?.role === 'SHOP_OWNER' ? '/shop' : '/shop?onboarding=shop'
    navigate(null, selectedAccountType === 'RENTAL_SHOP' ? shopPath : '/')
  }

  function onVerificationRequired(challenge) {
    setAuth(null)
    setVerificationChallenge(challenge)
    navigate(null, challenge.purpose === 'google_registration' ? '/signup/google' : challenge.purpose === 'password_reset' ? '/forgot-password/verify' : '/signup/verify')
  }

  async function logout() {
    await authRequest('logout/', { method: 'POST' }).catch(() => null)
    setAuth(null)
    navigate(null, '/')
  }

  async function switchAccount() {
    await authRequest('logout/', { method: 'POST' }).catch(() => null)
    setAuth(null)
    navigate(null, routes.signIn)
  }

  if (path === '/') return <LandingPage user={auth?.user || null} accessToken={auth?.access} onLogout={logout} onSwitchAccount={switchAccount} navigate={navigate} />
  if (path === vehicleListRoute) return <VehicleMarketplace user={auth?.user || null} accessToken={auth?.access} onLogout={logout} onSwitchAccount={switchAccount} navigate={navigate} />
  const vehicleDetailMatch = path.match(/^\/vehicles\/(\d+)$/)
  if (vehicleDetailMatch) return <VehicleMarketplace vehicleId={vehicleDetailMatch[1]} user={auth?.user || null} accessToken={auth?.access} onLogout={logout} onSwitchAccount={switchAccount} navigate={navigate} />
  if (auth?.user?.role === 'CUSTOMER' && /^\/(dashboard|bookings|payments|notifications)(\/.*)?$/.test(path)) return <CustomerHub user={auth.user} accessToken={auth.access} path={path} navigate={navigate} onLogout={logout} />
  if ([shopRoute, adminShopRoute].includes(path) && sessionChecking) return <AuthLayout><p className="session-loading" role="status">Checking your session…</p></AuthLayout>
  if ([shopRoute, adminShopRoute].includes(path) && !auth) return <SignIn navigate={navigate} onAuthenticated={onAuthenticated} onVerificationRequired={onVerificationRequired} googleConfigured={googleConfigured} />
  if (auth?.user && path === shopRoute && (auth.user.is_staff || auth.user.role === 'SHOP_OWNER' || auth.user.shop_application_status || new URLSearchParams(window.location.search).get('onboarding') === 'shop')) return <ShopPortal key="shop-dashboard" user={auth.user} accessToken={auth.access} isAdmin={auth.user.is_staff} onUserUpdated={updateAuthenticatedUser} onHome={(event) => navigate(event, '/')} onLogout={logout} onSwitchAccount={switchAccount} navigate={navigate} />
  if (auth?.user && path === shopRoute) return <LandingPage user={auth.user} accessToken={auth.access} onLogout={logout} onSwitchAccount={switchAccount} navigate={navigate} />
  if (auth?.user && path === adminShopRoute) return auth.user.is_staff
    ? <ShopPortal user={auth.user} accessToken={auth.access} isAdmin onUserUpdated={updateAuthenticatedUser} onHome={(event) => navigate(event, '/')} onLogout={logout} onSwitchAccount={switchAccount} navigate={navigate} />
    : <LandingPage user={auth.user} accessToken={auth.access} onLogout={logout} onSwitchAccount={switchAccount} navigate={navigate} />
  if (path === accountRoute && sessionChecking) return <AuthLayout><p className="session-loading" role="status">Checking your session…</p></AuthLayout>
  if (auth?.user && path === accountRoute) return auth.user.role === 'SHOP_OWNER'
    ? <ShopPortal key="shop-owner-profile" user={auth.user} accessToken={auth.access} profileMode onUserUpdated={updateAuthenticatedUser} onHome={(event) => navigate(event, '/')} onLogout={logout} onSwitchAccount={switchAccount} navigate={navigate} />
    : <AccountPage user={auth.user} accessToken={auth.access} onUserUpdated={updateAuthenticatedUser} onLogout={logout} navigate={navigate} />
  if (auth?.user) return <LandingPage user={auth.user} accessToken={auth.access} onLogout={logout} onSwitchAccount={switchAccount} navigate={navigate} />
  if (auth) return <AuthLayout><p className="session-loading" role="status">Loading your account…</p></AuthLayout>
  if (path === accountRoute) return <SignIn navigate={navigate} onAuthenticated={onAuthenticated} onVerificationRequired={onVerificationRequired} googleConfigured={googleConfigured} />
  if (verificationChallenge?.purpose === 'google_registration') return <GoogleRegistration challenge={verificationChallenge} onAuthenticated={onAuthenticated} onCancel={() => { setVerificationChallenge(null); navigate(null, routes.signIn) }} />
  if (verificationChallenge) return <EmailOtpVerification challenge={verificationChallenge} onAuthenticated={onAuthenticated} onCancel={() => { setVerificationChallenge(null); navigate(null, verificationChallenge.purpose === 'password_reset' ? routes.signIn : routes.signUp) }} />
  if (path === routes.forgotPassword) return <ForgotPassword navigate={navigate} onVerificationRequired={onVerificationRequired} />
  return path === routes.signIn
    ? <SignIn navigate={navigate} onAuthenticated={onAuthenticated} onVerificationRequired={onVerificationRequired} googleConfigured={googleConfigured} />
    : <SignUp navigate={navigate} onAuthenticated={onAuthenticated} onVerificationRequired={onVerificationRequired} googleConfigured={googleConfigured} />
}

function App() {
  return googleClientId
    ? <GoogleOAuthProvider clientId={googleClientId}><AuthApp googleConfigured /></GoogleOAuthProvider>
    : <AuthApp googleConfigured={false} />
}

export default App
