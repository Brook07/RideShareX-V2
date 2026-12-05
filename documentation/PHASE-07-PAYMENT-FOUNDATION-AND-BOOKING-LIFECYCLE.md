# Phase 7 — Payment Foundation and Booking Lifecycle

## Status

Historical report for completion of Phases 1–2. The subsequent Phase 3–4 implementation and Phase 5 quality review are documented in [Phase 8](PHASE-08-ESEWA-CHECKOUT-AND-VERIFICATION.md) and the `ESEWA-PHASE-*` reports. The database application status for the new Phase 5 constraint migration remains unverified.

## Phase 1 — Payment Foundation

Implemented in the existing `apps.payments` app:

- `Payment` stores a protected booking relation, provider (`ESEWA`), unique transaction UUID, exact `Decimal` amount, currency (`NPR`), internal statuses (`PENDING`, `SUCCESS`, `FAILED`, `EXPIRED`, `VERIFICATION_REQUIRED`), gateway reference/status, expiry, verification, and audit timestamps.
- Conditional database unique constraints allow multiple historical attempts but limit each booking to one active attempt and one successful payment. The active constraint covers `PENDING` and `VERIFICATION_REQUIRED`.
- `apps/payments/services.py` generates the ordered ePay request signature with HMAC-SHA256/Base64 and builds the required form fields. It reads the key only from Django settings; no checkout endpoint or React redirect exists yet.
- Sandbox environment names and safe placeholders were added to `backend/.env.example`; the developer's `backend/.env` was not read or modified.

Migration: `apps/payments/migrations/0001_initial.py` was generated, inspected, and applied to the configured development database.

### Signature Reference Discrepancy

The eSewa page displays the input `total_amount=100,transaction_uuid=11-201-13,product_code=EPAYTEST` and prints a sample Base64 signature. An independent HMAC-SHA256 calculation using the vendor-published UAT key and that message produces a different signature. The signer uses the documented algorithm and field order; the discrepancy still requires sandbox validation. The vendor key is intentionally omitted from this repository documentation.

## Phase 2 — Booking Lifecycle

Implemented states: `pending` → `approved` → `confirmed`, while retaining existing `rejected`, `cancelled`, `expired`, `ongoing`, and `completed` states.

- Owner acceptance now changes `pending` to `approved`, sets `payment_expires_at` to 15 minutes from approval, and notifies the customer that payment is required. The original `expires_at` and five-minute pending-request behavior remain separate and unchanged.
- Approved bookings block overlapping requests and owner approvals, but do not set the vehicle's global `is_available` flag to false solely due to approval. Confirmed and ongoing bookings continue to drive that coarse vehicle flag.
- `refresh_booking_statuses()` expires approved bookings at the payment deadline or pickup time, changes active payment attempts to `EXPIRED`, releases the date reservation, and sends a deduplicated payment-expired notification. This reconciliation runs when booking APIs are used; there is no scheduler or background worker.
- `confirm_booking_after_payment()` is an internal service only; no public endpoint calls it in this phase. It locks vehicle, booking, and payment, requires `SUCCESS` plus `verified_at`, checks amount against the server-side quote and deadline, rejects canceled/expired bookings and conflicts, then confirms and notifies. Repeated calls are idempotent through the booking/payment state and notification uniqueness constraints.
- Customer cancellation remains available for pending, approved, and confirmed future bookings. An active payment attempt for a cancelled approved booking is changed to `VERIFICATION_REQUIRED` for later reconciliation; successful payment history is preserved, and no refund is claimed or performed.
- Payment status and `payment_expires_at` are serialized separately from booking status. The customer dashboard shows approved bookings as awaiting payment, includes the deadline and payment status, and adds an awaiting-payment count/filter. The owner portal has a separate awaiting-customer-payment group; approved bookings do not appear among upcoming confirmed rentals.
- Booking email templates now describe payment-required and payment-window-expired events.

Migration: `apps/bookings/migrations/0003_booking_payment_expires_at_alter_booking_status_and_more.py` adds the nullable deadline and status/event choices without rewriting historical booking rows. It was inspected and applied to the development database.

