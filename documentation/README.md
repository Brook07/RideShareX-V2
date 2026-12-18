# RideShareX Documentation

## Overview

RideShareX V2 is a Django and React vehicle-rental marketplace. These documents describe the implementation and development milestones supported by the repository's available Git history and current source. They distinguish shipped code from placeholders and unverified claims.

## Reading Order

1. [Project history](PROJECT_HISTORY.md) for the chronological overview.
2. The phase documents, in order:
   - [Phase 1: Project foundation](PHASE-01-project-foundation.md)
   - [Phase 2: Authentication and account security](PHASE-02-authentication-and-account-security.md)
   - [Phase 3: Landing page and account shell](PHASE-03-landing-page-and-account-shell.md)
   - [Phase 4: Shop approval and vehicle marketplace](PHASE-04-shop-approval-and-vehicle-marketplace.md)
   - [Phase 5: Booking and shop-owner operations](PHASE-05-booking-and-shop-owner-operations.md)
   - [Phase 6: Notifications and account switching](PHASE-06-notifications-and-account-switching.md)
   - [Phase 7: Payment foundation and booking lifecycle](PHASE-07-PAYMENT-FOUNDATION-AND-BOOKING-LIFECYCLE.md)
   - [Phase 8: eSewa checkout and verification](PHASE-08-ESEWA-CHECKOUT-AND-VERIFICATION.md)
   - [Location-based discovery: Phases 4–6](PHASE-09-LOCATION-BASED-DISCOVERY.md)
   - [Location-based discovery: Phase 7](PHASE-10-LOCATION-BASED-DISCOVERY-PHASE-7.md)
3. [Google authentication and Gmail OTP](01_GOOGLE_AUTHENTICATION_AND_GMAIL_OTP.md) for the current authentication flow and configuration details.
4. The [root README](../README.md) for current features and local setup.
5. [Cloud deployment guide](DEPLOYMENT-GUIDE.md) for Vercel, Railway, and Render setup.

## Integration Plans

- [eSewa ePay sandbox implementation specification](ESEWA-EPAY-SANDBOX-INTEGRATION-PLAN.md) for the integration design and security requirements.
- [Phase 7 payment foundation and booking lifecycle report](PHASE-07-PAYMENT-FOUNDATION-AND-BOOKING-LIFECYCLE.md) for the payment foundation and booking-lifecycle implementation.
- [Phase 8 payment integration report](PHASE-08-ESEWA-CHECKOUT-AND-VERIFICATION.md) for the current checkout and verification implementation and its test limitations.

## eSewa Payment Phases

- [Phase 1 — Payment foundation](ESEWA-PHASE-01-PAYMENT-FOUNDATION.md)
- [Phase 2 — Booking lifecycle](ESEWA-PHASE-02-BOOKING-LIFECYCLE.md)
- [Phase 3 — Django integration](ESEWA-PHASE-03-DJANGO-INTEGRATION.md)
- [Phase 4 — Customer and owner UI](ESEWA-PHASE-04-CUSTOMER-OWNER-UI.md)
- [Phase 5 — QA, security, and documentation](ESEWA-PHASE-05-QA-SECURITY-DOCUMENTATION.md)

## Evidence Note

Phase boundaries and dates are derived from commits reachable through the checked-out Git refs, including their subjects, dates, and file diffs. Current-state descriptions were checked against the source tree. No secrets or environment values are reproduced. Where runtime checks could not complete, the limitation is stated explicitly.
