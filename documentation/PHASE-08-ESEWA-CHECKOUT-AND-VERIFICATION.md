# Phase 8 — eSewa Checkout and Verification

## Implemented

The existing payment model and booking lifecycle are reused. Payment API routes are mounted below `/api/payments/`:

| Route | Access | Behavior |
|---|---|---|
| `POST /bookings/{booking_id}/esewa/checkout/` | Authenticated owning customer | Uses the booking quote and active approved payment window; creates or reuses one active attempt and returns signed form fields. |
| `GET /esewa/success/` | Public eSewa return | Authenticates the signed Base64 response, checks its transaction details, then asks eSewa's status API before recording success or confirming. |
| `GET /esewa/failure/` | Public eSewa return | Treats the return as a hint and queries eSewa before recording a definitive failure. |
| `POST /{payment_id}/verify/` | Authenticated owning customer | Reconciles directly with eSewa; pending/unavailable states remain unresolved. |
| `GET /mine/` | Authenticated customer | Returns only the customer's payment history with vehicle and booking references. |

The provider client uses a backend-configured timeout (`ESEWA_STATUS_TIMEOUT`). No database row lock is held during the HTTP request. A matching `COMPLETE` result is persisted before the existing `confirm_booking_after_payment()` service is called. Confirmed/canceled/expired booking rules remain authoritative; a real payment arriving after cancellation or expiry is preserved as `SUCCESS` and tagged `COMPLETE_MANUAL_REVIEW` without resurrecting the booking. `CANCELED` is definitive failure; `PENDING`, `NOT_FOUND`, mismatches, and transport errors remain `VERIFICATION_REQUIRED`.

The customer dashboard now offers checkout only when the backend reports a live payment window, displays attempt state and references, supports status checks, and includes payment history. The owner dashboard separates awaiting payment from paid active/upcoming rentals and shows payment references and amounts. Owners have no payment mutation endpoint.

## Signature and provider validation

The existing HMAC-SHA256/Base64 request signer and signed field order (`total_amount,transaction_uuid,product_code`) match the algorithm and order in the official [eSewa ePay documentation](https://developer.esewa.com.np/pages/Epay). An independent Python HMAC calculation with the vendor-published UAT key and the page's displayed message produces a different Base64 signature than the page's printed example. That example remains unresolved; the implementation was not changed to fit an unexplained vector. The official callback sample also contains a comma-grouped amount such as `1,000.0`; the callback parser now accepts valid three-digit grouping and compares the resulting Decimal to the stored amount.

All checkout amounts come from the server-stored `quoted_price`. The status response must match the configured product code, stored UUID, and exact decimal amount. Browser return data alone never changes a payment to successful.

## Configuration and limitations

`ESEWA_SECRET_KEY` remains backend-only. `ESEWA_STATUS_TIMEOUT` was added to `.env.example`; no local `.env` values were opened or changed. The configured callback host must be publicly reachable for real sandbox browser-return testing. Cancellation after successful payment does not trigger a refund; no refund API exists.

Phase 3–4 did not require schema fields. Phase 5 adds `payments.0002_payment_integrity_checks` to constrain stored status values and require `verified_at` for `SUCCESS`. That migration has not been applied or checked against a live database in this environment. No real sandbox transaction was run.

## Verification

- Frontend Vitest: 5 tests passed.
- Frontend production build: passed.
- Frontend lint: passed with three existing warnings in CustomerBookings, OwnerBookingManager, and LandingPage.
- Python AST syntax parsing: passed for the changed backend source and test files.
- Django checks, migration consistency, and backend tests: not run because Django is not installed in the active Python environment. PostgreSQL is also unavailable (`pg_isready` returned no response), so the test database permission problem and new migration could not be rechecked here.
- `git diff --check`: passed.
