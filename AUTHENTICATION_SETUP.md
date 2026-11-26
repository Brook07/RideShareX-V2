# RideShareX Authentication Setup

This guide explains how to make the current React signup/signin screens work with the Django REST API, persist local and Google accounts in PostgreSQL, and issue application sessions.

## Current State

- The React signup and signin forms call the Django API; Google sign-in sends its ID token to Django for verification.
- The API provides email signup/verification, login, Google sign-in/registration, OTP resend, password reset, current-user, refresh, and logout endpoints under `/api/auth/`.
- Local email registration creates an account only after email OTP verification; pending passwords are stored as hashes.
- New Google users must verify a six-digit email code before their RideShareX account is created. Existing users are linked to the verified Google subject and signed in directly.
- Access tokens stay in React memory. Rotating refresh tokens are stored in an HttpOnly cookie and revoked on logout.
- User email, Google subject, and pending OTP challenge fields are migrated in `backend/apps/accounts/migrations/`.
- Simple JWT and Google token verification dependencies are listed in `backend/requirements.txt`. `django-allauth` remains unused.

## Recommended Flow

```text
React form or Google button
  │  email/password OR Google ID token
        ▼
Django REST API validates the request
        │
        ├── local: validate and hash password, send OTP, create user after verification
  └── Google: verify ID token; existing user signs in
        new user verifies a mailed OTP, then supplies name/password
        │
        ▼
PostgreSQL stores the verified User; Django returns a short-lived access JWT
```

Never trust a name, email, or profile image sent by the browser as proof of identity. For Google sign-in, send the Google credential to Django and verify it there before creating or logging in a user.

## 1. Configure Google OAuth

1. In Google Cloud Console, create/select a project and configure the OAuth consent screen.
2. Create an OAuth client with application type **Web application**.
3. Add the frontend origin to **Authorized JavaScript origins**, for example `http://localhost:5173`, plus the deployed origin later.
4. If using the popup flow from `@react-oauth/google`, a redirect URI is not normally needed. If you choose redirect UX, add the exact callback URI shown by that flow.
5. Copy the **Client ID**. The client ID is public and belongs in the React app. Do not put the client secret in frontend code or commit it to git.

Keep local environment files excluded from git. The backend reads its existing `.env` and then `.env.local` (which overrides it); Vite reads `frontend/.env.local`:

`backend/.env.local`:

```dotenv
GOOGLE_OAUTH_CLIENT_ID=your-client-id.apps.googleusercontent.com
DJANGO_SECRET_KEY=replace-with-a-long-random-secret
```

`frontend/.env.local`:

```dotenv
VITE_GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
```

The Google client ID must match in both files. The popup ID-token flow does not need the client secret. The secret was shared in chat, so rotate it in Google Cloud Console and do not expose the replacement to Vite.

## 2. Install Backend Dependencies

The backend requirements include the JWT and Google token-verification libraries. To install them manually from `backend/`:

```bash
pip install djangorestframework-simplejwt google-auth
```

These packages are included in `backend/requirements.txt`:

```text
djangorestframework-simplejwt
google-auth
```

If refresh-token blacklisting will be used for logout, add `rest_framework_simplejwt.token_blacklist` to `INSTALLED_APPS` and run migrations.

## 3. Fix Django Settings

In `backend/config/settings.py`:

1. `SECRET_KEY`, `DEBUG`, and `ALLOWED_HOSTS` are read from environment variables. Set a long random `DJANGO_SECRET_KEY`, `DEBUG=False`, and explicit `ALLOWED_HOSTS` before deployment.
2. Keep one `MIDDLEWARE` declaration with CORS before `CommonMiddleware`:

```python
MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'corsheaders.middleware.CorsMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]
```

3. Read the Google client ID and database values from the environment. The backend accepts `GOOGLE_OAUTH_CLIENT_ID` (preferred) or `GOOGLE_CLIENT_ID`:

```python
GOOGLE_OAUTH_CLIENT_ID = os.environ['GOOGLE_OAUTH_CLIENT_ID']
```

4. Keep the existing `AUTH_USER_MODEL` setting. Configure JWT authentication as the default. Public endpoints include signup/verification, login, Google sign-in/registration, OTP resend, password reset, refresh, and logout; `/me/` remains authenticated:

```python
from datetime import timedelta

REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'rest_framework_simplejwt.authentication.JWTAuthentication',
    ],
    'DEFAULT_PERMISSION_CLASSES': [
        'rest_framework.permissions.IsAuthenticated',
    ],
}

SIMPLE_JWT = {
    'ACCESS_TOKEN_LIFETIME': timedelta(minutes=10),
    'REFRESH_TOKEN_LIFETIME': timedelta(days=7),
}
```

If React calls Django directly from a different origin, add that exact origin to `CORS_ALLOWED_ORIGINS` and configure credentials and CSRF deliberately. A Vite `/api` proxy in development, and a same-origin reverse proxy in production, are simpler and avoid most cross-origin cookie issues.

## 4. Extend the User Model

