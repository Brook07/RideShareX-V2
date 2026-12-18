# RideShareX V2

RideShareX is a vehicle-rental marketplace connecting customers with rental shops. Customers can browse approved-shop vehicles and request rentals; shop owners apply for approval, manage listings, and respond to booking requests.

Customers discover vehicles, compare rental options, request bookings, pay approved bookings, and track their payment history. Shop owners apply for approval, manage vehicles, and handle booking requests. Administrators review shops and oversee marketplace operations.

## Current Features

- Email/password registration and password reset with email OTP verification; Google sign-in and registration are also implemented.
- Rental-shop applications with staff review and approval.
- Vehicle listings with photos, specifications, search, category and price filters, and availability filtering.
- Optional location-based discovery with address/map selection, nearby vehicle recommendations, shop details, distance sorting, synchronized OpenStreetMap markers, and directions links.
- Customer booking requests, owner accept/decline actions, booking history, and status-based dashboards.
- Owner approval now moves bookings to an `approved` payment-pending state with a separate 15-minute deadline; an internal service confirms only a verified successful payment.
- In-app booking notifications and best-effort booking email notifications.
- eSewa sandbox checkout foundation and server-side integration: payment attempts, signed checkout fields, customer checkout/history APIs, signed callbacks, direct transaction verification, and verified booking confirmation.

Customer reviews are not implemented; the `reviews` Django app remains scaffolding. eSewa sandbox transactions have not been completed end to end. Refunds remain future work and are not implied by cancellation.

## Technology

- Backend: Django, Django REST Framework, PostgreSQL, Simple JWT, and Gmail SMTP for OTP and booking email.
- Frontend: React, Vite, JavaScript, and `@react-oauth/google` for Google sign-in.
- Maps: Leaflet and React Leaflet with OpenStreetMap tiles; address lookup uses the configured geocoding provider.
- Development API integration: Vite proxies `/api` requests to Django at `http://127.0.0.1:8000`.

## Booking and Payment Lifecycle

An owner approval moves a customer booking from `PENDING` to `APPROVED`; the booking reserves its dates and starts a separate 15-minute payment window. The customer can initiate eSewa checkout while that window remains open. RideShareX confirms a booking only after Django verifies a matching `COMPLETE` transaction with eSewa. Rejected, cancelled, and expired bookings do not block future date requests. Payment state is stored separately from booking state. Payment status can be `PENDING`, `SUCCESS`, `FAILED`, `EXPIRED`, or `VERIFICATION_REQUIRED`.

The payment flow uses eSewa ePay Web Checkout in sandbox mode. Django signs the form values; React receives only the checkout URL and signed public fields. eSewa's browser return is treated as an indication to check status. Django verifies the callback signature and requests transaction status directly from eSewa before recording success. Customers can also request a status check and view their payment history. Owners can see awaiting-payment and paid bookings but cannot change payment state.

The booking expiry reconciliation runs when booking APIs are accessed. No scheduler is configured. A verified payment that arrives after cancellation or expiry is retained and marked for manual resolution; the booking is never restored automatically. Cancellation does not perform or imply a refund.

## Repository Layout

```text
backend/       Django project, API apps, migrations, and media
frontend/      React/Vite application
documentation/ Project history and implementation guides
```

The main backend apps are `accounts`, `vehicles`, `bookings`, and `payments`. Payments exposes checkout, callback, verification, and customer history APIs; `reviews` remains a placeholder. Frontend page components live in `frontend/src/pages`; `frontend/src/App.jsx` provides the pathname-based navigation and session state.

## Local Setup

