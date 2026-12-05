# eSewa Phase 1 — Payment Foundation

## Objective and original problem

Add a payment-attempt foundation to the existing RideShareX Django app without storing gateway state directly on bookings or exposing merchant credentials to React.

## Requirements and decisions

- Store exact monetary values with `DecimalField` in NPR and preserve historical attempts.
- Give each attempt a unique eSewa-compatible transaction UUID.
- Keep payment and booking states separate.
- Permit one active attempt and one successful attempt per booking through conditional uniqueness constraints.
- Generate HMAC-SHA256/Base64 signatures only in the backend, with the signed request fields in the provider-specified order.
- Put sandbox configuration names and placeholders in `.env.example`; keep `.env` private.

## Files and database changes

- `backend/apps/payments/models.py` defines `Payment`, status/provider choices, indexes, and uniqueness constraints.
- `backend/apps/payments/services.py` contains amount formatting, request signing, form-field generation, callback parsing, status querying, and reconciliation.
- `backend/apps/payments/migrations/0001_initial.py` creates the payment table and uniqueness constraints. Phase 5 adds `0002_payment_integrity_checks.py` to constrain persisted status values and require a verification timestamp for `SUCCESS`.
- `backend/config/settings.py` reads backend payment settings; `backend/.env.example` documents safe placeholders.

## Tests and outcome

The earlier Phase 1 report records three database-free signer tests passing. The Phase 5 signer test now uses a synthetic test-only key, not a merchant key. PostgreSQL-backed model/API tests could not be run in this Phase 5 environment because Django is unavailable and the local PostgreSQL server is not responding.

## Known limitation

The official [eSewa ePay documentation](https://developer.esewa.com.np/pages/Epay) gives the HMAC-SHA256 algorithm, message order, UAT key, and an example output that do not agree with an independent standard-library calculation for the published input. The algorithm has not been changed by assumption. Resolve this with an actual sandbox transaction before calling the integration sandbox-validated.
