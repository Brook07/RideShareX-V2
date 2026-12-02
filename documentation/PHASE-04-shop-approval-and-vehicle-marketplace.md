# Phase 4: Shop Approval and Vehicle Marketplace

## Date Range

November 28, 2026 (`+05:45` commit timestamps).

## Purpose

The marketplace commit introduces the trust and ownership model needed to publish vehicles: rental businesses apply, staff review them, and approved owners manage vehicle listings that customers can browse.

## Development History

1. `c922ddd` (Nov 28, **Implement rental shop approval and vehicle marketplace**) adds the rental-shop schema and review workflow, role/permission logic, the vehicle API and image models, marketplace and shop portal pages, and related tests.
2. `4289506` (Nov 28, **Merge branch '02-Landing-Page'**) merges the landing/marketplace branch into the main history. The `02-Landing-Page` ref points at `c922ddd` in the inspected checkout.

## Features Implemented

- Customers can submit shop applications and read their own status; rejected applicants can resubmit.
- Staff can review applications, approve or reject them, and record review metadata. Approval promotes the owner account to `SHOP_OWNER`; rejection leaves customer access in place.
- Approved owners can create, update, and delete their own vehicles; platform admins can manage listings across shops.
- Public vehicle listings expose active, available vehicles from approved shops, with search, category, price, and availability filters.
- Vehicle listings support structured specifications and uploaded images.

## Backend Changes

`RentalShop` in `accounts/models.py` stores business details, owner, approval status, reviewer, notes, and timestamps. `0005_rentalshop_roles.py` adds the shop/role schema. Shop endpoints are mounted under `/api/auth/shops/` for application submission, owner shop details, admin listing, and review. `IsPlatformAdmin` and `IsApprovedShopOwner` protect the review and owner operations.

`vehicles.Vehicle` and `VehicleImage` define listing fields, pricing units, category, availability, JSON specifications, and image uploads. `VehicleAccessPermission`, serializers, and a `ModelViewSet` enforce public-versus-owner access. `GET /api/vehicles/` and `/api/vehicles/{id}/` serve public listings/details; `/api/vehicles/mine/` serves an approved owner's listings.

## Frontend Changes

The app adds `ShopPortal` for applications and administration, `VehicleManager` for listing maintenance, and `VehicleMarketplace` for browsing and details. `LandingPage` begins consuming API vehicle results rather than presenting only the original skeleton. The current UI includes search/filter controls and links to individual vehicle details.

## Important Files

- [backend/apps/accounts/models.py](../backend/apps/accounts/models.py): user roles and rental-shop approval model.
- [backend/apps/accounts/views.py](../backend/apps/accounts/views.py): shop application and review endpoints.
- [backend/apps/accounts/permissions.py](../backend/apps/accounts/permissions.py): platform-admin and approved-owner access checks.
- [backend/apps/accounts/test_shops.py](../backend/apps/accounts/test_shops.py): shop application and approval tests.
- [backend/apps/vehicles/models.py](../backend/apps/vehicles/models.py): vehicle and image schema.
- [backend/apps/vehicles/views.py](../backend/apps/vehicles/views.py): listing CRUD, public filtering, and owner listing.
- [backend/apps/vehicles/tests.py](../backend/apps/vehicles/tests.py): public access, ownership, validation, and image tests.
- [frontend/src/pages/ShopPortal.jsx](../frontend/src/pages/ShopPortal.jsx): shop application/review and owner portal.
- [frontend/src/pages/VehicleManager.jsx](../frontend/src/pages/VehicleManager.jsx): owner vehicle listing UI.
- [frontend/src/pages/VehicleMarketplace.jsx](../frontend/src/pages/VehicleMarketplace.jsx): marketplace list and vehicle detail UI.

## Verification

Current shop and vehicle tests exist in `test_shops.py` and `vehicles/tests.py`. The current backend run discovered 51 tests but PostgreSQL denied test-database creation, so no passing test result is claimed. The frontend build completed; Oxlint reported two warnings in booking page effects.

## Current Status

Shop approval and vehicle marketplace code are present in the current backend and frontend. Access to vehicle management is gated on approved shop ownership. Runtime test verification remains blocked by the database privilege issue described in the [root README](../README.md).

## Dependencies and Next Phase

Bookings depend on approved shops and their vehicle listings. Booking persistence and customer/owner actions were added in [Phase 5](PHASE-05-booking-and-shop-owner-operations.md).

## Evidence

- `c922ddd` — 2026-11-28 — `Implement rental shop approval and vehicle marketplace`.
- `4289506` — 2026-11-28 — `Merge branch '02-Landing-Page'`.
- Current source: [shop model](../backend/apps/accounts/models.py), [shop routes](../backend/apps/accounts/urls.py), [vehicle model](../backend/apps/vehicles/models.py), [vehicle API](../backend/apps/vehicles/views.py), [marketplace UI](../frontend/src/pages/VehicleMarketplace.jsx).