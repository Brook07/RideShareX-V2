import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, ArrowUpRight, CalendarClock, Plus } from 'lucide-react'
import './ShopPortal.css'
import VehicleManager from './VehicleManager.jsx'
import OwnerBookingManager from './OwnerBookingManager.jsx'
import ShopLocationManager from '../components/ShopLocationManager.jsx'
import { LandingNavigation } from './LandingPage.jsx'

const emptyShop = { shop_name: '', contact_number: '', address: '', business_registration_number: '', business_registration_details: '' }

async function request(path, accessToken, options = {}) {
  let response
  try {
    response = await fetch(path, {
      ...options,
      headers: { Authorization: `Bearer ${accessToken}`, ...(options.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
    })
  } catch {
    throw new Error('Could not reach the RideShareX API. Make sure Django is running on port 8000.')
  }
  const responseText = response.status === 204 ? '' : await response.text()
  let data = {}
  try {
    data = responseText ? JSON.parse(responseText) : {}
  } catch {
    data = {}
  }
  if (!response.ok) {
    const message = data.detail
      || Object.values(data).flat().find((value) => typeof value === 'string')
      || (response.status >= 500
        ? `Django returned HTTP ${response.status}. Check the backend terminal; the database migrations may need to be applied.`
        : `The request failed with HTTP ${response.status}.`)
    throw new Error(message)
  }
  return data
}

function ShopFields({ form, onChange, registrationDocument, onDocumentChange, requiredDocument, accessToken }) {
  return <div className="shop-fields">
    <label>Shop name<input required maxLength={150} value={form.shop_name} onChange={onChange('shop_name')} /></label>
    <label>Contact number<input required maxLength={20} type="tel" value={form.contact_number} onChange={onChange('contact_number')} /></label>
    <label>Business address<input required maxLength={255} value={form.address} onChange={onChange('address')} /></label>
    <label>Business registration number<input required maxLength={100} value={form.business_registration_number} onChange={onChange('business_registration_number')} /></label>
    <label>Business registration document<input type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" required={requiredDocument} onChange={(event) => onDocumentChange(event.target.files?.[0] || null)} /></label>
    {registrationDocument && <small>Selected: {registrationDocument.name}</small>}{form.business_registration_document && <PrivateDocumentDownload path={form.business_registration_document} accessToken={accessToken} />}<small>PDF, JPG, or PNG · up to 10 MB</small>
    <label className="shop-details-field">Registration details<textarea rows={4} value={form.business_registration_details} onChange={onChange('business_registration_details')} placeholder="Add any additional registration information" /></label>
  </div>
}

function PrivateDocumentDownload({ path, accessToken, label = 'View uploaded registration document' }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function download() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch(path, { credentials: 'include', headers: { Authorization: `Bearer ${accessToken}` } })
      if (!response.ok) throw new Error('The registration document could not be downloaded.')
      const objectUrl = URL.createObjectURL(await response.blob())
      const downloadLink = document.createElement('a')
      const filename = response.headers.get('Content-Disposition')?.match(/filename="?([^";]+)"?/i)?.[1]
      downloadLink.href = objectUrl
      downloadLink.download = filename || 'business-registration-document'
      downloadLink.click()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
    } catch (downloadError) {
      setError(downloadError.message)
    } finally {
      setBusy(false)
    }
  }

  return <><button className="shop-document-download" type="button" onClick={download} disabled={busy}>{busy ? 'Downloading…' : label}</button>{error && <small role="alert">{error}</small>}</>
}

