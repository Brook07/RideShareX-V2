# Phase 6: Notifications and Account Switching

## Date Range

December 1–2, 2026 (`+05:45` commit timestamps).

## Purpose

The final commits in the available history build on the booking workflow by surfacing booking activity to customers and shop owners, adding a customer account dashboard, and making sign-out-and-switch-account explicit in the shared navigation.

## Development History

1. `0d4002b` (Dec 1, **work : enhanced customer experience with booking notifications and dashboard updates**) adds `BookingNotification`, the `ongoing` booking status migration, notification email helper/template, notification API routes, and the first `CustomerHub` dashboard.
2. `f47663d` (Dec 2, **Implement notification system with NotificationBell component and related styles**) adds the reusable bell UI and extends booking/vehicle UI integration and tests.
3. `37a37f9` (Dec 2, **Work : Enhanced ShopPortal and VehicleMarketplace with account switching functionality**) adds account-switching controls to the shared navigation surfaces; this commit changes frontend files only.

## Features Implemented

- Booking events are persisted per recipient and include requested, confirmed, rejected, cancelled, and completed events.
- Authenticated users can list their own notifications and mark an owned notification as read.
- Booking-related email notifications are attempted after commit through the current mail configuration; delivery is best-effort and failures are logged.
- `NotificationBell` loads unread counts, refreshes periodically and on window focus, marks an item read, and routes the user to related activity.
- Customers have dashboard counts, upcoming rentals, booking history/details, cancellation actions, and a full notifications view.
- The navigation exposes “Switch account”; the current handler requests logout, clears the in-memory session, then opens sign-in.

## Backend Changes

Migration `bookings/0002_bookingnotification_ongoing.py` adds the notification model and ongoing booking state. `notify_booking()` is called from booking transitions, creates recipient-specific records, and sends the associated email using the booking template. `/api/bookings/notifications/` lists only the authenticated user's notifications; `/api/bookings/notifications/{id}/read/` scopes the update to that user.

## Frontend Changes

`NotificationBell.jsx` is shared by landing/shop navigation and the customer dashboard. `CustomerHub.jsx` loads booking list, summary, and notification data from the booking API. `LandingPage.jsx` passes notification actions through the shared navigation; `ShopPortal.jsx` routes owner notifications to booking activity. The final commit adds account switching to `App.jsx`, `LandingPage.jsx`, `ShopPortal.jsx`, and `VehicleMarketplace.jsx`.

## Important Files

- [backend/apps/bookings/models.py](../backend/apps/bookings/models.py): booking notifications and event types.
- [backend/apps/bookings/notifications.py](../backend/apps/bookings/notifications.py): booking email and notification creation.
- [backend/apps/bookings/views.py](../backend/apps/bookings/views.py): authenticated notification list/read endpoints.
- [backend/apps/bookings/serializers.py](../backend/apps/bookings/serializers.py): notification response shape.
- [backend/apps/bookings/templates/bookings/email.txt](../backend/apps/bookings/templates/bookings/email.txt): booking email body.
- [backend/apps/bookings/tests.py](../backend/apps/bookings/tests.py): notification scope and booking email coverage.
- [frontend/src/components/NotificationBell.jsx](../frontend/src/components/NotificationBell.jsx): reusable polling notification control.
- [frontend/src/pages/CustomerHub.jsx](../frontend/src/pages/CustomerHub.jsx): customer dashboard, bookings, and notifications.
- [frontend/src/App.jsx](../frontend/src/App.jsx): shared auth state, logout, and switch-account behavior.
- [frontend/src/pages/LandingPage.jsx](../frontend/src/pages/LandingPage.jsx): shared navigation and bell integration.
- [frontend/src/pages/ShopPortal.jsx](../frontend/src/pages/ShopPortal.jsx): owner/admin portal and notification navigation.

## Verification

Current booking tests cover notification read scoping and booking email behavior. The full Django suite discovered 51 tests but was blocked at test-database creation by PostgreSQL permissions. The frontend production build completed. Oxlint reported two effect warnings in `CustomerBookings.jsx` and `OwnerBookingManager.jsx`; no frontend tests are defined.

## Current Status

Notification and account-switching code is present in the current source. Notification refresh is polling plus focus refresh, not websocket or push delivery. Email behavior depends on the configured SMTP account. The frontend production build was verified; backend test results remain unknown because the suite could not execute.

## Dependencies and Next Phase

These are the latest feature commits available in the inspected history. They depend on the auth/session flow from [Phase 2](PHASE-02-authentication-and-account-security.md) and booking lifecycle from [Phase 5](PHASE-05-booking-and-shop-owner-operations.md). No later commit was reachable in the checked-out refs during this review.

## Evidence

- `0d4002b` — 2026-12-01 — `work : enhanced customer experience with booking notifications and dashboard updates`.
- `f47663d` — 2026-12-02 — `Implement notification system with NotificationBell component and related styles`.
- `37a37f9` — 2026-12-02 — `Work : Enhanced ShopPortal and VehicleMarketplace with account switching functionality`.
- Current source: [notification model and booking model](../backend/apps/bookings/models.py), [notification helper](../backend/apps/bookings/notifications.py), [booking tests](../backend/apps/bookings/tests.py), [notification bell](../frontend/src/components/NotificationBell.jsx), [customer dashboard](../frontend/src/pages/CustomerHub.jsx).