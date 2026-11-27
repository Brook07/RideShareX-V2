# RideShareX Google Authentication and Gmail OTP

This guide describes the authentication implementation currently in the RideShareX Django + React project. It follows the code in `backend/apps/accounts`, `backend/config`, and `frontend/src`; it does not describe a separate or hypothetical authentication system.

## 1. Architecture at a glance

The React application collects credentials and handles the visible screens. Django owns identity verification, password validation, OTP creation and verification, database writes, and session issuance. Google OAuth proves the Google identity; Gmail SMTP sends RideShareX's separate OTP messages.

```mermaid
flowchart LR
    Browser[React auth screens] -->|JSON /api/auth/*| Django[Django REST Framework]
    Django --> Auth[Django authentication and password validators]
    Django --> DB[(PostgreSQL: User and OTP challenges)]
    Django --> Gmail[Gmail SMTP: smtp.gmail.com:587 TLS]
    Browser -->|Google ID token| Django
    Django -->|Verify signature, audience, issuer and expiry| Google[Google token verification]
    Django -->|Access JWT in response| Browser
    Django -->|Refresh JWT: HttpOnly cookie| Browser
```

The default DRF permission is `IsAuthenticated`; public auth views explicitly use `AllowAny`. Authenticated requests use a bearer access token. Refresh credentials are not stored in React state or local storage.

## 2. Google sign-in and registration

The Google button comes from `@react-oauth/google`, wrapped in `GoogleOAuthProvider` with `VITE_GOOGLE_CLIENT_ID`. On success, the browser sends only Google's returned signed `credential` to `POST /api/auth/google/`. Django verifies it server-side with `google-auth` and the configured client ID before reading claims. Browser-supplied names, email addresses, or `email_verified` values are not trusted.

The backend requires a verified Google email and uses Google's stable `sub` claim as the linked account identifier. Its decisions are:

```mermaid
flowchart TD
    Click[User clicks Continue with Google] --> Google[Google returns signed ID token]
    Google --> API[POST /api/auth/google/]
    API --> Verify[Django verifies signature, audience, issuer and expiry]
    Verify --> Claims{email_verified and valid sub/email?}
    Claims -->|No| Reject[401: reject credential]
    Claims -->|Yes| Subject{User exists by google_sub?}
    Subject -->|Yes| Existing[Issue access JWT and refresh cookie]
    Subject -->|No| Email{User exists by verified email?}
    Email -->|Yes, not linked to another sub| Link[Link google_sub and profile image; sign in]
    Email -->|Yes, linked to a different sub| Conflict[409: account conflict]
    Email -->|No| Challenge[Create Google OTP challenge and email OTP]
    Challenge --> Details[React collects name, RideShareX password and OTP]
    Details --> Complete[POST /api/auth/google/complete/]
    Complete --> Valid{OTP valid and unexpired?}
    Valid -->|No| Error[400, 410 or 429]
    Valid -->|Yes| Create[Create verified user, link sub and hash password]
    Create --> Session[Issue access JWT and refresh cookie]
```

### Existing Google users

Django first looks up a user by `google_sub`. If found and active, it refreshes the stored Google picture when supplied and issues a session. If no `google_sub` match exists, Django checks the verified normalized email. An active local account with that email is linked to the Google subject if it is not already linked to a different subject, then signed in directly. A disabled account is rejected; a conflicting Google subject returns `409`.

### New Google users

Django creates a `GoogleRegistrationChallenge` and emails an OTP to Google's verified email. It does not create the RideShareX user at this point. React asks for the user's full name, RideShareX application password, and OTP. `POST /api/auth/google/complete/` verifies the challenge and OTP, applies Django's password validators, creates the user, stores the Google subject and picture URL, marks the user verified, deletes the challenge, and returns a session.

Google itself does not send this RideShareX OTP. Gmail SMTP does.

## 3. Email/password registration and password reset

Local signup follows the same OTP challenge system. `POST /api/auth/register/` normalizes and validates the email, rejects an existing account, validates the requested password, and stores the pending password as a Django password hash in the challenge. It returns `202 Accepted` and a challenge ID, without creating a user or returning a session. `POST /api/auth/register/verify/` creates the user only after a correct OTP; the stored password hash is assigned to the new account and `is_verified` becomes true.

Forgot-password uses `POST /api/auth/password/forgot/` followed by `POST /api/auth/password/reset/`. The request uses the same generic response for known and unknown emails to avoid account enumeration. For an unknown email, Django creates a non-deliverable challenge and does not send a message. For an active account, a code is emailed; a valid code and new password update the password and consume the challenge.

## 4. OTP generation, storage and limits

The OTP implementation is shared by local signup, new Google registration, and password reset. The database model is currently named `GoogleRegistrationChallenge`, but the `purpose` field lets it represent all three flows.

