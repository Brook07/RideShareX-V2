# RideShareX V2 — Payment Foundation & Booking Lifecycle Implementation

> Historical implementation brief. Phases 1–4 are now implemented in the repository; consult [Phase 8](PHASE-08-ESEWA-CHECKOUT-AND-VERIFICATION.md) for the current checkout and verification status. No live eSewa sandbox transaction has been completed.

Implement Phase 1 and Phase 2 of the eSewa sandbox payment integration in my existing RideShareX V2 project.

**Tech stack:**

- Backend: Django + Django REST Framework
- Frontend: React
- Database: PostgreSQL
- Payment provider: eSewa ePay Sandbox

Official documentation:
https://developer.esewa.com.np/pages/Introduction
https://developer.esewa.com.np/pages/Epay

The architecture inspection has already been completed. Read the existing project files and follow the findings from that inspection before making changes.

Do not rebuild existing functionality.

---

# PHASE 1 — PAYMENT FOUNDATION

## Current Implementation Status

Phases 1–4 are implemented in the repository. The current routes, customer/owner UI, provider verification safeguards, signature discrepancy, and verification limits are documented in [Phase 8](PHASE-08-ESEWA-CHECKOUT-AND-VERIFICATION.md). The status below remains an integration design/reference; no live sandbox transaction has been completed.

## 1. Payment model

Implement the Payment model inside the existing Django payments app.

Include:

- Booking foreign key
- Payment provider (ESEWA)
- Unique transaction UUID
- Exact Decimal payment amount
- Currency (NPR)
- Internal payment status
- Gateway transaction reference
- Gateway status
- Expiry timestamp
- Verification timestamp
- Created and updated timestamps

Support multiple historical payment attempts for a booking.

Add database constraints to prevent:

- Duplicate transaction UUIDs.
- Multiple active payment attempts for one booking.
- Multiple successful payments for one booking.

Use conditional unique constraints where supported by the existing database.

## 2. Payment statuses

Implement:

- PENDING
- SUCCESS
- FAILED
- EXPIRED
- VERIFICATION_REQUIRED

Keep payment status independent of booking status.

## 3. eSewa signature service

Create a dedicated service module responsible for:

- HMAC-SHA256 signature generation.
- Base64 signature encoding.
- Correct eSewa signed-field ordering.
- Generating payment form fields.
- Keeping secret keys exclusively on the backend.

Use EPAYTEST and the official sandbox configuration.

Historical Phase 1/2 instruction: checkout and frontend integration were deferred at that milestone and are now implemented; see the Phase 8 report.

## 4. Environment configuration

Add these settings to `.env.example`:

ESEWA_PRODUCT_CODE
ESEWA_SECRET_KEY
ESEWA_FORM_URL
ESEWA_STATUS_URL
BACKEND_PUBLIC_URL
FRONTEND_BASE_URL

Never expose the existing .env contents or secret credentials.

## 5. Phase 1 testing

Write tests for:

- Correct signature generation.
- Signature changes when signed data changes.
- Transaction UUID uniqueness.
- Payment status handling.
- Database constraints.
- Decimal amount precision.

Create and apply migrations.

---

# PHASE 2 — BOOKING LIFECYCLE CHANGES

This phase is critical because the existing booking approval currently confirms bookings immediately.

Refactor the existing booking lifecycle without breaking the current marketplace.

## 1. Booking statuses

Introduce the following lifecycle:

PENDING → APPROVED → CONFIRMED

Meaning:

- PENDING: Waiting for shop owner approval.
- APPROVED: Owner accepted the booking; customer payment is pending.
- CONFIRMED: Payment has been successfully verified by the backend.

Retain existing REJECTED and CANCELLED states.

Review existing statuses and historical records before changing choices or migrations.

## 2. Owner approval behaviour

Update the owner booking acceptance logic.

Currently, accepting a booking immediately confirms it and marks the vehicle unavailable.

Change this behaviour:

When the owner accepts:

- Set booking status to APPROVED.
- Set a separate payment deadline of 15 minutes.
- Keep the booking awaiting payment.
- Do not mark the vehicle as permanently unavailable solely because of approval.
- Prevent conflicting bookings during the payment window.
- Notify the customer that payment is required.

Owner rejection should continue to work as before.

## 3. Payment confirmation behaviour

Implement a clear internal booking transition/service that allows:

APPROVED → CONFIRMED

ONLY after a verified successful payment.

For now, create the internal service method that Phase 3's eSewa verification endpoint will call.