Requirements: Python with `pip`, Node.js with npm, and a running PostgreSQL database. The backend reads `backend/.env` and then `backend/.env.local`; variables exported by the process take precedence over both files. Create `backend/.env` from `backend/.env.example` if it does not already exist, then configure the variables listed below. Do not commit credentials.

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
| `VITE_OSM_TILE_URL`, `VITE_MAP_ATTRIBUTION` | Frontend map tile URL template and visible attribution. |
| `GEOCODING_SEARCH_URL`, `GEOCODING_REVERSE_URL`, `GEOCODING_USER_AGENT` | Backend address lookup provider endpoints and identifying user-agent. |
| `REDIS_URL` | Optional shared cache for geocoding response caching and global provider rate limiting in multi-worker deployments. |
| `ESEWA_PRODUCT_CODE`, `ESEWA_SECRET_KEY` | Backend-only eSewa merchant code and signing key; use `EPAYTEST` and the official sandbox secret for local sandbox work. |
| `ESEWA_FORM_URL`, `ESEWA_STATUS_URL` | eSewa ePay sandbox form and transaction-status endpoints. |
| `ESEWA_STATUS_TIMEOUT` | Backend timeout in seconds for status verification requests. |
| `BACKEND_PUBLIC_URL`, `FRONTEND_BASE_URL` | Public backend callback base and fixed frontend return base for eSewa checkout. |

Use production-grade secret, host, cookie, and transport settings before any production deployment. This repository does not include deployment configuration, so a deployed environment cannot be verified from the checkout.

## Documentation

- [Documentation index](documentation/README.md)
- [Location-based discovery (Phases 4–6)](documentation/PHASE-09-LOCATION-BASED-DISCOVERY.md)
- [Location-based discovery (Phase 7)](documentation/PHASE-10-LOCATION-BASED-DISCOVERY-PHASE-7.md)
- [Project history](documentation/PROJECT_HISTORY.md)
- [Cloud deployment guide](documentation/DEPLOYMENT-GUIDE.md) for Vercel, Railway, and Render.
- [Google authentication and Gmail OTP guide](documentation/01_GOOGLE_AUTHENTICATION_AND_GMAIL_OTP.md)

The history index links to each phase document in chronological order.

## Verification and Limitations

The repository includes Django tests for accounts, shop approval, vehicles, bookings, and payments, plus focused Vitest/React Testing Library coverage. For location discovery, Django checks and three database-free geographic tests pass; eight focused location frontend tests pass. The full frontend run has one existing `OwnerBookingManager` failure (expected “Awaiting customer payment” heading missing; 12 other tests pass). A database-backed API test could not run because this workspace could not connect to PostgreSQL/create the test database. Lint passes with existing effect and ref warnings elsewhere, and the production build passes with Vite's main-chunk size advisory. See the [Phase 7 location guide](documentation/PHASE-10-LOCATION-BASED-DISCOVERY-PHASE-7.md) for exact verification limits.

Booking lifecycle and payment-window expiry are reconciled during booking API requests; no background worker or scheduled job is configured. Notification refresh in the browser is periodic rather than push-based. No live eSewa sandbox transaction has been completed. Reviews, refunds, and deployment are not implemented or verified. See [Phase 7](documentation/PHASE-07-PAYMENT-FOUNDATION-AND-BOOKING-LIFECYCLE.md) and [Phase 8](documentation/PHASE-08-ESEWA-CHECKOUT-AND-VERIFICATION.md) for implementation details and test limitations.

## Testing

Run backend checks and tests from `backend/` after installing `requirements.txt` and configuring a PostgreSQL test role with permission to create the test database:

```bash
python manage.py check
python manage.py makemigrations --check --dry-run
python manage.py test apps.payments apps.bookings
python manage.py test
```

Run frontend verification from the repository root:

```bash
npm --prefix frontend test
npm --prefix frontend run lint
npm --prefix frontend run build
```

For sandbox testing, configure the `ESEWA_*` backend variables with eSewa UAT values and set `BACKEND_PUBLIC_URL` to an HTTPS callback host reachable by eSewa. Keep the secret in the backend environment only. Complete the booking/approval/checkout/return sequence and confirm the server status response and payment history before describing sandbox integration as tested. The eSewa sample request signature in the published documentation conflicts with an independent HMAC calculation; verify it against the gateway before use.