- A code is generated with `secrets.randbelow(1_000_000)` and formatted as six digits, including leading zeroes.
- The code is stored using Django's `make_password`; submitted codes are checked with `check_password`. Plain OTP values are not stored in the database or returned by the API.
- Expiry is five minutes from successful mail submission.
- A challenge allows at most five incorrect attempts.
- Resend is blocked for 60 seconds after a successful send and limited to four sends in a 15-minute window.
- Expired and old challenges are rejected; stale challenges older than one day are opportunistically cleaned during signup/Google/reset requests.
- A successful verification deletes the challenge, so the code cannot be reused.
- A delivery failure returns `503` and logs the exception class/reason without logging the OTP or credentials. Since the send timestamp is updated only after `send_mail` succeeds, an unsent challenge can be retried.

`verify_challenge_otp()` provides the shared expiry, attempt-count, and hash-check behavior. Resend throttling is enforced in `GoogleRegistrationResendView`, which is also used by the generic `/otp/resend/` route.

## 5. Gmail SMTP configuration

`backend/config/settings.py` loads `backend/.env`, then `backend/.env.local` with the latter taking precedence. The active Gmail transport is Django's built-in `django.core.mail.backends.smtp.EmailBackend`:

| Setting | Value |
| --- | --- |
| `EMAIL_HOST` | `smtp.gmail.com` |
| `EMAIL_PORT` | `587` |
| `EMAIL_USE_TLS` | `True` |
| `EMAIL_USE_SSL` | `False` |
| `EMAIL_HOST_USER` | Gmail account used as sender |
| `EMAIL_HOST_PASSWORD` | Google App Password for that account |
| `DEFAULT_FROM_EMAIL` | The configured `EMAIL_HOST_USER` |

Add these to `backend/.env.local`:

```dotenv
EMAIL_HOST_USER=your-gmail-address@gmail.com
EMAIL_HOST_PASSWORD=your-16-character-google-app-password
```

Enable 2-Step Verification on the Google account and generate an App Password. Use the App Password, not the normal account password or Google OAuth client secret. Enter the App Password without the visual grouping spaces. `.env.local` is ignored by Git; never put real credentials in `.env.example`, Python files, React code, or a commit. No custom domain is needed for Gmail SMTP. Gmail sending quotas and abuse protections still apply.

### Safe delivery failure behavior

`gmail_configuration_error()` rejects missing username or password before attempting delivery. `issue_otp()` calls `send_mail(..., fail_silently=False)`, checks that one message was accepted, and wraps provider/network failures. Views log only the failure reason and return a useful `503` response. The OTP and credentials are not logged.

A successful `manage.py check` only validates Django configuration; it does not prove Gmail accepted a login or delivered a message. The project tests use Django's in-memory email backend and therefore do not send real mail.

## 6. API endpoints

All routes below are included under `/api/auth/` by `backend/config/urls.py`.

| Method and path | Purpose | Typical success |
| --- | --- | --- |
| `POST /api/auth/register/` | Validate local signup and send OTP | `202`, challenge ID and purpose |
| `POST /api/auth/register/verify/` | Verify local signup OTP and create user | `201`, access JWT, safe user payload and refresh cookie |
| `POST /api/auth/login/` | Authenticate email/password | `200`, access JWT and safe user payload; refresh cookie |
| `POST /api/auth/google/` | Verify Google token; sign in existing user or start new-user OTP | `200`, session or verification challenge |
| `POST /api/auth/google/complete/` | Complete new Google registration after OTP | `201`, session |
| `POST /api/auth/google/resend/` | Resend Google-registration OTP | `200`, resend timer |
| `POST /api/auth/otp/resend/` | Resend a local-signup or password-reset OTP | `200` or generic `202` for reset |
| `POST /api/auth/password/forgot/` | Request password-reset OTP | `202`, generic response |
| `POST /api/auth/password/reset/` | Verify reset OTP and set new password | `200`, session |
| `GET /api/auth/me/` | Return the authenticated user's safe profile | `200` |
| `POST /api/auth/refresh/` | Rotate refresh token and return a new access JWT | `200`; `204` if there is no cookie |
| `POST /api/auth/logout/` | Blacklist refresh token and clear cookie | `204` |

Common errors include `400` for invalid input/code, `401` for invalid login/Google credentials or refresh token, `409` for duplicate/conflicting accounts, `410` for expired OTP challenges, `429` for OTP attempt/resend limits, and `503` for missing Gmail configuration or failed mail delivery. Password-reset requests intentionally avoid revealing whether an email belongs to an account.

## 7. React-to-Django request flow

`frontend/src/App.jsx` contains the auth screens and a small `authRequest()` helper. It uses `fetch('/api/auth/...')` with `credentials: 'include'` and JSON bodies. `frontend/vite.config.js` proxies `/api` to `http://127.0.0.1:8000` during development. The browser does not call Gmail directly and never receives SMTP credentials.

The Google flow is:

