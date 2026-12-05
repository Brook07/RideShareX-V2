# eSewa Phase 2 — Booking Lifecycle

## Objective and original problem

Previously, owner approval confirmed the booking before payment. Phase 2 made approval reserve dates while requiring customer payment before confirmation.

## Requirements and decisions

The flow is `PENDING → APPROVED → CONFIRMED`, with `REJECTED`, `CANCELLED`, and `EXPIRED` outcomes. Owner approval creates a distinct 15-minute payment deadline. The five-minute request-approval deadline remains separate. Approved and confirmed bookings block overlapping dates; approval does not globally set vehicle availability false. Only a verified payment may confirm an eligible booking.

## Files and database changes

- `backend/apps/bookings/models.py` adds `APPROVED`, the payment deadline, and payment-related notification choices.
- `backend/apps/bookings/views.py` handles owner approval/rejection, cancellation, overlap checks, query-time expiry reconciliation, and dashboard counts.
- `backend/apps/bookings/services.py` provides the row-locked confirmation service and vehicle availability synchronization.
- `backend/apps/bookings/serializers.py` provides payment status/reference/deadline details for customer and owner views.
- `backend/apps/bookings/notifications.py` creates per-user, per-event deduplicated notices.
- `backend/apps/bookings/migrations/0003_booking_payment_expires_at_alter_booking_status_and_more.py` contains the lifecycle schema changes.

## Tests and outcome

Existing booking tests cover approval, overlap blocking, verified confirmation, expiry, cancellation, preserved successful payment history, and notifications. They use Django `TestCase`; they were not executable in this Phase 5 environment. There are no completed PostgreSQL concurrency tests.

## Known limitation

Expiry reconciliation is triggered when booking APIs are accessed. No Celery worker, cron job, or other scheduler is configured. Cancellation after payment does not issue a refund.