Requirements:

- Payment must belong to the booking.
- Payment must have SUCCESS status.
- Payment amount must match the stored booking quoted_price.
- Booking must still be APPROVED.
- Booking must not be expired or cancelled.
- Prevent duplicate confirmation.
- Use database transactions and row locking where appropriate.
- Make the operation idempotent.

Do not create a public endpoint that can confirm a booking without gateway verification.

## 4. Vehicle availability and overlapping bookings

Review the existing availability logic thoroughly.

Update all relevant queries and validation to treat these statuses as blocking:

- APPROVED
- CONFIRMED

Continue to consider existing pending requests according to the project's existing conflict-prevention rules.

Important:

- An approved booking must temporarily reserve the selected vehicle and dates.
- A confirmed booking must reserve the selected vehicle and dates.
- Rejected, cancelled and expired bookings must not block availability.
- Two overlapping approved or confirmed bookings must never be accepted.
- Prevent race conditions through appropriate database locking and transactions.

Preserve the existing rental date and time conflict logic.

## 5. Payment expiry

Introduce a separate payment deadline.

Do not reuse the existing five-minute booking request expiry without understanding its current purpose.

Requirements:

- Owner approval creates a 15-minute payment window.
- If payment is not completed within the deadline, expire the approved booking.
- Release the reserved vehicle dates.
- Update any associated pending payment attempt appropriately.
- Notify the customer.
- Ensure expired bookings no longer block availability.

Use the project's existing expiry/reconciliation mechanism where possible.

Do not rely exclusively on a frontend timer to expire bookings.

If a scheduled task or periodic reconciliation mechanism does not exist, implement a safe reusable reconciliation service and document how it must be triggered.

## 6. Cancellation handling

Review existing customer and owner cancellation functionality.

Implement safe behaviour for:

- Customer cancellation before owner approval.
- Customer cancellation after approval but before payment.
- Cancellation of confirmed bookings.

For confirmed bookings, preserve the existing cancellation permissions but do not pretend that payment has been refunded.

Since refund integration is not part of this phase:

- Record the cancellation separately.
- Preserve payment history.
- Do not automatically mark a successful payment as refunded.
- Document that refunds require a separate future implementation.

Prevent cancellation and payment confirmation from racing into inconsistent states.

## 7. Notifications

Update existing in-app notifications for:

- Booking approved; payment required.
- Booking expired because payment was not completed.
- Booking confirmed after successful payment.
- Booking rejected.
- Booking cancelled.

Avoid duplicate notifications during retries or repeated service execution.

Preserve existing notification conventions and recipient permissions.

## 8. Frontend updates

Update the existing components only where necessary to reflect the new booking states.

Inspect:

- CustomerHub.jsx
- OwnerBookingManager.jsx
- Customer dashboard status counts and filters.

Customer interface:

- Show APPROVED bookings as awaiting payment.
- Show CONFIRMED bookings as paid and confirmed.
- Display the payment deadline.
- Keep existing booking details and history functional.

Owner interface:

- Show approved bookings awaiting payment separately.
- Do not display unpaid approved bookings as confirmed rentals.
- Preserve existing accept/reject and rental management functionality.

Do not implement the eSewa checkout button or payment gateway redirects yet. Those belong to Phase 3 and Phase 4.

---

# DATABASE AND SECURITY REQUIREMENTS

- Use DecimalField for all monetary values.
- Never trust payment amounts supplied by React.
- Use existing authentication and role-based permissions.
- Keep customer, owner and admin access properly scoped.
- Prevent duplicate payment confirmation.
- Prevent duplicate booking confirmation notifications.
- Use transaction.atomic() and select_for_update() where appropriate.
- Avoid holding database locks during external HTTP requests.
- Never expose payment secrets to the frontend.
- Preserve existing data and avoid destructive migrations.
- Do not introduce unnecessary dependencies.

# TESTING REQUIREMENTS

Add or update tests covering:

### Payment foundation

- Signature generation.
- Payment model constraints.
- Payment status handling.
- Decimal precision.

### Booking lifecycle

- Owner approval changes PENDING to APPROVED, not CONFIRMED.
- Owner rejection works.
- Approved bookings block overlapping dates.
- Confirmed bookings block overlapping dates.
- Cancelled and expired bookings release availability.
- Successful payment service confirms an approved booking.
- Failed, pending or expired payments cannot confirm bookings.
- Wrong payment amount cannot confirm bookings.
- Repeated confirmation does not duplicate notifications.
- Expired bookings cannot be confirmed.
- Cancellation and payment confirmation cannot create inconsistent states.

