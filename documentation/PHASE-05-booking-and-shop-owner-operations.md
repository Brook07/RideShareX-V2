# Phase 5: Booking and Shop-Owner Operations

## Date Range

November 30, 2026 (`+05:45` commit timestamps).

## Purpose

After vehicle listings became available, this phase adds the transaction request lifecycle and the operational views needed by customers and rental-shop owners. The commit subjects explicitly call out booking integration into the shop dashboard and completion of marketplace/shop-owner workflows.

## Development History

1. `fc2771c` (Nov 30, **integrate vehicle management and booking into shop dashboard**) adds the booking model, API, migration, serializers and tests; extends vehicle pricing/availability fields; and adds customer booking and owner operations UI. The available `Shop-Owner-Func` branch points to this commit.
2. `4623311` (Nov 30, **Completed RideShareX marketplace and shop owner workflows**) refines shop dashboard, marketplace, and booking presentation and behavior. Its diff is primarily frontend adjustments and generated Python cache updates rather than a new booking schema.

## Features Implemented

- Customers request a vehicle for a future time range; the backend calculates a price quote from the vehicle's hour/day/week pricing unit.
- Pending requests expire after five minutes. Owners can accept or reject requests for their approved shop; customers can cancel eligible pending or confirmed bookings.
- Overlapping pending, confirmed, or ongoing bookings are prevented. The backend checks availability again when creating or accepting a booking.
- Booking states include pending, confirmed, ongoing, rejected, cancelled, expired, and completed. Status reconciliation occurs when relevant booking APIs are queried; no scheduled worker is configured.
- Customers can view their bookings; owners can review pending requests, active rentals, upcoming rentals, and history.

## Backend Changes

`Booking` stores customer, vehicle, rental interval, state, expiry, quoted price, notes, and response/cancellation timestamps. Migration `bookings/0001_initial.py` creates it; `vehicles/0002_vehicle_fuel_type_vehicle_is_available_vehicle_model_and_more.py` adds listing detail and availability fields.

The booking router is mounted at `/api/bookings/`. It exposes list/create, `mine`, `owner`, `dashboard`, `availability`, `accept`, `reject`, and `cancel` actions. The code uses authenticated role checks, approved-shop ownership checks, database transactions, and vehicle row locks for competing changes. Deleting a vehicle with booking history is protected.

## Frontend Changes

`VehicleMarketplace` adds a booking form to vehicle detail pages, requests an availability/price quote, and submits customer booking requests. `OwnerBookingManager` provides pending-request actions and status groupings. `CustomerBookings.jsx` was added in this phase; the current active customer route is now handled inside `CustomerHub.jsx`, and `CustomerBookings.jsx` is not imported by the active `App.jsx` router.

## Important Files

- [backend/apps/bookings/models.py](../backend/apps/bookings/models.py): booking state and persistence.
- [backend/apps/bookings/views.py](../backend/apps/bookings/views.py): booking creation, availability, transitions, and role-scoped queries.
- [backend/apps/bookings/serializers.py](../backend/apps/bookings/serializers.py): booking payloads and request validation.
- [backend/apps/bookings/urls.py](../backend/apps/bookings/urls.py): booking router and notification routes added later.
- [backend/apps/bookings/tests.py](../backend/apps/bookings/tests.py): current booking lifecycle and access tests.
- [frontend/src/pages/VehicleMarketplace.jsx](../frontend/src/pages/VehicleMarketplace.jsx): customer booking form and quote flow.
- [frontend/src/pages/OwnerBookingManager.jsx](../frontend/src/pages/OwnerBookingManager.jsx): shop booking operations.
- [frontend/src/pages/CustomerHub.jsx](../frontend/src/pages/CustomerHub.jsx): current customer booking dashboard and history.
- [frontend/src/pages/CustomerBookings.jsx](../frontend/src/pages/CustomerBookings.jsx): earlier component that remains in source but is not mounted.

## Verification

Current booking tests cover request/cancel, overlap, owner permissions, expiry, availability, notifications, email, and vehicle deletion protection. Django discovered 51 tests during this review, but PostgreSQL refused test-database creation. The frontend build completed; lint reported two React effect warnings, including one in `OwnerBookingManager.jsx`.

## Current Status

Booking requests and owner/customer workflows are implemented in source. Test execution is unverified in this environment. The lifecycle is request-driven rather than maintained by a background scheduler, and payment processing is not part of this phase or current implementation.

## Dependencies and Next Phase

Booking events and persisted states provided the source data for the customer notification and dashboard work in [Phase 6](PHASE-06-notifications-and-account-switching.md).

## Evidence

- `fc2771c` — 2026-11-30 — `integrate vehicle management and booking into shop dashboard`.
- `4623311` — 2026-11-30 — `Completed RideShareX marketplace and shop owner workflows`.
- Current source: [booking model](../backend/apps/bookings/models.py), [booking API](../backend/apps/bookings/views.py), [booking tests](../backend/apps/bookings/tests.py), [owner UI](../frontend/src/pages/OwnerBookingManager.jsx), [customer UI](../frontend/src/pages/CustomerHub.jsx).