1. `GoogleOAuthProvider` is initialized from `VITE_GOOGLE_CLIENT_ID`.
2. `GoogleLogin` returns a signed `credential`.
3. React POSTs `{ credential }` to `/api/auth/google/`.
4. If the response includes `verification_required`, React routes to the Google registration screen; otherwise it stores the returned access token in memory and shows the profile.
5. OTP and forgot-password screens POST their challenge IDs and entered values to their matching endpoints. Resend buttons use `resend_after` and update their countdown.
6. On success, `onAuthenticated()` stores the user/access token in React state and navigates to `/account`.

The UI is a lightweight pathname router in `AuthApp`, not React Router. The verification challenge is kept in React state; reloading its page loses the in-progress challenge ID, so the user may need to restart that flow.

## 8. Sessions, JWTs and route protection

`REST_FRAMEWORK` uses `JWTAuthentication` by default, while the `/me/` view requires `IsAuthenticated`. The access JWT is returned in JSON and kept in React memory; protected requests send `Authorization: Bearer <access>`.

The refresh JWT is set as the `ridesharex_refresh` cookie with `HttpOnly`, `SameSite=Lax`, path `/api/auth/`, and `Secure` when `DEBUG=False`. Simple JWT is configured for 10-minute access tokens, seven-day refresh tokens, rotation, and blacklist-after-rotation. The login form sends `remember_me`: checked sessions receive a seven-day cookie; unchecked sessions get a browser-session cookie. Refresh preserves this choice.

On app load, React POSTs `/api/auth/refresh/`. With no cookie Django returns `204`, allowing a clean signed-out state. A valid cookie rotates and returns a new access token; an invalid/expired token returns `401` and is cleared. Refresh and logout require an allowed `Origin` from `CSRF_TRUSTED_ORIGINS`. Logout blacklists the cookie token and clears it. A missing/invalid access token is still rejected by protected APIs even if a frontend route is visible.

## 9. Important files

- `backend/apps/accounts/models.py`: custom `User` and shared-purpose OTP challenge fields.
- `backend/apps/accounts/views.py`: validation, Google verification, OTP send/verify, password reset, and session endpoints.
- `backend/apps/accounts/urls.py`: auth API routes.
- `backend/config/settings.py`: env loading, Gmail SMTP, JWT defaults, throttles, CORS and CSRF origins.
- `backend/config/urls.py`: mounts account URLs under `/api/auth/`.
- `backend/apps/accounts/migrations/`: user and OTP challenge schema history.
- `backend/apps/accounts/tests.py`: OTP/auth behavior tests using Django's in-memory mail backend and mocked Google verification.
- `frontend/src/App.jsx`: sign-in, signup, Google, OTP, forgot-password, profile, and client-side session state.
- `frontend/src/main.jsx`: React application entry point.
- `frontend/vite.config.js`: development API proxy.
- `backend/.env.example`: variable names and placeholders only.

There is no dedicated account serializer module in the current implementation; the APIViews validate request data directly. There is also no separate auth middleware: Django's standard middleware and DRF/JWT authentication are used.

## 10. Run and test locally

From the repository root, start Django and the frontend in separate terminals:

```bash
cd backend
./venv/bin/python manage.py migrate
./venv/bin/python manage.py runserver
```

```bash
cd frontend
npm run dev
```

For an authenticated SMTP check without sending an email:

```bash
cd backend
./venv/bin/python manage.py shell -c "from django.core.mail import get_connection; c=get_connection(); c.open(); print('Gmail SMTP authentication OK'); c.close()"
```

To confirm actual delivery, send a test message only to the configured sender account after SMTP authentication succeeds. Then register with a test address, retrieve the OTP from that inbox, and verify. Check the Django terminal for safe failure logs if sending fails; never print or paste the App Password.

Run automated checks:

```bash
cd backend
./venv/bin/python manage.py test apps.accounts.tests
cd ../frontend
npm run lint
npm run build
```

The backend tests use locmem email and mocked Google tokens, so they validate application logic but do not prove external Gmail delivery. If Django cannot create its PostgreSQL test database, grant the test DB user appropriate permissions or use a separate test database.

## 11. Security and maintenance notes

- Keep `EMAIL_HOST_PASSWORD`, Django/database secrets, and Google OAuth client secrets out of Git and the frontend. Rotate any credentials that have been exposed.
- Use a Google App Password only for the Gmail sender account; the Google OAuth Client ID is different and is used only to verify ID tokens.
- Use HTTPS and a strong secret key in production. The development server is not production-ready.
- The sign-in and OTP endpoints are covered by DRF anonymous throttling plus per-challenge OTP limits. Review global throttles and Gmail account sending limits before production traffic.
- Do not log OTPs, passwords, bearer tokens, refresh tokens, or SMTP credentials.
- Review account linking policy if changing how verified Google email addresses are linked to existing local accounts.
