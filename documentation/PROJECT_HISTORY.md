# Project History

## Scope and Current Status

The checkout contains 18 reachable commits dated November 24 through December 2, 2026. The inspected worktree was clean on `main`; the available refs include `01-Gmail-Authentication-And-Sign-In-and-Sign-Up`, `02-Landing-Page`, and `Shop-Owner-Func`. The history contains merges for the landing-page and marketplace work. Dates below use the commit timestamps recorded with timezone `+05:45`.

The project has progressed from Django and Vite scaffolding to a working marketplace flow for shop approval, vehicle listings, bookings, and notifications. The latest source includes customer and shop-owner views, but payments and reviews remain placeholder apps. No deployment configuration was found, so deployment status is unknown. The backend test suite could not be executed because PostgreSQL denied creation of the test database; frontend build and lint results are recorded in the root README and phase documents.

## Milestones

| Phase | Date range | Milestone |
| --- | --- | --- |
| [Phase 1](PHASE-01-project-foundation.md) | Nov 24–25, 2026 | Initial Django project and React/Vite frontend scaffolding. |
| [Phase 2](PHASE-02-authentication-and-account-security.md) | Nov 26–27, 2026 | Custom account fields, Google OAuth, email OTP registration, password reset, and JWT sessions. |
| [Phase 3](PHASE-03-landing-page-and-account-shell.md) | Nov 27, 2026 | First landing-page and profile/account UI, evolving the initial auth screens. |
| [Phase 4](PHASE-04-shop-approval-and-vehicle-marketplace.md) | Nov 28, 2026 | Rental-shop applications and review, owner roles, vehicle API, and marketplace UI. |
| [Phase 5](PHASE-05-booking-and-shop-owner-operations.md) | Nov 30, 2026 | Booking lifecycle, owner booking operations, and customer booking views. |
| [Phase 6](PHASE-06-notifications-and-account-switching.md) | Dec 1–2, 2026 | Booking notifications, customer dashboard, notification bell, and account switching. |

## Architectural Progression

- **Initial structure:** Django project configuration and app packages were committed first; a React/Vite client followed. The frontend's development proxy points `/api` to Django.
- **Identity:** `accounts.User` became the custom account model, with email, Google identity fields, verification state, and customer/shop-owner roles. Auth endpoints use JWT access tokens and an HTTP-only refresh cookie.
- **Marketplace:** `RentalShop` applications require staff approval before owners receive vehicle-management access. Public vehicle queries are restricted to active, available listings from approved shops.
- **Bookings:** A booking is created as a time-limited pending request; shop owners can accept or reject it, customers can cancel eligible bookings, and the API reconciles expired, ongoing, and completed states when queried.
- **Notifications:** Booking events are persisted per user and exposed through authenticated endpoints. The frontend refreshes the bell periodically and on window focus; this is polling, not a push transport.
- **Frontend navigation:** `frontend/src/App.jsx` uses browser history and pathname matching rather than React Router. Customer and shop-owner screens are conditionally rendered from role and route state.

## Detailed Phases

- [Phase 1: Project foundation](PHASE-01-project-foundation.md)
- [Phase 2: Authentication and account security](PHASE-02-authentication-and-account-security.md)
- [Phase 3: Landing page and account shell](PHASE-03-landing-page-and-account-shell.md)
- [Phase 4: Shop approval and vehicle marketplace](PHASE-04-shop-approval-and-vehicle-marketplace.md)
- [Phase 5: Booking and shop-owner operations](PHASE-05-booking-and-shop-owner-operations.md)
- [Phase 6: Notifications and account switching](PHASE-06-notifications-and-account-switching.md)

## Evidence Gaps

- Commit history establishes development dates and source changes, not when a feature was deployed or used by real users.
- The repository contains no deployment manifest or hosted-environment evidence.
- A test run during this review discovered 51 Django tests but stopped when PostgreSQL refused test-database creation. No backend tests are claimed as passing.
- No frontend test script or frontend test files were found. The frontend production build completed; lint emitted two warnings.
- `payments` and `reviews` are present as app packages but have no implemented domain models, routes, or migrations in the current tree.