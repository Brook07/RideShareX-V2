# eSewa Phase 3 — Django Integration

## Objective and architecture

Implement checkout and transaction reconciliation in the existing `apps.payments` app. The customer quote is read from the stored booking; the client cannot choose the amount. Provider HTTP calls run outside database transactions. Success is written only after a matching eSewa `COMPLETE` status, then passed to `confirm_booking_after_payment()`.

## API changes

Mounted under `/api/payments/`:

- `POST bookings/{booking_id}/esewa/checkout/`: owning authenticated customer, approved booking, open deadline; reuses a pending attempt or creates a new attempt after a terminal attempt.
- `GET esewa/success/` and `GET esewa/failure/`: public eSewa browser-return endpoints. The signed response is checked, then eSewa status is queried directly. Redirect status is informational and is never payment proof.
- `POST {payment_id}/verify/`: owning customer only; direct provider reconciliation, limited to 12 requests/hour per authenticated user.
- `GET mine/`: customer-scoped payment history.

## Files and database changes

- `backend/apps/payments/views.py`, `serializers.py`, `services.py`, and `urls.py` implement endpoints and provider handling.
- `backend/config/urls.py` mounts the payment routes; settings define the provider timeout and verification throttle.
- Phase 5 adds `backend/apps/payments/migrations/0002_payment_integrity_checks.py`; it constrains allowed payment status values and requires `verified_at` for `SUCCESS`. Phase 3 itself did not add schema fields.

## Integrity and edge cases

Checkout locks the booking. After querying eSewa without locks, reconciliation locks in vehicle → booking → payment order, matching the existing booking transition service. Stale unresolved responses cannot downgrade a newer successful or terminal payment. A late successful payment for a cancelled/expired booking is preserved and tagged for manual review; the booking is not resurrected. Confirmation notifications are deduplicated for customer and shop owner.

The transaction-status response must match product code, transaction UUID, and exact amount. Callback amounts accept the comma-grouped example in eSewa's documentation, while signatures are checked over the raw signed field values.

## Tests and outcome

Mocked tests cover signing, database constraints, checkout ownership/idempotency/quote, invalid and duplicate callbacks, direct completion, pending results, timeout, late payment after cancellation, history isolation, and verification ownership. These tests are present but could not be executed because Django is not installed. Invalid JSON, all provider status variants, and real concurrent PostgreSQL requests remain coverage gaps.