The current model has a normal Django `email` field, which is not unique, and no stable Google account identifier. Add fields like these in `backend/apps/accounts/models.py`:

```python
email = models.EmailField(unique=True)
google_sub = models.CharField(max_length=255, unique=True, null=True, blank=True)
google_picture_url = models.URLField(blank=True)
```

`google_sub` stores Google's stable subject claim. Do not use the email as the Google identity key. Keep `profile_picture` for user-uploaded files; a Google profile image is a URL, so store it separately rather than assigning it to the `ImageField`.

The migration adds a unique email constraint. Before applying it to a database with existing users, normalize email addresses and resolve duplicate or blank emails. Then apply the migration:

```bash
cd backend
python manage.py makemigrations accounts
python manage.py migrate
```

## 5. Account API Endpoints

Suggested routes in `backend/config/urls.py`:

| Method | Route | Purpose | Public? |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register/` | Validate signup and send email OTP | Yes |
| `POST` | `/api/auth/register/verify/` | Verify email OTP and create account | Yes, challenge ID required |
| `POST` | `/api/auth/login/` | Verify email/password | Yes |
| `POST` | `/api/auth/password/forgot/` | Request password reset OTP | Yes |
| `POST` | `/api/auth/password/reset/` | Verify OTP and update password | Yes, challenge ID required |
| `POST` | `/api/auth/otp/resend/` | Resend an OTP | Yes, challenge ID required |
| `POST` | `/api/auth/google/` | Verify Google credential; sign in existing user or send new-user OTP | Yes |
| `POST` | `/api/auth/google/resend/` | Resend a new-user verification code | Yes, challenge ID required |
| `POST` | `/api/auth/google/complete/` | Verify OTP and create/link a new Google account | Yes, challenge ID required |
| `GET` | `/api/auth/me/` | Return the signed-in user's safe profile | No |
| `POST` | `/api/auth/refresh/` | Issue a new access token | Yes, refresh credential required |
| `POST` | `/api/auth/logout/` | Revoke/clear refresh session | Yes, refresh credential required |

Registration should validate all fields on the server and call Django's `validate_password`. It stores a Django password hash in a short-lived OTP challenge; `/api/auth/register/verify/` creates the user only after the email code is verified:

```python
User.objects.create_user(
    username=email,  # AbstractUser requires a unique username in this project
    email=email,
    first_name=first_name,
    last_name=last_name,
    password=password,  # Only after successful OTP verification
)
```

Normalize emails with `strip().lower()`. Return `409 Conflict` for an already-used email and never return the `password` field. The `confirm` password and terms checkbox are frontend concerns; the backend still validates name, email, and password.

Password reset uses `/api/auth/password/forgot/` and `/api/auth/password/reset/`. The request endpoint returns the same response for known and unknown emails. OTPs expire after 10 minutes, allow five guesses, and are limited to four sends per 15-minute window with a 60-second resend cooldown.

For login, use Django authentication rather than comparing password strings:

```python
user = authenticate(request, username=email, password=password)
if user is None:
    return Response({'detail': 'Invalid email or password.'}, status=401)
```

Since this custom model currently logs in by `username`, using the normalized email as both `username` and `email` keeps the first version simple. If you later allow usernames unrelated to email, add an email-authentication backend.

## 6. Verify Google Credentials and New Accounts

The React Google button returns a signed ID token in `credential`. Verify it with the server-side client ID before using any claims:

```python
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token

claims = id_token.verify_oauth2_token(
    credential,
    google_requests.Request(),
    settings.GOOGLE_OAUTH_CLIENT_ID,
)

if claims.get('email_verified') is not True:
    return Response({'detail': 'Google email is not verified.'}, status=401)

