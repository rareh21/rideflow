# RideFlow Journey Policy, UX Contracts & Realtime Contract (`RF-002`, `RF-003`, `RF-006`)

## 1. Product Journey & Operational Policy (`RF-002`)

### Customer Outcome
A rider books a trip with server-calculated pricing, an eligible verified driver accepts atomically, pickup is verified via a 4-digit PIN, both parties track the trip live, and an admin oversees disputes, stalled rides, users, and refunds.

### Canonical State Machine
```text
REQUESTED -> SEARCHING_DRIVER -> DRIVER_ASSIGNED -> DRIVER_ARRIVING
          -> DRIVER_ARRIVED -> IN_PROGRESS -> COMPLETED
(REQUESTED, SEARCHING_DRIVER, DRIVER_ASSIGNED, DRIVER_ARRIVING, DRIVER_ARRIVED -> CANCELLED)
```
*(Admin override may also cancel a stuck `IN_PROGRESS` ride and release the assigned driver.)*

### Operational Policies
- **No-driver timeout:** Rides in `SEARCHING_DRIVER` auto-cancel after `RIDE_SEARCH_TIMEOUT_SECONDS` (default `120` s) via `RideTimeoutService` and notify the rider.
- **Rider cancellation:** Permitted while `SEARCHING_DRIVER`; triggers atomic refund record + durable `RefundJob` for digital payments (pending `CASH` payments are cancelled with no digital refund).
- **Driver cancellation:** Permitted in `DRIVER_ASSIGNED`, `DRIVER_ARRIVING`, or `DRIVER_ARRIVED` with reason & optional note; atomically clears `pickupOtp`, releases driver `BUSY → AVAILABLE`, creates rider refund job, and notifies both parties.
- **Driver availability & eligibility:** Drivers must hold an `AVAILABLE` status and a registered vehicle matching the requested ride class (`GO` / `PLUS` / `XL`) to accept. Admins can force `AVAILABLE ↔ OFFLINE`, never directly `BUSY`, and cannot force a `BUSY` driver offline while a ride is active.
- **Pickup security:** Random 4-digit `pickupOtp` generated on assignment/acceptance; shown only to the rider, masked to `null` for drivers and admins, and enforced before transitioning to `IN_PROGRESS`.
- **Success measures (demo/MVP):** End-to-end trip completion rate, zero double-booked drivers, zero leaked `pickupOtp` payloads, and green CI gates (`tsc`, `pnpm test`, `pnpm build`).
- **Accepted exclusions (demo scope):** Live Stripe Checkout capture/Connect payouts, proximity auto-dispatch, document uploads, in-ride chat/SOS, push/SMS/email delivery, surge pricing, and Redis/H3 spatial scaling.

---

## 2. Route-Level Experience & Accessibility Contracts (`RF-003`)

Every route in `apps/web/src/app` uses existing `rf-*` Tailwind tokens and must cover 5 states:
- **Loading:** Skeleton placeholders matching card geometry (no blank flashes).
- **Empty:** Clear icon, plain-language explanation, and primary recovery CTA.
- **Success:** Immediate confirmation banner or state transition (e.g., ride status badge, refund queued, driver set `OFFLINE`).
- **Recoverable error:** Inline `role="alert"` message preserving user context plus a **Try again** / **Refresh** button.
- **Unauthorized / session expired:** Silent single-flight token refresh on `401`; if refresh fails, clear tokens and redirect to `/login?returnUrl=...`.

Key route contracts:
- **Rider (`/rider`, `/rider/route`, `/rider/finding-driver`, `/rider/rides/[id]`, `/rider/payment`):** Lazy-loaded Leaflet maps (`ssr: false`), clear PIN card while assigned/arrived, cancellation reason dialog with fee-free notice, itemized receipt with preset/custom tipping, and two-way star rating.
- **Driver (`/driver`, `/driver/rides/[id]`, `/driver/earnings`, `/driver/vehicle`, `/driver/availability`):** Clear next-step action button per status, numeric 4-digit PIN entry before starting trip, `CancellationDialog` (`role="DRIVER"`) with rider-notification notice, and simulated earnings disclaimer.
- **Admin (`/admin`, `/admin/driver-applications`, `/admin/rides`, `/admin/users`, `/admin/payments`):** Consistent header, metric cards, search + status/role filters, pagination, keyboard-dismissible modals (`role="dialog"`, `aria-modal="true"`, `Escape`), and explicit confirmation before destructive overrides.

---

## 3. Real-Time WebSocket Event Contract (`RF-006`)

Transport: **Socket.IO** (`wss://api.rideflow.in` in prod, `http://localhost:4000` locally), authenticated via `handshake.auth.token` (access JWT), CORS governed by `CORS_ORIGIN`.

| Event | Target | Payload Summary | Client Handling |
| --- | --- | --- | --- |
| `ride.updated` | Rider & assigned driver (`pickupOtp` masked to `null` for driver) | `{ rideId, status, ride }` | Update active ride state in place; fetch payment/receipt on `COMPLETED` |
| `ride.cancelled` | Rider & assigned driver | `{ rideId, cancellationReason, cancellationNote, cancelledAt, cancelledById, refund }` | Show cancellation state + refund status card; restore driver view |
| `ride.request.created` | `drivers` room | `{ ride }` | Driver request feed updates |
| `ride.request.removed` | `drivers` room | `{ rideId }` | Remove request from available feed |
| `ride.requests.changed` | `drivers` room | `{ rideId }` | Lightweight signal prompting drivers to re-fetch requests (avoids broadcasting full rider PII) |
| `driver.location.updated` | Rider & assigned driver | `{ rideId, driverId, location: { latitude, longitude, heading, speedKmh, accuracyM, updatedAt } }` | Animate live driver marker on `DriverLiveMap` |
| `refund.updated` | Rider user ID | Sanitized `Refund` | Refresh `RefundStatusCard` |
| `payment:updated` | Rider user ID | Sanitized `Payment` | Refresh receipt/payment status |
| `payment:tip_received` | Assigned driver user ID | `{ rideId, tipAmount, totalTipAmount, totalFareWithTip, currency }` | Show live tip toast/update |

### Delivery & Reconnect Semantics
- Socket.IO handles automatic reconnection; REST endpoints (`GET /rides/:id`, `GET /rides/driver/requests`, `GET /payments/ride/:rideId`) remain the **source of truth**.
- All clients tolerate duplicate or out-of-order signals by replacing local state with the canonical API/event snapshot.
- Multi-instance scaling (post-demo) requires adding a Socket.IO Redis adapter.