export default function ShopPortal({ user, accessToken, isAdmin = false, profileMode = false, onHome, onLogout, onUserUpdated, onSwitchAccount, navigate }) {
  const [shop, setShop] = useState(null)
  const [applications, setApplications] = useState([])
  const [form, setForm] = useState(emptyShop)
  const [registrationDocument, setRegistrationDocument] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [dashboardView, setDashboardView] = useState(() => new URLSearchParams(window.location.search).get('onboarding') === 'shop' ? 'apply' : 'overview')
  const [isProfileEditing, setIsProfileEditing] = useState(false)
  const [profileSaving, setProfileSaving] = useState(false)
  const [reviewingShopId, setReviewingShopId] = useState(null)
  const [reviewingAction, setReviewingAction] = useState('')
  const [profileForm, setProfileForm] = useState({ name: user.name || '', phone_number: user.phone_number || '' })

  const loadShop = useCallback(async () => {
    try {
      if (isAdmin) {
        const data = await request('/api/auth/shops/admin/applications/?status=pending', accessToken)
        setApplications(data.shops)
      } else {
        const data = await request('/api/auth/shops/application/', accessToken)
        setShop(data.shop)
        setForm(data.shop ? {
          shop_name: data.shop.shop_name,
          contact_number: data.shop.contact_number,
          address: data.shop.address,
          business_registration_number: data.shop.business_registration_number,
          business_registration_details: data.shop.business_registration_details || '',
          business_registration_document: data.shop.business_registration_document || '',
        } : emptyShop)
      }
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [accessToken, isAdmin])

  useEffect(() => { void Promise.resolve().then(loadShop) }, [loadShop])

  useEffect(() => {
    if (isAdmin || shop?.approval_status !== 'pending') return undefined
    let active = true
    const refreshStatus = () => {
      request('/api/auth/shops/application/', accessToken)
        .then((data) => { if (active) setShop(data.shop) })
        .catch(() => {})
    }
    const intervalId = window.setInterval(refreshStatus, 20000)
    window.addEventListener('focus', refreshStatus)
    return () => {
      active = false
      window.clearInterval(intervalId)
      window.removeEventListener('focus', refreshStatus)
    }
  }, [accessToken, isAdmin, shop?.approval_status])

  useEffect(() => {
    if (shop?.approval_status === 'approved' && dashboardView === 'apply') setDashboardView('overview')
  }, [dashboardView, shop?.approval_status])

  useEffect(() => {
    if (isAdmin || !shop) return
    const role = shop.approval_status === 'approved' ? 'SHOP_OWNER' : 'CUSTOMER'
    if (user.role !== role || user.shop_application_status !== shop.approval_status) {
      onUserUpdated?.({ ...user, role, shop_application_status: shop.approval_status })
    }
  }, [isAdmin, onUserUpdated, shop, user])

  function onChange(field) {
    return (event) => setForm((current) => ({ ...current, [field]: event.target.value }))
  }

  async function saveShop(event) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const resubmitting = shop?.approval_status === 'rejected'
      const applicationData = new FormData()
      Object.entries(form).forEach(([key, value]) => {
        if (key !== 'business_registration_document') applicationData.append(key, value)
      })
      if (registrationDocument) applicationData.append('business_registration_document', registrationDocument)
      const data = await request(
        resubmitting ? '/api/auth/shops/application/' : shop ? '/api/auth/shops/me/' : '/api/auth/shops/application/',
        accessToken,
        { method: resubmitting ? 'POST' : shop ? 'PATCH' : 'POST', body: applicationData },
      )
      setShop(data.shop)
      setForm({
        shop_name: data.shop.shop_name,
        contact_number: data.shop.contact_number,
        address: data.shop.address,
        business_registration_number: data.shop.business_registration_number,
        business_registration_details: data.shop.business_registration_details || '',
        business_registration_document: data.shop.business_registration_document || '',
      })
      setRegistrationDocument(null)
      onUserUpdated?.({ ...user, shop_application_status: data.shop.approval_status })
      setIsEditing(false)
      setNotice(resubmitting ? 'Your updated application has been sent for review.' : shop ? 'Shop details saved.' : 'Your application has been submitted for review.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  async function reviewShop(shopId, action) {
    if (reviewingShopId !== null) return
    setReviewingShopId(shopId)
    setReviewingAction(action)
    setError('')
    try {
      await request(`/api/auth/shops/admin/applications/${shopId}/review/`, accessToken, {
        method: 'POST', body: JSON.stringify({ action }),
      })
      setApplications((items) => items.filter((item) => item.id !== shopId))
      setNotice(`Application ${action}.`)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setReviewingShopId(null)
      setReviewingAction('')
    }
  }

  async function saveProfile(event) {
    event.preventDefault()
    if (profileSaving) return
    setProfileSaving(true)
    setError('')
    setNotice('')
    try {
      const data = await request('/api/auth/me/', accessToken, {
        method: 'PATCH',
        body: JSON.stringify({ name: profileForm.name.trim(), phone_number: profileForm.phone_number.trim() }),
      })
      onUserUpdated?.(data.user)
      setIsProfileEditing(false)
      setNotice('Your profile has been updated.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setProfileSaving(false)
    }
  }

  const approved = shop?.approval_status === 'approved'
  const canEdit = !approved || isEditing
  const showPartnerChooser = dashboardView === 'overview' && (isAdmin || !approved)

  return <div className="landing-page shop-shell">
    <LandingNavigation user={user} accessToken={accessToken} onLogout={onLogout} onSwitchAccount={onSwitchAccount} navigate={navigate} onSelectNotification={(item) => {
      if (profileMode) navigate(null, '/shop')
      else if (item?.type === 'shop_application') setDashboardView(shop?.approval_status === 'approved' ? 'overview' : 'apply')
      else setDashboardView('bookings')
    }} />
    <main className="shop-portal">
    <section className="shop-portal-content">
      {loading ? <p role="status">Loading shop information…</p> : showPartnerChooser ? <>
        <p className="shop-eyebrow">BECOME A PARTNER</p><h1>Choose how to continue</h1><p className="shop-lead">Apply to list your rental vehicles or review applications if you manage RideShareX.</p>
        <div className="shop-partner-choices">
          <button className="shop-partner-choice" type="button" disabled={isAdmin} onClick={() => { setDashboardView('apply'); setError('') }}><span className="shop-partner-choice-icon"><Plus aria-hidden="true" /></span><span><strong>Become a rental shop</strong><small>{isAdmin ? 'Platform administrators do not need a rental shop application.' : shop ? 'View or update your existing shop application.' : 'Submit your business details to start renting vehicles.'}</small></span><ArrowUpRight aria-hidden="true" /></button>
          <button className="shop-partner-choice" type="button" disabled={!isAdmin} onClick={() => { setDashboardView('review'); setError('') }}><span className="shop-partner-choice-icon"><CalendarClock aria-hidden="true" /></span><span><strong>Review applications</strong><small>{isAdmin ? 'Review pending rental shop applications and make decisions.' : 'Application review is available to RideShareX staff.'}</small></span><ArrowUpRight aria-hidden="true" /></button>
        </div>
      </> : isAdmin ? <>
        <button className="shop-partner-back" type="button" onClick={() => setDashboardView('overview')}><ArrowLeft aria-hidden="true" /> Partner options</button>
        <p className="shop-eyebrow">APPLICATION REVIEW</p><h1>Pending shop applications</h1><p className="shop-lead">Review business information before granting vehicle listing access.</p>
        {!applications.length && <p className="shop-empty">There are no applications waiting for review.</p>}
        <div className="shop-application-list">{applications.map((application) => <article className="shop-application" key={application.id}>
          <div className="shop-application-title"><div><h2>{application.shop_name}</h2><p>{application.owner_name} · {application.owner_email}</p></div><span className="shop-status status-pending">Pending</span></div>
          <dl><div><dt>Contact</dt><dd>{application.contact_number}</dd></div><div><dt>Address</dt><dd>{application.address}</dd></div><div><dt>Registration</dt><dd>{application.business_registration_number}</dd></div></dl>
          {application.business_registration_document && <PrivateDocumentDownload path={application.business_registration_document} accessToken={accessToken} label="View business registration document" />}
          {application.business_registration_details && <p className="shop-review-details">{application.business_registration_details}</p>}
          <div className="shop-review-actions"><button type="button" className="shop-approve" onClick={() => reviewShop(application.id, 'approved')} disabled={reviewingShopId !== null}>{reviewingShopId === application.id && reviewingAction === 'approved' ? <><span className="button-spinner" aria-hidden="true" /> Approving…</> : 'Approve shop'}</button><button type="button" className="shop-reject" onClick={() => reviewShop(application.id, 'rejected')} disabled={reviewingShopId !== null}>{reviewingShopId === application.id && reviewingAction === 'rejected' ? <><span className="button-spinner" aria-hidden="true" /> Rejecting…</> : 'Reject'}</button></div>
        </article>)}</div>
      </> : <>
        {(!approved || profileMode) && <p className="shop-eyebrow">{profileMode ? 'YOUR RIDESHAREX PROFILE' : 'BECOME A RENTAL PARTNER'}</p>}
        {(profileMode || !approved) && <h1>{profileMode ? 'My profile' : shop ? 'Your shop application' : 'Register your rental shop'}</h1>}
        {(profileMode || !approved) && <p className="shop-lead">{profileMode ? 'Manage your personal information and rental business details here.' : 'Submit your business details for review. Vehicle listing access is enabled after approval.'}</p>}
        {profileMode && <section className="shop-owner-profile">
          <div className="shop-owner-profile-heading"><div className="shop-owner-avatar" aria-hidden="true">{user.picture ? <img src={user.picture} alt="" referrerPolicy="no-referrer" /> : (user.name || user.email).split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</div><div><p className="shop-eyebrow">YOUR PROFILE</p><h2>{user.name || user.email}</h2><span>{user.email}</span></div>{!isProfileEditing && <button type="button" className="shop-profile-edit" onClick={() => { setProfileForm({ name: user.name || '', phone_number: user.phone_number || '' }); setIsProfileEditing(true); setError(''); setNotice('') }}>Edit profile</button>}</div>
          {isProfileEditing ? <form className="shop-profile-form" onSubmit={saveProfile}><label>Full name<input required maxLength={150} autoComplete="name" value={profileForm.name} onChange={(event) => setProfileForm((current) => ({ ...current, name: event.target.value }))} /></label><label>Phone number<input maxLength={15} type="tel" autoComplete="tel" value={profileForm.phone_number} onChange={(event) => setProfileForm((current) => ({ ...current, phone_number: event.target.value }))} /></label><p className="shop-profile-email"><span>Email address</span><strong>{user.email}</strong></p><div className="shop-profile-actions"><button type="submit" disabled={profileSaving}>{profileSaving ? <><span className="button-spinner" aria-hidden="true" /> Saving…</> : 'Save profile'}</button><button type="button" disabled={profileSaving} onClick={() => { setProfileForm({ name: user.name || '', phone_number: user.phone_number || '' }); setIsProfileEditing(false) }}>Cancel</button></div></form> : <div className="shop-owner-profile-details"><span><small>PHONE</small>{user.phone_number || 'Not added'}</span><span><small>ACCOUNT TYPE</small>Rental shop owner</span></div>}
        </section>}
        {shop && (profileMode || !approved) && <div className={`shop-status-banner status-${shop.approval_status}`}><span className="shop-status">{shop.approval_status}</span><span>{shop.approval_status === 'pending' ? 'Your application is waiting for review. This dashboard refreshes automatically after approval.' : shop.approval_status === 'rejected' ? 'Your application was declined. Update your details and submit it again.' : `Approved${shop.reviewed_at ? ` on ${new Date(shop.reviewed_at).toLocaleDateString()}` : ''}.`}</span></div>}
        {profileMode && approved && !isEditing && <section className="shop-business-profile"><div><p className="shop-eyebrow">RENTAL BUSINESS</p><h2>{shop.shop_name}</h2><p>{shop.address}</p><span>{shop.contact_number} · Registration {shop.business_registration_number}</span></div><button type="button" onClick={() => setIsEditing(true)}>Edit shop profile</button></section>}
        {profileMode && approved && <ShopLocationManager accessToken={accessToken} />}
        {approved && !profileMode && !isEditing && dashboardView === 'overview' && <>
          <OwnerBookingManager accessToken={accessToken} onAddVehicle={() => setDashboardView('add')} onManageVehicles={() => setDashboardView('manage')} />
        </>}
        {approved && !profileMode && !isEditing && dashboardView === 'add' && <VehicleManager key="add" accessToken={accessToken} navigate={navigate} initialMode="add" onBack={() => setDashboardView('overview')} />}
        {approved && !profileMode && !isEditing && dashboardView === 'manage' && <VehicleManager key="manage" accessToken={accessToken} navigate={navigate} initialMode="manage" onBack={() => setDashboardView('overview')} />}
        {approved && !profileMode && !isEditing && dashboardView === 'bookings' && <OwnerBookingManager accessToken={accessToken} onBack={() => setDashboardView('overview')} />}
        {canEdit && <>
          {approved && profileMode && <div className="shop-form-heading"><p className="shop-eyebrow">BUSINESS DETAILS</p><h2>Edit shop profile</h2></div>}
          <div className={`shop-application-layout${profileMode ? ' shop-profile-layout' : ''}`}>
            <div className="shop-application-form-column">
              <form className="shop-form" onSubmit={saveShop}><ShopFields form={form} accessToken={accessToken} onChange={onChange} registrationDocument={registrationDocument} onDocumentChange={setRegistrationDocument} requiredDocument={!shop?.business_registration_document} /><div className="shop-form-actions"><button className="shop-submit" type="submit" disabled={saving}>{saving ? <><span className="button-spinner" aria-hidden="true" /> Saving…</> : shop?.approval_status === 'rejected' ? 'Resubmit application' : shop ? 'Save application details' : 'Submit for approval'}</button>{approved && <button className="shop-edit-cancel" type="button" disabled={saving} onClick={() => { setForm({ shop_name: shop.shop_name, contact_number: shop.contact_number, address: shop.address, business_registration_number: shop.business_registration_number, business_registration_details: shop.business_registration_details || '', business_registration_document: shop.business_registration_document || '' }); setRegistrationDocument(null); setIsEditing(false) }}>Cancel</button>}</div></form>
              {shop?.review_notes && <p className="shop-review-details"><strong>Administrator notes:</strong> {shop.review_notes}</p>}
            </div>
            {!profileMode && <aside className="shop-partner-info">
              <p className="shop-eyebrow">BECOME A PARTNER</p>
              <h2>Your partner journey</h2>
              <p className="shop-partner-info-lead">A quick guide to getting your rental business on RideShareX.</p>
              {shop && <div className={`shop-partner-current status-${shop.approval_status}`}><span>Application status</span><strong>{shop.approval_status}</strong><small>{shop.approval_status === 'pending' ? 'We’ll notify you when it has been reviewed.' : shop.approval_status === 'rejected' ? 'Review the administrator notes, update your details, and resubmit.' : 'Your business can now list vehicles.'}</small></div>}
              <ol><li><span>1</span><div><strong>Submit your business details</strong><small>Provide your contact and registration information.</small></div></li><li><span>2</span><div><strong>Wait for a review</strong><small>We’ll send an in-app notification when your status changes.</small></div></li><li><span>3</span><div><strong>Start listing vehicles</strong><small>Approved partners can manage vehicles and bookings.</small></div></li></ol>
            </aside>}
          </div>
        </>}
      </>}
      {error && <p className="shop-error" role="alert">{error}</p>}{notice && <p className="shop-notice" role="status">{notice}</p>}
      {isAdmin && <button className="shop-back-button" type="button" onClick={onHome}><ArrowLeft aria-hidden="true" /> Return to RideShareX</button>}
    </section>
    </main>
  </div>
}