## Files Changed

- `backend/apps/payments/models.py`
- `backend/apps/payments/services.py`
- `backend/apps/payments/tests.py`
- `backend/apps/payments/migrations/0001_initial.py`
- `backend/config/settings.py`
- `backend/.env.example`
- `backend/apps/bookings/models.py`
- `backend/apps/bookings/services.py`
- `backend/apps/bookings/views.py`
- `backend/apps/bookings/serializers.py`
- `backend/apps/bookings/notifications.py`
- `backend/apps/bookings/tests.py`
- `backend/apps/bookings/templates/bookings/email.txt`
- `backend/apps/bookings/migrations/0003_booking_payment_expires_at_alter_booking_status_and_more.py`
- `frontend/src/pages/CustomerHub.jsx`
- `frontend/src/pages/CustomerHub.test.jsx`
- `frontend/src/pages/CustomerHub.css`
- `frontend/src/pages/OwnerBookingManager.jsx`
- `frontend/src/pages/OwnerBookingManager.test.jsx`
- `frontend/src/pages/ShopPortal.css`
- `frontend/package.json`
- `frontend/vite.config.js`
- `README.md`
- `documentation/README.md`
- `documentation/ESEWA-EPAY-SANDBOX-INTEGRATION-PLAN.md`

No checkout routes, callbacks, refunds, external HTTP verification, or frontend payment redirect have been added.

## Verification Results

| Check | Result |
| --- | --- |
| `python manage.py check` | Passed: no Django system-check issues. |
| `python manage.py makemigrations --check --dry-run` | Passed: no model changes missing migrations. |
| `python manage.py migrate payments` | Passed: `payments.0001_initial` applied. |
| `python manage.py migrate bookings` | Passed: `bookings.0003_booking_payment_expires_at_alter_booking_status_and_more` applied. |
| Official-input HMAC via the implementation | Passed against an independent Python/OpenSSL calculation; see signature discrepancy above. |
| `python manage.py test apps.payments.tests.EsewaSignatureTests` | Passed: 3 database-free signature tests. |
| Full Django test suite | Not executed. The runner discovered 67 tests but could not create the PostgreSQL test database (`permission denied to create database`). No other backend tests are claimed as passing. |
| `npm --prefix frontend test` | Passed: 4 tests across customer and owner booking-state components. |
| `npm --prefix frontend run build` | Passed. |
| `npm --prefix frontend run lint` | Completed with 3 warnings: two existing React effect warnings in booking pages and one unused `CategoryFloatCards` component. |
| eSewa sandbox end-to-end checkout | Not run; checkout and verification endpoints do not exist yet. |

Django startup also emitted `python-dotenv` parse warnings for several lines of the existing local environment file. Its contents were not inspected, included, or modified. Review it locally without sharing credentials before configuring the eSewa sandbox variables.

## Remaining Issues and Next Phase

- Grant a dedicated least-privilege development test role permission to create test databases, or configure an isolated test database; do not make the application role a superuser.
- Fix/validate the local dotenv formatting without exposing its contents.
- Add Phase 3 backend checkout creation, eSewa status API verification, signed callback parsing, ownership-scoped payment history, timeouts, idempotency, and reconciliation. The browser redirect alone must never confirm payment.
- Add Phase 4 customer checkout form submission and payment-history/status UI.
- Establish refund/cancellation policy. A successful eSewa payment is preserved on later booking cancellation; refunds are not implemented.
- Grant a dedicated least-privilege development test role permission to create test databases, then run all 67 backend regression tests. The three isolated signature tests do not cover the database-backed payment constraints or booking lifecycle.
- Expand frontend coverage beyond the four focused approved/unpaid display tests.
- Test the HMAC request and response vectors against the live eSewa sandbox because the documentation's displayed sample signature conflicts with an independent calculation.

**Recommended next milestone:** Phase 3 — eSewa ePay sandbox checkout initiation and backend transaction verification.
