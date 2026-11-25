import { useEffect, useState } from 'react'
import './App.css'

const routes = { signIn: '/signin', signUp: '/signup' }
const copyrightYear = new Date().getFullYear()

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

function GoogleButton({ onClick }) {
  return (
    <button className="google-button" type="button" onClick={onClick}>
      <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.3l7.8 6.1C12.3 13.8 17.6 9.5 24 9.5Z"/><path fill="#4285F4" d="M47 24.5c0-1.6-.2-3.2-.5-4.7H24v9h13c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9C44.2 37.7 47 31.6 47 24.5Z"/><path fill="#FBBC05" d="M10.4 28.6a14.5 14.5 0 0 1 0-9.2l-7.8-6.1a24 24 0 0 0 0 21.4l7.8-6.1Z"/><path fill="#34A853" d="M24 48c6.5 0 12-2.1 15.9-6.1l-7.6-5.9c-2.1 1.4-4.8 2.3-8.3 2.3-6.4 0-11.7-4.3-13.6-10.1l-7.8 6.1C6.5 42.6 14.6 48 24 48Z"/></svg>
      Continue with Google
    </button>
  )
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
        <svg className="dial-mark" viewBox="0 0 720 720" fill="none" aria-hidden="true">
          {[330, 270, 210, 150].map((radius) => <circle key={radius} cx="360" cy="360" r={radius} />)}
          <g className="dial-ticks">
            {Array.from({ length: 49 }, (_, index) => index * 7.5).map((angle, index) => (
              <line key={angle} x1="360" y1={index % 4 === 0 ? 14 : 26} x2="360" y2="40" transform={`rotate(${angle} 360 360)`} />
            ))}
          </g>
          <path className="dial-accent" d="M30 360A330 330 0 0 0 360 690" />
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

function SignUp({ navigate }) {
  const [values, setValues] = useState({ name: '', email: '', password: '', confirm: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [terms, setTerms] = useState(false)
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

  function submit(event) {
    event.preventDefault()
    const next = Object.fromEntries(['name', 'email', 'password', 'confirm'].map((key) => [key, validateField(key)]).filter(([, error]) => error))
    if (!terms) next.terms = 'Please accept the terms to continue.'
    setErrors(next)
    setTouched({ name: true, email: true, password: true, confirm: true })
    if (Object.keys(next).length) return
    setIsSubmitting(true)
    setNotice('')
    window.setTimeout(() => {
      setIsSubmitting(false)
      setNotice('Your details are ready. Account creation will be available when authentication is connected.')
    }, 650)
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
      <div className="terms-row"><label className="check-label"><input type="checkbox" checked={terms} onChange={(event) => { setTerms(event.target.checked); setErrors((current) => ({ ...current, terms: '' })) }} /><span className="custom-check" /> <span>I agree to the <a href="#terms" onClick={(event) => { event.preventDefault(); setNotice('Terms and Conditions will be available soon.') }}>Terms and Conditions</a></span></label>{errors.terms && <span className="field-error">{errors.terms}</span>}</div>
      <button className="primary-button" type="submit" disabled={!validForm || isSubmitting}>{isSubmitting ? <><span className="button-spinner" aria-hidden="true" /> Creating account…</> : <>Create Account <span className="button-arrow" aria-hidden="true">↗</span></>}</button>
    </form>
    <Divider /><GoogleButton onClick={() => setNotice('Google sign in will be available when OAuth is connected.')} />
    {notice && <p className="form-notice" role="status">{notice}</p>}
    <p className="switch-copy">Already have an account? <a href={routes.signIn} onClick={(event) => navigate(event, routes.signIn)}>Sign in</a></p>
  </div></AuthLayout>
}

function SignIn({ navigate }) {
  const [values, setValues] = useState({ email: '', password: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(false)
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const update = (key) => (event) => setValues((current) => ({ ...current, [key]: event.target.value }))
  const validForm = isValidEmail(values.email) && values.password.length > 0

  function submit(event) {
    event.preventDefault()
    const next = {}
    if (!isValidEmail(values.email)) next.email = 'Enter a valid email address.'
    if (!values.password) next.password = 'Enter your password.'
    setErrors(next)
    if (Object.keys(next).length) return
    setIsSubmitting(true)
    setNotice('')
    window.setTimeout(() => {
      setIsSubmitting(false)
      setNotice('Your details are ready. Sign in will be available when authentication is connected.')
    }, 650)
  }

  return <AuthLayout><div className="auth-card signin-card">
    <div className="eyebrow"><span /> GOOD TO HAVE YOU BACK</div>
    <h1>Welcome back</h1><p className="intro">Sign in to continue your journey.</p>
    <form onSubmit={submit} noValidate>
      <div className="form-fields">
        <AuthInput id="signin-email" label="Email address" icon="mail" type="email" value={values.email} onChange={update('email')} autoComplete="email" placeholder="you@example.com" error={errors.email} />
        <AuthInput id="signin-password" label="Password" icon="lock" type={showPassword ? 'text' : 'password'} value={values.password} onChange={update('password')} autoComplete="current-password" placeholder="Enter your password" error={errors.password} trailing={<PasswordToggle id="signin-password" visible={showPassword} onToggle={() => setShowPassword((visible) => !visible)} />} />
      </div>
      <div className="signin-options"><label className="check-label"><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} /><span className="custom-check" /> <span>Remember me</span></label><button className="text-link" type="button" onClick={() => setNotice('Password recovery will be available when authentication is connected.')}>Forgot password?</button></div>
      <button className="primary-button" type="submit" disabled={!validForm || isSubmitting}>{isSubmitting ? <><span className="button-spinner" aria-hidden="true" /> Signing in…</> : <>Sign In <span className="button-arrow" aria-hidden="true">↗</span></>}</button>
    </form>
    <Divider /><GoogleButton onClick={() => setNotice('Google sign in will be available when OAuth is connected.')} />
    {notice && <p className="form-notice" role="status">{notice}</p>}
    <p className="switch-copy">Don't have an account? <a href={routes.signUp} onClick={(event) => navigate(event, routes.signUp)}>Create one</a></p>
  </div></AuthLayout>
}

function Divider() { return <div className="divider"><span /> <span>OR</span> <span /></div> }

function App() {
  const [path, setPath] = useState(window.location.pathname)
  useEffect(() => {
    const onPopState = () => setPath(window.location.pathname)
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])
  function navigate(event, nextPath) {
    if (event) event.preventDefault()
    window.history.pushState({}, '', nextPath)
    setPath(nextPath)
    window.scrollTo(0, 0)
  }
  return path === routes.signIn ? <SignIn navigate={navigate} /> : <SignUp navigate={navigate} />
}

export default App
