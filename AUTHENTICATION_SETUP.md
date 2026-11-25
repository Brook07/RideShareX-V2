# RideShareX Authentication Setup

This guide explains how to make the current React signup/signin screens work with the Django REST API, persist local and Google accounts in PostgreSQL, and issue application sessions.

## Current State

- The frontend forms validate fields, but successful submission only displays a placeholder message. The Google button is also a placeholder.
- `backend/config/urls.py` currently exposes only Django admin. `backend/apps/accounts/views.py` has no API views.
- The project already uses a custom `apps.accounts.User` model and sets `AUTH_USER_MODEL = 'accounts.User'`.
- Django REST Framework and `django-allauth` are listed as dependencies, but allauth is not configured in `INSTALLED_APPS` or URLs. The approach below uses a small REST API and Google ID-token verification; it does not require allauth.
- Settings reference Simple JWT, but `djangorestframework-simplejwt` is missing from `backend/requirements.txt`.

## Recommended Flow

```text
React form or Google button
        │  email/password OR Google ID token
        ▼
Django REST API validates the request
        │
        ├── local: Django create_user() hashes the password
        └── Google: verify ID token, then find/create User by Google subject
        │
        ▼
PostgreSQL stores the User; Django returns a short-lived access JWT
```

Never trust a name, email, or profile image sent by the browser as proof of identity. For Google sign-in, send the Google credential to Django and verify it there before creating or logging in a user.

## 1. Configure Google OAuth

1. In Google Cloud Console, create/select a project and configure the OAuth consent screen.
2. Create an OAuth client with application type **Web application**.
3. Add the frontend origin to **Authorized JavaScript origins**, for example `http://localhost:5173`, plus the deployed origin later.
4. If using the popup flow from `@react-oauth/google`, a redirect URI is not normally needed. If you choose redirect UX, add the exact callback URI shown by that flow.
5. Copy the **Client ID**. The client ID is public and belongs in the React app. Do not put the client secret in frontend code or commit it to git.

Create environment files that are excluded from git. Keep backend and frontend variables in their respective project directories:

`backend/.env`:

```dotenv
GOOGLE_OAUTH_CLIENT_ID=your-client-id.apps.googleusercontent.com
DJANGO_SECRET_KEY=replace-with-a-long-random-secret
DEBUG=True
ALLOWED_HOSTS=localhost,127.0.0.1
DB_NAME=your_database
DB_USER=your_database_user
DB_PASSWORD=your_database_password
DB_HOST=127.0.0.1
DB_PORT=5432
```

`frontend/.env`:

```dotenv
VITE_GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
```

The Google client ID may be the same in both files. The client secret must never be exposed to Vite.

## 2. Install Backend Dependencies

From `backend/`, install the JWT and Google token-verification libraries:

```bash
pip install djangorestframework-simplejwt google-auth
```

Add these packages to `backend/requirements.txt` so another environment can reproduce the setup:

```text
djangorestframework-simplejwt
google-auth
```

If refresh-token blacklisting will be used for logout, add `rest_framework_simplejwt.token_blacklist` to `INSTALLED_APPS` and run migrations.

## 3. Fix Django Settings

In `backend/config/settings.py`:

1. Read `SECRET_KEY`, `DEBUG`, and `ALLOWED_HOSTS` from environment variables. This repository currently has a hard-coded development secret; rotate it before deployment.
2. Keep one `MIDDLEWARE` declaration. The current file assigns it twice, so the second declaration overrides the first and removes CORS middleware. Put CORS before `CommonMiddleware`:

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

3. Read the Google client ID and database values from the environment:

```python
GOOGLE_OAUTH_CLIENT_ID = os.environ['GOOGLE_OAUTH_CLIENT_ID']
```

4. Keep the existing `AUTH_USER_MODEL` setting. Configure JWT authentication as the default, and use `AllowAny` only on registration, login, Google login, and refresh endpoints:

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

Before adding the unique email constraint to a database with existing users, normalize email addresses and resolve duplicate or blank emails. Then create and apply the migration:

```bash
cd backend
python manage.py makemigrations accounts
python manage.py migrate
```

## 5. Add Account API Endpoints

Suggested routes in `backend/config/urls.py`:

| Method | Route | Purpose | Public? |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register/` | Create email/password account | Yes |
| `POST` | `/api/auth/login/` | Verify email/password | Yes |
| `POST` | `/api/auth/google/` | Verify Google credential; find/create account | Yes |
| `GET` | `/api/auth/me/` | Return the signed-in user's safe profile | No |
| `POST` | `/api/auth/refresh/` | Issue a new access token | Yes, refresh credential required |
| `POST` | `/api/auth/logout/` | Revoke/clear refresh session | Yes, refresh credential required |

Registration should validate all fields on the server, call Django's `validate_password`, and create users through the manager so passwords are hashed:

```python
User.objects.create_user(
    username=email,  # AbstractUser requires a unique username in this project
    email=email,
    first_name=first_name,
    last_name=last_name,
    password=password,
)
```

Normalize emails with `strip().lower()`. Return `409 Conflict` for an already-used email and never return the `password` field. The `confirm` password and terms checkbox are frontend concerns; the backend still validates name, email, and password.

For login, use Django authentication rather than comparing password strings:

```python
user = authenticate(request, username=email, password=password)
if user is None:
    return Response({'detail': 'Invalid email or password.'}, status=401)
```

Since this custom model currently logs in by `username`, using the normalized email as both `username` and `email` keeps the first version simple. If you later allow usernames unrelated to email, add an email-authentication backend.

## 6. Verify Google Credentials on Django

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
2. Otherwise, check whether the normalized email is already registered locally. Do not silently link accounts solely because the email strings match. Ask the person to sign in to the existing account and implement explicit, authenticated account linking.
3. If it is a new email, create a user with `create_user(username=email, email=email, password=None)`, set `google_sub` and `google_picture_url`, and save. `password=None` creates an unusable password, so the Google account cannot be used with a guessed local password.
4. Handle uniqueness conflicts from simultaneous first sign-ins by re-reading the user by `google_sub`.

Google's verifier checks token signature, expiry, issuer, and audience. Reject missing/invalid credentials and never accept a browser-supplied `email_verified` flag as a substitute.

## 7. Issue and Store Sessions Safely

After register, login, or Google verification, issue a Simple JWT access token and return a **safe user payload**, for example:

```json
{
  "access": "<short-lived-access-token>",
  "user": {
    "id": 12,
    "email": "renter@example.com",
    "name": "Renter Name",
    "role": "RENTER"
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

Install the Google React provider in `frontend/`:

```bash
npm install @react-oauth/google
```

Wrap the auth routes with `GoogleOAuthProvider` using `import.meta.env.VITE_GOOGLE_CLIENT_ID`, then render `GoogleLogin`. On success, POST only the returned credential to Django:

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
    setAccessToken(data.access) // keep short-lived token in auth state/memory
    setUser(data.user)
  }}
  onError={() => setAuthError('Google sign-in failed. Please try again.')}
/>
```

Use the same fetch pattern in the existing form submit handlers, replacing the timeout/success placeholder:

- Sign up: `POST /api/auth/register/` with `{ name, email, password }`.
- Sign in: `POST /api/auth/login/` with `{ email, password }`.
- On `201`/`200`, store the returned safe user profile in an `AuthContext`, keep the access token in memory, and navigate to the next page.
- On non-2xx responses, display the backend's safe validation message inline. Never display raw stack traces.
- Send `credentials: 'include'` when refresh/logout relies on the HttpOnly cookie.

Add a development proxy in `frontend/vite.config.js` so browser requests to `/api` reach Django without hard-coding the backend host in React:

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
4. Register with a new email. Confirm the API responds `201`, a user row appears in PostgreSQL, and the database `password` value is a Django hash, not the submitted password.
5. Sign out and sign in with the same credentials. Confirm an incorrect password returns `401` and creates no session.
6. Sign in with Google. Confirm the API rejects a missing, expired, wrong-audience, or invalid credential; verify a valid credential creates exactly one row and a repeat sign-in reuses it.
7. Check protected endpoints reject requests without an access token and accept `Authorization: Bearer ...` with a valid token.

## Production Checklist

- Replace the checked-in development `SECRET_KEY`, set `DEBUG=False`, configure `ALLOWED_HOSTS`, and use HTTPS.
- Keep Google client secrets and database credentials on the server; rotate any credential that has been committed or shared.
- Validate passwords, rate-limit registration/login/Google endpoints, use generic login failure messages, and log security events without logging tokens or passwords.
- Return only necessary profile fields; do not serialize the model wholesale.
- Enforce unique normalized emails and Google `sub` values at the database level.
- Configure CORS/CSRF intentionally; do not use wildcard origins with credentials.
- Set up account recovery and email verification before treating email/password accounts as production-ready.