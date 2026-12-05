# eSewa Phase 4 — Customer and Owner UI

## Objective and implementation

Keep the existing React/Vite architecture and add payment actions and state to the current dashboards without introducing another UI framework.

## Customer changes

`frontend/src/pages/CustomerHub.jsx` calls the payment APIs, submits a dynamically created POST form using backend-signed fields, refreshes server data after return, exposes manual verification, and displays customer payment history. The Pay button is shown only when the booking API reports an approved booking with a live payment window and the latest attempt is absent or terminal. URL query values cause a refresh only; the component does not infer successful payment from them. `CustomerHub.css` styles the added states and responsive history list.

## Owner changes

`frontend/src/pages/OwnerBookingManager.jsx` has separate pending approval, awaiting-payment, active, upcoming paid, and history sections. The owner sees the payment deadline, status, amount, and reference. There is no owner payment or manual-confirm action. `ShopPortal.css` adjusts the owner summary grid for payment counts.

## Tests and outcome

Vitest covers customer approved-state/deadline, booking/payment status separation, awaiting-payment counts, and signed checkout form submission. Owner tests cover the separate awaiting-payment and upcoming sections. Five frontend tests pass; the production build passes. Lint reports three unrelated pre-existing warnings (effect warnings in booking pages and an unused landing-page component).

## Limitations

The frontend’s isolation depends on backend customer scoping; it cannot prove another user’s history is hidden without backend integration tests. No browser automation or desktop/mobile screenshot validation was performed.