### Regression tests

Verify existing:

- Customer booking creation.
- Shop owner booking management.
- Booking history.
- Vehicle availability.
- Customer dashboard.
- Notifications.
- Authentication and role permissions.

If PostgreSQL test-database permissions prevent testing, report the limitation honestly. Do not claim tests passed if they were not executed.

# IMPLEMENTATION RULES

1. Inspect existing code before editing.
2. Follow the existing project architecture and conventions.
3. Implement Phase 1 first and validate it.
4. Then implement Phase 2.
5. Create migrations and inspect them before applying.
6. Run relevant backend and frontend tests.
7. Do not remove existing functionality to simplify the implementation.
8. Do not start Phase 3 (eSewa checkout, callbacks and transaction verification).
9. Do not commit or push changes unless explicitly requested.

# FINAL REPORT

Provide:

1. Summary of Phase 1 implementation.
2. Summary of Phase 2 implementation.
3. Files created and modified.
4. Database migrations and constraints.
5. New booking lifecycle and state transitions.
6. Vehicle availability and expiry changes.
7. Cancellation and notification changes.
8. Frontend changes.
9. Tests executed and their actual results.
10. Known limitations and outstanding issues.
11. Recommended next step: Phase 3 — eSewa checkout and backend transaction verification.

Work incrementally, prioritize data integrity, and ensure the existing RideShareX marketplace remains functional.

# eSewa ePay Sandbox Integration Plan

## Status

**Historical Phase 1/2 status.** Checkout, callbacks, transaction verification, and the customer/owner UI were subsequently implemented. Current behavior, security limitations, testing results, and the unresolved signature example are documented in [the Phase 8 report](PHASE-08-ESEWA-CHECKOUT-AND-VERIFICATION.md).

The planned gateway is **eSewa ePay Web Checkout**, not Intent Payment. The sandbox merchant product code is `EPAYTEST`.

## Existing Architecture

RideShareX uses Django REST Framework, PostgreSQL, JWT access tokens, and a React/Vite client.

- `Booking` and `BookingNotification` are defined in [backend/apps/bookings/models.py](../backend/apps/bookings/models.py).
- Booking creation, pricing, owner acceptance/rejection, cancellation, overlap checks, availability, and query-time status reconciliation are in [backend/apps/bookings/views.py](../backend/apps/bookings/views.py).
- `BookingCreateSerializer` validates dates and customer role; the server computes and stores `quoted_price`.
- `/api/bookings/` routes are registered in [backend/apps/bookings/urls.py](../backend/apps/bookings/urls.py), mounted from [backend/config/urls.py](../backend/config/urls.py).
- `BookingViewSet.get_queryset()` scopes customers to their own bookings, shop owners to bookings for their approved shop, and platform admins to all bookings. Owner actions verify shop ownership.
- Authenticated booking APIs use JWT authentication. User roles are `CUSTOMER` and `SHOP_OWNER`; staff/superusers are platform admins.
- [frontend/src/pages/CustomerHub.jsx](../frontend/src/pages/CustomerHub.jsx) owns the customer dashboard, booking list/history, and `/bookings/:id` detail view. [frontend/src/pages/OwnerBookingManager.jsx](../frontend/src/pages/OwnerBookingManager.jsx), mounted through [frontend/src/pages/ShopPortal.jsx](../frontend/src/pages/ShopPortal.jsx), handles owner responses and booking groups.
- [frontend/src/components/NotificationBell.jsx](../frontend/src/components/NotificationBell.jsx) polls the current booking notification API every 30 seconds and on window focus.
- The `apps.payments` package is registered in Django. It now contains a Payment model, initial migration, signature/form-field service, and tests, but it has no URL module or payment route in the current root URL configuration.

### Current Booking Lifecycle

A customer creates a `pending` request. An approved shop owner can accept or reject it. Acceptance now changes the booking to `approved`, starts a separate 15-minute payment deadline, and sends a payment-required notification. `confirmed` is now reserved for the internal transition after a successful, verified payment. Existing historical booking rows are not rewritten.

Booking status and payment-window expiry are reconciled during booking API requests; there is no configured background worker. The PostgreSQL test-database permission issue documented in the root README must be resolved with a least-privilege test role before the backend suite can run. Payment foundation tests exist but were blocked before execution by this permission issue.

## Proposed Booking and Payment States

Keep payment status in its own model. Add a booking state for the interval between owner approval and verified payment:

