# eSewa Phase 5 — QA, Security, and Documentation

## Objective

Review the delivered payment integration, fix concrete correctness/security gaps, record test evidence honestly, and document unresolved integration requirements.

## Findings fixed

- Callback amount parsing now accepts the comma-grouped numeric format shown in the official eSewa callback example while validating grouping and comparing the exact decimal amount.
- Database `CHECK` constraints reject payment status strings outside the declared choices and reject `SUCCESS` without `verified_at`.
- Provider reconciliation now locks vehicle → booking → payment after the external HTTP request, and protects newer success/terminal results from stale concurrent verification responses.
- Manual verification has a scoped limit of 12 calls per hour per authenticated customer.
- Django now refuses to start with `DEBUG=False` when only the development fallback `SECRET_KEY` is configured.
- A verified payment re-runs the confirmation service if a previous request stopped after recording payment success but before confirming the booking.
- Older Phase 1/2 implementation documents now identify themselves as historical and point to current reports.

## Verification performed

- Frontend tests: 5 passed.
- Production frontend build: passed.
- Lint: passed with three existing warnings.
- Python AST parsing for changed backend files: passed; `git diff --check`: passed.
- Django checks, migration checks, and backend tests: not run. The active Python has no Django installation; an isolated `/tmp` install attempt was blocked by unavailable package-index DNS. `DB_USER` resolves to `ridesharex_user`; settings use that same role for tests because no separate `TEST.USER` is configured. `pg_isready` reports no PostgreSQL server response at the local socket, so its privileges could not be rechecked. A previous project report recorded that it could not create the test database.
- No eSewa sandbox checkout was performed; no reachable public callback tunnel or verified sandbox credential configuration was available for this run. `.env` was not opened.

## Security and data-integrity conclusions

The application-level flow checks customer ownership, approved booking state, deadline, UUID, product code, exact amount, signed callback fields, and provider status. A browser return alone cannot mark a payment successful. External requests do not occur while row locks are held. Conditional uniqueness constrains active/successful attempts; database checks constrain status values and require verification time for success. PostgreSQL concurrency behavior was reviewed in code but not exercised.

No refunds are implemented. Cancellation preserves successful-payment history and must not be described as refunded. Query-time expiry runs when booking APIs are accessed; no scheduled reconciliation exists.

## Manual PostgreSQL test-role setup

The local database was unavailable, so no database role was modified. For a project administrator to provision an isolated test role and database, connect to the local PostgreSQL cluster as a database administrator; do not grant superuser:

```bash
sudo -u postgres psql -d postgres
```

Then run:

```sql
CREATE ROLE ridesharex_test LOGIN CREATEDB;
\password ridesharex_test
CREATE DATABASE ridesharex_test OWNER ridesharex_test;
```

After setup, run from `backend/` with test-only process environment values (process variables override `.env` and `.env.local`):

```bash
export DB_NAME=ridesharex_test DB_USER=ridesharex_test
read -rsp 'Test database password: ' DB_PASSWORD
export DB_PASSWORD
printf '\n'
python manage.py check
python manage.py makemigrations --check --dry-run
python manage.py test apps.payments apps.bookings
python manage.py test
unset DB_PASSWORD
```

Django creates `test_ridesharex_test`, owned by the test role. Do not set a production host or use the production role. `CREATEDB` is needed because Django creates a separate test database; the role is not a superuser. Avoid dropping the isolated database or role until its owner confirms no data is needed.

Before applying the new payment integrity migration to a populated database, check whether unverified success rows exist:

```sql
SELECT COUNT(*) FROM payments_payment
WHERE status = 'SUCCESS' AND verified_at IS NULL;
```

If the count is nonzero, reconcile those records with eSewa before applying the constraint. Do not silently rewrite historical payment rows.

## Final status

Development implementation is present, but this checkout is not backend-verified or sandbox-tested. Do not classify it as production-ready or sandbox-tested until the pending migration, backend suite, PostgreSQL concurrency tests, callback reachability, and a real sandbox transaction are verified.
