# Phase 2: Authentication and Account Security

## Date Range

November 26–27, 2026 (`+05:45` commit timestamps).

## Purpose

The commits move the initial auth interface toward real Django-backed identity: Google sign-in, verified registration, password recovery, and reusable JWT sessions. The history also shows the auth setup note being consolidated into the current Gmail OTP guide.

## Development History

1. `5f975d6` (Nov 26, **Add user model enhancements and Google registration functionality**) adds unique email and Google identity fields, the Google registration challenge, auth routes, backend Google/JWT/email configuration, and the first connected React auth flow.
2. `51d88b5` (Nov 26, **Enhance user registration and password reset flow**) generalizes the challenge for email registration and password reset, adds verification and reset routes, and builds the corresponding OTP screens.
3. `65b2f1f` (Nov 27, **oogle OAuth + Gmail SMTP + OTP verification + Django authentication completed**) tightens the server-side Google and Gmail flow, adds `.env.example`, updates tests, and replaces the temporary root setup guide with `documentation/01_GOOGLE_AUTHENTICATION_AND_GMAIL_OTP.md`.
4. `725186b` (Nov 27, **Update compiled Python files for views and settings**) changes tracked compiled artifacts only; it does not introduce a user-facing feature.

The available `01-Gmail-Authentication-And-Sign-In-and-Sign-Up` branch ref points at `65b2f1f`.

## Features Implemented

- Email/password account registration verified through a mailed OTP; the account is created only after verification.
- Google sign-in and a separate OTP-verified flow for new Google-linked registrations.
- Password reset through an emailed OTP, with generic responses for known and unknown account emails.
- Email validation, password validation, OTP expiry/attempt/resend controls, and refresh-token rotation/blacklisting in the current implementation.
- Access JWT responses and refresh JWTs in an HTTP-only cookie; React keeps access state in memory and requests refresh on startup.
- Authenticated profile read/update and sign-out.

## Backend Changes

The custom [User model](../backend/apps/accounts/models.py) includes unique email, Google subject/picture, role, phone, profile image, and verification state. The same file contains `GoogleRegistrationChallenge`, which later serves Google registration, email registration, and password reset.

Auth endpoints are mounted under `/api/auth/`: registration and verification, login, Google sign-in/completion/resend, password forgot/reset, OTP resend, `/me/`, refresh, and logout. The current implementation is in [accounts/urls.py](../backend/apps/accounts/urls.py) and [accounts/views.py](../backend/apps/accounts/views.py). `settings.py` configures PostgreSQL, Simple JWT, CORS/CSRF origins, Google client ID, and Gmail SMTP using environment variables.

Migrations `0002`, `0003`, and `0004` extend the original account schema for Google identity and the OTP challenge. The old `AUTHENTICATION_SETUP.md` was removed when the focused guide was added to `documentation/`.

## Frontend Changes

The auth UI and a small `window.history` pathname router live in [frontend/src/App.jsx](../frontend/src/App.jsx). It contains email signup/sign-in, Google login, registration OTP, password reset, and profile/session flows. `@react-oauth/google` supplies the browser credential; Django verifies it. `frontend/vite.config.js` proxies `/api` to the local backend.

## Important Files

- [backend/apps/accounts/models.py](../backend/apps/accounts/models.py): `User` and OTP challenge schema.
- [backend/apps/accounts/views.py](../backend/apps/accounts/views.py): auth validation, OTP, Google verification, and session endpoints.
- [backend/apps/accounts/urls.py](../backend/apps/accounts/urls.py): auth routes.
- [backend/apps/accounts/migrations/](../backend/apps/accounts/migrations/): account schema changes.
- [backend/config/settings.py](../backend/config/settings.py): environment-driven database, JWT, CORS, Google, and email settings.
- [backend/.env.example](../backend/.env.example): variable names and example configuration; values are not reproduced here.
- [frontend/src/App.jsx](../frontend/src/App.jsx): auth screens, route state, and session handling.
- [Authentication guide](01_GOOGLE_AUTHENTICATION_AND_GMAIL_OTP.md): detailed current flow and setup.

## Verification

Current `backend/apps/accounts/tests.py` covers email OTP registration, login/profile, password reset, refresh/logout, and Google cases. The full current Django suite discovered 51 tests during this review but did not execute because PostgreSQL denied test-database creation. The authentication guide notes tests use mocked Google verification and in-memory email; they do not prove external Gmail delivery. No historical test-pass result is inferred from commit messages.

## Current Status

The auth flow is present in current backend and frontend source. Gmail delivery depends on local SMTP configuration; Google sign-in additionally depends on matching OAuth client configuration. Automated backend execution remains unverified in this environment due to the test database permission failure.

## Dependencies and Next Phase

Shop approval and role-aware marketplace access build on authenticated users and the `CUSTOMER`/`SHOP_OWNER` roles; those workflows are introduced in [Phase 4](PHASE-04-shop-approval-and-vehicle-marketplace.md). The landing/profile UI work overlaps chronologically and is documented in [Phase 3](PHASE-03-landing-page-and-account-shell.md).

## Evidence

- `5f975d6` — 2026-11-26 — `Add user model enhancements and Google registration functionality`.
- `51d88b5` — 2026-11-26 — `Enhance user registration and password reset flow`.
- `65b2f1f` — 2026-11-27 — `oogle OAuth + Gmail SMTP + OTP verification + Django authentication completed`.
- `725186b` — 2026-11-27 — `Update compiled Python files for views and settings`.
- Current source: [accounts models](../backend/apps/accounts/models.py), [accounts views](../backend/apps/accounts/views.py), [auth tests](../backend/apps/accounts/tests.py), [React auth app](../frontend/src/App.jsx).