| Booking state                   | Meaning                                                                                                 |
| ------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `pending`                     | Waiting for the rental shop's decision.                                                                 |
| `approved`                    | Owner accepted; payment is due. This is not a confirmed booking.                                        |
| `confirmed`                   | The backend verified the eSewa transaction as complete.                                                 |
| Existing terminal/active states | `rejected`, `cancelled`, `expired`, `ongoing`, and `completed` retain their booking meanings. |

On owner acceptance, set `approved`, set the payment deadline using the existing request expiry field, keep the date range reserved, and notify the customer that payment is required. After verified payment, transition to `confirmed` and send the existing confirmation event. Include `approved` in overlap-blocking logic and in the availability synchronization rules where appropriate. Customer cancellation must also handle an approved-but-unpaid booking and release its reservation.

The current request TTL is five minutes, and eSewa documents a five-minute payment session. Reuse that interval for the initial sandbox plan, with a clear constant and UI countdown. On approval, reset the booking deadline to allow the customer a payment window. The final implementation should make the meaning of this deadline explicit in API/UI behavior.

### Proposed `Payment` Model

Add a provider-specific payment-attempt model in `backend/apps/payments/models.py`; do not store payment state on the booking itself.

| Field                           | Purpose                                                                                                                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `booking`                     | Foreign key to the booking, `related_name="payments"`, protected from accidental deletion. Multiple historical attempts are allowed.                                    |
| `provider`                    | Provider choice; initially `esewa`.                                                                                                                                     |
| `transaction_uuid`            | Unique per attempt, generated by Django using eSewa-compatible alphanumeric/hyphen characters.                                                                            |
| `amount`                      | Positive `DecimalField`, copied from `Booking.quoted_price`; never accepted from React.                                                                               |
| `currency`                    | `NPR` for this integration.                                                                                                                                             |
| `status`                      | Internal payment state, separate from booking status. Suggested values: `initiated`, `pending`, `succeeded`, `failed`, `cancelled`, `expired`, `ambiguous`. |
| `gateway_status`              | Last eSewa status response, such as `COMPLETE`, `PENDING`, `NOT_FOUND`, or `AMBIGUOUS`.                                                                           |
| `gateway_ref_id`              | eSewa `ref_id`, when returned by the transaction-status API.                                                                                                            |
| `gateway_transaction_code`    | Transaction code from the signed redirect response, when present.                                                                                                         |
| `expires_at`, `verified_at` | Checkout deadline and successful server-verification timestamp.                                                                                                           |
| `failure_code`                | Optional normalized failure reason; do not store secrets or unnecessary raw callback data.                                                                                |
| `created_at`, `updated_at`  | Attempt audit timestamps.                                                                                                                                                 |

Add database constraints for unique `transaction_uuid`, at most one active attempt per booking, and at most one successful payment per booking. An active/ambiguous attempt should block a new checkout until reconciled, to avoid charging twice. Failed or expired attempts remain visible in transaction history; retry creates a new UUID and a new row.

## eSewa ePay Contract

