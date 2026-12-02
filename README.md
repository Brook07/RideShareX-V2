# RideShareX V2

RideShareX is a vehicle-rental marketplace connecting customers with rental shops. Customers can browse approved-shop vehicles and request rentals; shop owners apply for approval, manage listings, and respond to booking requests.

## Current Features

- Email/password registration and password reset with email OTP verification; Google sign-in and registration are also implemented.
- Rental-shop applications with staff review and approval.
- Vehicle listings with photos, specifications, search, category and price filters, and availability filtering.
- Customer booking requests, owner accept/decline actions, booking history, and status-based dashboards.
- In-app booking notifications and best-effort booking email notifications.

Payment processing and customer reviews are not implemented in the current code. The `payments` and `reviews` Django apps are scaffolding only.

## Technology

- Backend: Django, Django REST Framework, PostgreSQL, Simple JWT, and Gmail SMTP for OTP and booking email.
- Frontend: React, Vite, JavaScript, and `@react-oauth/google` for Google sign-in.
- Development API integration: Vite proxies `/api` requests to Django at `http://127.0.0.1:8000`.

## Repository Layout

```text
backend/       Django project, API apps, migrations, and media
frontend/      React/Vite application
documentation/ Project history and implementation guides
```

The main backend apps are `accounts`, `vehicles`, and `bookings`. `payments` and `reviews` currently contain placeholder modules. Frontend page components live in `frontend/src/pages`; `frontend/src/App.jsx` provides the pathname-based navigation and session state.

## Local Setup

Requirements: Python with `pip`, Node.js with npm, and a running PostgreSQL database. The backend reads `backend/.env` and then `backend/.env.local` (the latter takes precedence). Create `backend/.env` from `backend/.env.example` if it does not already exist, then configure the variables listed below. Do not commit credentials.

Start the backend from the repository root:

```bash
cd backend
python -m venv ~/.venvs/ridesharex
source ~/.venvs/ridesharex/bin/activate
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

Start the frontend in a second terminal:

```bash
cd frontend
npm ci
npm run dev
```

Vite serves the frontend on its default development port and proxies API requests to Django on port 8000. Email/password registration and password reset need Gmail SMTP credentials; Google sign-in additionally needs a Google OAuth client ID configured for both the backend and frontend. Without the frontend client ID, the email/password screens remain available and Google sign-in is disabled.

## Environment Variables

Names and purposes are based on `backend/config/settings.py`, `backend/.env.example`, and frontend source. No values are included here.

| Variable | Purpose |
| --- | --- |
| `DJANGO_SECRET_KEY` or `SECRET_KEY` | Django signing key. |
| `DEBUG` | Enables or disables Django debug mode. |
| `ALLOWED_HOSTS` | Comma-separated Django host allowlist. |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT` | PostgreSQL connection configuration. |
| `CORS_ALLOWED_ORIGINS` | Comma-separated allowed browser origins; also used for trusted CSRF origins. |
| `GOOGLE_OAUTH_CLIENT_ID` or `GOOGLE_CLIENT_ID` | Backend Google ID-token audience. |
| `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD` | Gmail SMTP sender account and app password. |
| `VITE_GOOGLE_CLIENT_ID` | Google OAuth client ID used by the React client. |

Use production-grade secret, host, cookie, and transport settings before any production deployment. This repository does not include deployment configuration, so a deployed environment cannot be verified from the checkout.

## Documentation

- [Documentation index](documentation/README.md)
- [Project history](documentation/PROJECT_HISTORY.md)
- [Google authentication and Gmail OTP guide](documentation/01_GOOGLE_AUTHENTICATION_AND_GMAIL_OTP.md)

The history index links to each phase document in chronological order.

## Verification and Limitations

The repository includes Django tests for accounts, shop approval, vehicles, and bookings, but no frontend test script is defined. During documentation review, Django discovered 51 tests but could not create its PostgreSQL test database because the configured database user lacks permission to create databases. The Vite production build completed; Oxlint reported two React effect warnings in booking page components.

Booking lifecycle updates are reconciled during booking API requests; no background worker or scheduled job is configured. Notification refresh in the browser is periodic rather than push-based. Payment processing, reviews, and deployment are not verifiable as implemented features.
