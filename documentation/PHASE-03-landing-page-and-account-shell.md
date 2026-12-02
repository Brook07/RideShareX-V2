# Phase 3: Landing Page and Account Shell

## Date Range

November 27, 2026 (`+05:45` commit timestamps).

## Purpose

After the React auth screens were connected, this set of commits added the first landing-page experience and a profile/account surface. Commit subjects describe these as a design skeleton, so this phase is treated as an initial UI foundation rather than the completed marketplace.

## Development History

1. `c0517d9` (Nov 27, **skeleton designed**) adds `LandingPage.jsx` and its styles, images, and animation dependencies.
2. `8ebcd03` (Nov 27, **minor authentication issuse fixed and skeleton of the landing page and the profile page made**) fixes authentication behavior and adjusts the landing page and account/profile UI. It also relocates the image assets under `frontend/src/assets`.
3. `8bcd3bb` (Nov 27, **merged with the phase 02**) records a merge-stage commit with no substantive text-source change; the landing-page feature work is further integrated by the later `4289506` merge.

## Features Implemented

- A branded landing-page shell with navigation and responsive styles.
- A profile/account route connected to authenticated user data as the auth UI evolved.
- Animation and locally stored visual assets for the landing screen.
- The historical page initially used sample content; current marketplace data integration and shop-dependent listings came later.

## Backend Changes

This phase's main changes are frontend-facing. `8ebcd03` also records authentication fixes in `backend/apps/accounts/views.py` and tests. The account API is still the authentication/profile API described in [Phase 2](PHASE-02-authentication-and-account-security.md); rental-shop approval and vehicle APIs are not introduced until [Phase 4](PHASE-04-shop-approval-and-vehicle-marketplace.md).

## Frontend Changes

`LandingPage.jsx` and `LandingPage.css` establish the first page shell. The current [LandingPage](../frontend/src/pages/LandingPage.jsx) has since evolved to fetch vehicles, show current shop/listing information, and link to the marketplace. `App.jsx` still owns pathname navigation and routes users to profile or role-specific surfaces. The active profile experience has also expanded: customers use the account page in `App.jsx`, while shop owners use profile mode in `ShopPortal.jsx`.

## Important Files

- [frontend/src/pages/LandingPage.jsx](../frontend/src/pages/LandingPage.jsx): current data-backed landing page, descended from this UI work.
- [frontend/src/pages/LandingPage.css](../frontend/src/pages/LandingPage.css): landing-page styling.
- [frontend/src/App.jsx](../frontend/src/App.jsx): route and account surface selection.
- [frontend/src/assets/](../frontend/src/assets/): current frontend image assets.
- [backend/apps/accounts/views.py](../backend/apps/accounts/views.py): current auth/profile API behavior.
- [backend/apps/accounts/tests.py](../backend/apps/accounts/tests.py): current account regression coverage.

## Verification

The current frontend production build completed during this review. Oxlint reported two React effect warnings in `CustomerBookings.jsx` and `OwnerBookingManager.jsx`. There are no frontend test files or test script in the package manifest. The Django suite was blocked before execution by PostgreSQL test-database creation permissions.

## Current Status

The landing page and profile routes remain active but have changed substantially since the skeleton commit. The current customer activity surface is `CustomerHub.jsx`; `CustomerBookings.jsx` remains in the source tree but is not mounted by the current `App.jsx` routes.

## Dependencies and Next Phase

This presentation layer became the entry point for the marketplace. The next feature phase connected shop applications and vehicle listings to it; see [Phase 4](PHASE-04-shop-approval-and-vehicle-marketplace.md).

## Evidence

- `c0517d9` — 2026-11-27 — `skeleton designed`.
- `8ebcd03` — 2026-11-27 — `minor authentication issuse fixed and skeleton of the landing page and the profile page made`.
- `8bcd3bb` — 2026-11-27 — `merged with the phase 02`.
- `4289506` — 2026-11-28 — `Merge branch '02-Landing-Page'`.
- Current source: [landing page](../frontend/src/pages/LandingPage.jsx), [customer hub](../frontend/src/pages/CustomerHub.jsx), [application routes](../frontend/src/App.jsx).