Official references: [eSewa Introduction](https://developer.esewa.com.np/pages/Introduction) and [eSewa ePay](https://developer.esewa.com.np/pages/Epay).

Sandbox values documented by eSewa:

- Web Checkout form: `https://rc-epay.esewa.com.np/api/epay/main/v2/form`
- Transaction status API: `https://rc.esewa.com.np/api/epay/transaction/status/`
- Product code: `EPAYTEST`

The checkout POST must include `amount`, `tax_amount`, `total_amount`, `transaction_uuid`, `product_code`, `product_service_charge`, `product_delivery_charge`, `success_url`, `failure_url`, `signed_field_names`, and `signature`. For this initial flow, service, delivery, and tax amounts are zero, so `amount` and `total_amount` both equal the server-stored booking quote.

The documented request signature uses HMAC-SHA256 and Base64 output. The signed string must use the exact ordered fields `total_amount`, `transaction_uuid`, `product_code`, for example `total_amount=100,transaction_uuid=11-201-13,product_code=EPAYTEST`. Use a fixed-point decimal string from the stored `Decimal`; do not calculate with floating-point values.

After checkout, eSewa redirects to the merchant success URL with a Base64-encoded response. The decoded response includes status, amount, transaction UUID, product code, signed field names, and a signature. eSewa also provides a server-side transaction-status endpoint accepting `product_code`, `total_amount`, and `transaction_uuid`; only `COMPLETE` is a successful payment. The status API can return pending, not-found, ambiguous, canceled, and refund-related statuses. A redirect alone is never sufficient evidence of payment.

## Proposed API Endpoints

Mount these under `/api/payments/` through a new `apps.payments.urls` module.

| Endpoint                                                     | Access                                                | Behavior                                                                                                                                                                                                                                        |
| ------------------------------------------------------------ | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/payments/bookings/{booking_id}/esewa/checkout/` | Authenticated customer who owns the booking           | Require `approved`, unexpired booking; lock it; reuse an active attempt or create one; calculate the total from `quoted_price`; return checkout URL and non-secret form fields including the server-generated signature.                    |
| `GET /api/payments/esewa/success/`                         | Public eSewa browser return                           | Decode and validate the signed response, find the attempt by its transaction UUID, call eSewa's status API from Django, compare all transaction values, then atomically update payment and booking. Redirect to a fixed frontend booking route. |
| `GET /api/payments/esewa/failure/`                         | Public eSewa browser return                           | Treat the redirect as a hint only. Reconcile with the status API before making a terminal state change; redirect to a fixed frontend route with a status message.                                                                               |
| `POST /api/payments/{payment_id}/verify/`                  | Authenticated customer who owns the payment's booking | Retry server-side status verification after a missing callback or unresolved response. Make the operation idempotent.                                                                                                                           |
| `GET /api/payments/mine/`                                  | Authenticated customer                                | Return only that customer's payment attempts and transaction history, ordered newest first.                                                                                                                                                     |

Use explicit permissions rather than relying only on the global default. The checkout and verification endpoints must scope the booking/payment through `request.user`. The public callbacks cannot depend on a logged-in session, but must be tied to a random transaction UUID and must never confirm without the server-side status check. Do not accept arbitrary callback or post-payment redirect URLs from the client.

## Backend Verification and Atomicity

1. Under a short `transaction.atomic()` block, lock the booking and validate customer ownership, `approved` status, remaining payment window, and absence of an active/successful payment. Create or return the single active attempt. Do not call eSewa while holding database locks.
2. Generate `transaction_uuid`, checkout fields, and signature in a backend service module (for example `apps/payments/services.py`). Return only the provider checkout URL and signed public form fields to React; never return `ESEWA_SECRET_KEY`.
3. On success return, strictly decode the response. Validate required field names, expected signature format, HMAC signature with constant-time comparison, expected product code, transaction UUID, and total amount.
4. Independently query eSewa's status endpoint from Django with connection/read timeouts. Require `COMPLETE` and exact matches for product code, UUID, and amount. Treat network errors and `PENDING`/`AMBIGUOUS` as unresolved, not success or definitive failure.
5. In a new short atomic block, lock the payment and booking and recheck current states. If still eligible, set payment `succeeded`, store the verified references/time, set booking `confirmed`, and create the confirmation notification. Repeated callbacks return the existing result without duplicate state changes or notifications.
6. For failure/cancel/expiry, only mark payment terminal when eSewa's status response supports that conclusion. If status cannot be established, retain an unresolved state and keep the booking reserved until a later verification/reconciliation path resolves it.

The existing `notify_booking()` helper already uses `transaction.on_commit()` and a uniqueness constraint per user/booking/event. Add an approval/payment-required event for the customer; keep the confirmation event for post-verification success. Notify the customer and shop owner after successful payment as appropriate.

## Frontend Plan

Use the existing pathname-based routing and session state in [frontend/src/App.jsx](../frontend/src/App.jsx); no new router or payment dependency is needed.

- In the customer booking list/detail in `CustomerHub.jsx`, show **Pay with eSewa** only for an owner-approved booking with no successful payment and a live payment window.
- POST to the checkout endpoint, then create and submit a browser form with the returned fields to the returned eSewa sandbox URL. The secret key remains exclusively in Django.
- Show distinct booking state (`Approved`, `Confirmed`) and payment state (`Pending`, `Succeeded`, `Failed`, etc.) plus transaction reference/history.
- After return, refresh the booking/payment APIs. A success URL parameter may select a message but must not set the UI's trusted payment state.
- Show a retry/verify action only when the backend indicates that the transaction can be safely retried or reconciled.
- In `OwnerBookingManager.jsx`, show approved/unpaid bookings in a separate “Awaiting customer payment” group; only verified paid bookings belong in upcoming confirmed rentals.

## Environment Variables

Add names and safe placeholders to `backend/.env.example` and read them only from Django settings. Do not edit or commit `backend/.env` as part of implementation.

| Variable               | Purpose                                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `ESEWA_PRODUCT_CODE` | Sandbox merchant code; set to `EPAYTEST` for this phase.                                                          |
| `ESEWA_SECRET_KEY`   | eSewa-provided sandbox secret, backend only.                                                                        |
| `ESEWA_FORM_URL`     | Sandbox ePay Web Checkout endpoint above.                                                                           |
| `ESEWA_STATUS_URL`   | Sandbox transaction-status endpoint above.                                                                          |
| `BACKEND_PUBLIC_URL` | Publicly reachable base URL for success/failure callbacks; a secure tunnel may be needed for local sandbox testing. |
| `FRONTEND_BASE_URL`  | Fixed frontend destination after backend verification.                                                              |

Do not create `VITE_ESEWA_SECRET_KEY` or otherwise expose the secret in Vite environment variables or browser code. eSewa checkout is a browser form POST, so it does not require adding eSewa to the frontend's API CORS allowlist.

## Implementation Order

1. **Confirm policy and callback environment:** confirm upfront full payment of `quoted_price`, the five-minute payment window, and post-payment cancellation/refund expectations. Confirm the sandbox callback URLs can reach the local backend.
2. **Add model and migrations:** create payment attempts, indexes, uniqueness constraints, and the `approved` booking state. Add tests for amount snapshotting, uniqueness, and attempt retries.
3. **Update booking lifecycle:** change owner accept to approve-not-confirm; update block/expiry/availability/cancel logic, serializers, and owner/customer notifications. Add transition and concurrency tests.
4. **Implement provider service:** checkout-field construction, exact HMAC signing, strict response parsing, status API client with timeouts, response matching, and provider-status mapping. Add deterministic unit tests using the documented sandbox signature example.
5. **Add DRF APIs and callbacks:** permissions, idempotency, external status verification, atomic transitions, ownership-scoped history, and safe redirects. Test invalid signatures, mismatched totals/UUIDs, missing fields, retries, and callback replay.
6. **Integrate React:** customer pay form, return-state refresh, payment history/status display, and owner awaiting-payment section. Add UI tests for visibility, redirect fields, and status refresh.
7. **Sandbox end-to-end verification and documentation:** test request creation, owner approval, checkout, return, server verification, duplicate callback, canceled/pending transaction, and dashboard visibility. Record actual test results without implying production readiness.

## Edge Cases and Security

- **Double-clicks/concurrency:** lock the booking and enforce database uniqueness for active and successful attempts. Use one transaction UUID per attempt; retries after terminal failure get a new UUID.
- **Amount tampering:** derive amount from `Booking.quoted_price`; compare exact `Decimal` totals in the callback and status response. Never accept amount, product code, or success status from React.
- **Forged/replayed redirect:** validate the callback signature and then independently call eSewa status. Replays must be idempotent.
- **eSewa timeout or ambiguous result:** do not confirm, do not immediately release the reservation, and do not start a duplicate attempt while status is unresolved. Provide a server-side verify retry. A background worker is not currently configured; query-time/manual reconciliation follows the existing project pattern but may leave stale states until revisited.
- **Late payment after cancellation/expiry:** never resurrect a canceled/expired booking. Record the gateway result and flag it for manual resolution/refund; do not silently discard a real charge.
- **Cancellation/refunds:** the current booking cancel API allows cancellation of confirmed bookings, but there is no refund integration. The sandbox implementation must explicitly state that eSewa refunds are not automatic. Production use requires an approved refund policy and reconciliation process.
- **Gateway status mapping:** distinguish provider `PENDING`, `NOT_FOUND`, `CANCELED`, `AMBIGUOUS`, and refund statuses. Do not map all non-`COMPLETE` values to a definitive failure.
- **Secrets and redirects:** keep the key in backend environment/configuration only, use fixed configured callback/return hosts, avoid logging secrets or full sensitive callback payloads, and require HTTPS for any deployed callback.
- **Test infrastructure:** the repository documents PostgreSQL test-database creation failing for the configured DB role. Resolve this with a dedicated least-privilege test role/database before claiming the backend suite passes; do not grant superuser to the application role.

## Phase 3 Gate

Before adding checkout and callbacks, decide the product policy for customer cancellation after successful payment. The current Phase 1/2 code preserves successful payment history and does not imply a refund occurred. Refund handling remains manual and must be designed separately. Phase 3 must use the backend status API as the authority and keep all gateway secrets server-side.