google_sub = claims['sub']
email = claims['email'].strip().lower()
name = claims.get('name', '')
picture_url = claims.get('picture', '')
```

Then:

1. Look up the user by `google_sub` first. If found, log that user in.
2. Otherwise, look up the verified, normalized Google email. If a RideShareX user already owns that email and it is not linked to another Google subject, attach the verified `google_sub` and log them in.
3. If no account exists, create a `GoogleRegistrationChallenge` and send a random six-digit OTP to the verified Google email. Do not create the RideShareX account yet.
4. Ask the new user to enter their name, RideShareX password, and OTP. Create the user only after the OTP is verified; hash the application password with Django and mark the email verified.
5. Store only a password hash of the OTP. It expires after 10 minutes, allows at most five guesses, enforces a 60-second resend cooldown, and allows at most four sends in a 15-minute window. The OTP is never returned in an API response.

Google's verifier checks token signature, expiry, issuer, and audience. Reject missing/invalid credentials and never accept a browser-supplied `email_verified` flag as a substitute.

OTP delivery uses Django's SMTP backend. Configure `EMAIL_HOST_USER` and `EMAIL_HOST_PASSWORD` in the backend environment; Gmail requires an app password. The default SMTP host is `smtp.gmail.com` on port `587` with TLS. Without SMTP credentials, Django uses its console email backend for development, which prints the code to the backend terminal.

## 7. Issue and Store Sessions Safely

After register, login, or Google verification, issue a Simple JWT access token and return a **safe user payload**, for example:

```json
{
  "access": "<short-lived-access-token>",
  "user": {
    "id": 12,
    "email": "renter@example.com",
    "name": "Renter Name",
    "role": "RENTER",
    "picture": "https://..."
  }
}
```

For a real deployment, keep the refresh token in a `Secure`, `HttpOnly`, `SameSite=Lax` cookie and keep the short-lived access token in application memory. Do not put passwords, Google ID tokens, or long-lived refresh tokens in `localStorage`. Add CSRF protection/origin checks to cookie-authenticated refresh and logout endpoints. Use HTTPS in production; `Secure` cookies require HTTPS.

For protected API requests, send:

```http
Authorization: Bearer <access-token>
```

On `401`, call the refresh endpoint using the HttpOnly cookie, replace the in-memory access token, and retry once. On logout, revoke/blacklist the refresh token if enabled and clear the cookie. A token blacklist migration is required when using Simple JWT's blacklist app.

## 8. Connect the React Forms

The Google React provider is installed in `frontend/`:

```bash
npm install @react-oauth/google
```

Wrap the auth routes with `GoogleOAuthProvider` using `import.meta.env.VITE_GOOGLE_CLIENT_ID`, then render `GoogleLogin`. POST only the returned credential to Django. Existing accounts receive a session immediately; a new account receives a challenge ID and enters the OTP/name/password screen:

```jsx
<GoogleLogin
  onSuccess={async ({ credential }) => {
    const response = await fetch('/api/auth/google/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ credential }),
    })
    const data = await response.json()
    if (!response.ok) throw new Error(data.detail || 'Google sign-in failed')
    if (data.verification_required) {
      setGoogleRegistrationChallenge(data)
      return
    }
    setAccessToken(data.access)
    setUser(data.user)
  }}
  onError={() => setAuthError('Google sign-in failed. Please try again.')}
/>
```

Use the same fetch pattern in the existing form submit handlers, replacing the timeout/success placeholder:

- Sign up: `POST /api/auth/register/` with `{ name, email, password }`.
- Verify local signup: `POST /api/auth/register/verify/` with `{ challenge_id, otp }`.
- Sign in: `POST /api/auth/login/` with `{ email, password }`.
- Forgot password: `POST /api/auth/password/forgot/` with `{ email }`, then `POST /api/auth/password/reset/` with `{ challenge_id, otp, password }`.
- Resend any OTP: `POST /api/auth/otp/resend/` with `{ challenge_id }`.
- New Google registration: `POST /api/auth/google/complete/` with `{ challenge_id, otp, name, password }`; resend with `POST /api/auth/google/resend/` and `{ challenge_id }`.
- On `201`/`200`, store the returned safe user profile in an `AuthContext`, keep the access token in memory, and navigate to the next page.
- On non-2xx responses, display the backend's safe validation message inline. Never display raw stack traces.
- Send `credentials: 'include'` when refresh/logout relies on the HttpOnly cookie.

The development proxy in `frontend/vite.config.js` forwards `/api` requests to Django without hard-coding the backend host in React:

```js
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8000',
    },
  },
})
```

The Django API routes must use the same `/api/...` prefix. In production, configure the web server to proxy `/api` to Django or set a public API base URL through a Vite environment variable.

## 9. Verify the Full Flow

1. Confirm PostgreSQL is running and the values in `backend/.env` are correct.
2. Run `python manage.py migrate` and start Django with `python manage.py runserver` from `backend/`.
3. Start React with `npm run dev` from `frontend/`; confirm the proxy target and Google authorized origin match the actual frontend URL. Vite may choose another port if `5173` is busy.
4. Register with a new email. Confirm the API responds `202`, sends an OTP, and creates no account until verification. Then confirm the API responds `201` and the stored password is a Django hash.
5. Sign out and sign in with the same credentials. Confirm an incorrect password returns `401` and creates no session.
6. Sign in with Google. Confirm an existing user is signed in directly. For a new email, confirm an OTP is sent, no account is created before verification, invalid/expired codes are rejected, and successful verification creates exactly one linked account.
7. Request a password reset for both a registered and unregistered email. Confirm responses are indistinguishable, then verify a valid code changes the registered user's password.
8. Check protected endpoints reject requests without an access token and accept `Authorization: Bearer ...` with a valid token.

## Production Checklist

- Replace the checked-in development `SECRET_KEY`, set `DEBUG=False`, configure `ALLOWED_HOSTS`, and use HTTPS.
- Keep Google client secrets and database credentials on the server; rotate any credential that has been committed or shared.
- Validate passwords, rate-limit authentication/OTP endpoints, use generic login and reset-request messages, and log security events without logging tokens, OTPs, passwords, or email addresses.
- Return only necessary profile fields; do not serialize the model wholesale.
- Enforce unique normalized emails and Google `sub` values at the database level.
- Configure CORS/CSRF intentionally; do not use wildcard origins with credentials.
- Confirm SMTP credentials and deliverability, and use email verification and account recovery before treating email/password accounts as production-ready.