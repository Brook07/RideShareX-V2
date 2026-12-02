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
3. [Google authentication and Gmail OTP](01_GOOGLE_AUTHENTICATION_AND_GMAIL_OTP.md) for the current authentication flow and configuration details.
4. The [root README](../README.md) for current features and local setup.

## Evidence Note

Phase boundaries and dates are derived from commits reachable through the checked-out Git refs, including their subjects, dates, and file diffs. Current-state descriptions were checked against the source tree. No secrets or environment values are reproduced. Where runtime checks could not complete, the limitation is stated explicitly.