# RideFlow — System Design & Interview Guide

> **Live Demo:** [https://www.rideflow.in](https://www.rideflow.in) · **API Health:** [https://api.rideflow.in/health](https://api.rideflow.in/health) · **Keep-Alive Ping:** [https://api.rideflow.in/ping](https://api.rideflow.in/ping)

This document captures the **actual implemented architecture** of RideFlow (no hypothetical fluff) and gives you ready-to-use scripts for explaining design decisions, trade-offs, and scaling paths in technical interviews.

---

## 1. High-Level Architecture

RideFlow is a **modular monolith** monorepo (`apps/web` + `apps/api`) deployed on a zero-cost production stack:

```mermaid
flowchart TB
    Client["Browser (Rider / Driver / Admin)"]
    Vercel["Vercel Hobby: Next.js 16 (39 routes, CSP, SSR/Static)"]
    Render["Render Web Service: NestJS 11 API + Socket.IO Gateway"]
    Neon[("Neon PostgreSQL 18 (13 Prisma migrations)")]
    OSM["OpenStreetMap Nominatim + OSRM (Free Fallback)"]
    GMaps["Google Maps Routes & Places API (Optional)"]
    Stripe["Stripe PaymentIntents & Webhooks (Optional)"]
    Uptime["UptimeRobot (10m ping on /ping)"]

    Client -->|"HTTPS + Security Headers"| Vercel
    Client -->|"REST (JWT + Silent Refresh)"| Render
    Client <-->|"Socket.IO (wss://api.rideflow.in)"| Render
    Render -->|"Prisma ORM + $transaction"| Neon
    Render -.->|"Primary when key set"| GMaps
    Render -->|"Fallback when unset"| OSM
    Render -.->|"Two-phase auth (Mock fallback)"| Stripe
    Uptime -->|"GET /ping (no DB query)"| Render
```

### Why a Modular Monolith (instead of microservices)?
- Single deployable backend (`apps/api`) gives **ACID transactions** across rides, drivers, payments, and refund jobs inside PostgreSQL — eliminating distributed saga complexity for an MVP/portfolio scale.
- Clean module boundaries (`auth`, `authorization`, `users`, `drivers`, `vehicles`, `locations`, `rides`, `payment`, `modules/driver-location`, `prisma`) allow future extraction without rewriting domain logic.

---

## 2. Backend Module & API Surface

10 REST controllers + 1 Socket.IO gateway:

| Module | Controller / Gateway | Responsibility |
| --- | --- | --- |
| Core | `AppController` | `GET /ping` (DB-free keep-alive), `GET /health` (`SELECT 1`), `GET /users/count` (`ADMIN`-only) |
| Auth | `AuthController` | Register, login, refresh rotation, logout, forgot/reset password |
| Users | `UsersController` | Profile CRUD, saved places, preferences, password change, admin directory |
| Drivers | `DriversController` | Driver onboarding/application, admin approve/reject, status (`OFFLINE`/`AVAILABLE`/`BUSY`), earnings summary, admin status override |
| Vehicles | `VehiclesController` | Vehicle registration & updates (maps make/model → `GO`/`PLUS`/`XL`) |
| Locations | `LocationsController` | Autocomplete & reverse geocoding (Google Places → OSM Nominatim fallback) |
| Driver Telemetry | `DriverLocationController` | Driver GPS coordinate persistence & rider/driver lookup |
| Rides | `RidesController` + `RidesGateway` | Quotes, booking, atomic accept, status progression + PIN check, rider/driver/admin cancellation, receipts, reviews, history, live WS events |
| Payments | `PaymentController` | PaymentIntent creation, mock/Stripe processing, tipping, admin ledger |
| Webhooks | `StripeWebhookController` | Raw-body signature verification for Stripe lifecycle events |

---

## 3. Data Model & Indexing Strategy

```mermaid
erDiagram
    User ||--o| Driver : "can become"
    User ||--o| DriverApplication : "submits"
    User ||--o| UserPreference : "has"
    User ||--o{ SavedPlace : "saves"
    User ||--o{ RefreshToken : "holds"
    User ||--o{ Ride : "requests as rider"
    Driver ||--o| Vehicle : "drives"
    Driver ||--o| DriverLocation : "broadcasts"
    Driver ||--o{ Ride : "fulfills"
    Location ||--o{ Ride : "pickup / destination"
    Ride ||--o{ RideReview : "receives (unique per reviewer)"
    Ride ||--o| Payment : "settled by"
    Ride ||--o| Refund : "may trigger"
    Payment ||--o| Refund : "refunded by"
    Refund ||--o| RefundJob : "processed by"
```

### Notable Schema & Index Choices
- **`DriverStatus` (`OFFLINE`, `AVAILABLE`, `BUSY`)** indexed on `Driver(status)` for fast dispatch / admin matching.
- **`Ride` indexes:** `(riderId)`, `(driverId)`, `(status)`, `(createdAt)` — supports rider/driver history, active-ride lookup, and admin filtering.
- **`RideReview` unique constraint:** `@@unique([rideId, reviewerId])` prevents duplicate ratings at the DB level.
- **`Payment` 1:1 with `Ride`** (`rideId @unique`) and indexed on `(providerPaymentId)` for fast Stripe webhook correlation.
- **`RefundJob` durable queue indexes:** `@@index([status, nextRetryAt])` for worker polling, `@@index([lockedAt])` for crash recovery, and `idempotencyKey @unique` to guarantee at-most-once provider refunds.
- **`RefreshToken` stores `tokenHash` (SHA-256)** — never raw tokens.

---

## 4. Ride Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> REQUESTED
    REQUESTED --> SEARCHING_DRIVER
    SEARCHING_DRIVER --> DRIVER_ASSIGNED : acceptRide (atomic $transaction)
    SEARCHING_DRIVER --> CANCELLED : rider / admin cancel OR 2m timeout
    DRIVER_ASSIGNED --> DRIVER_ARRIVING : driver updates status
    DRIVER_ARRIVING --> DRIVER_ARRIVED : driver marks arrived
    DRIVER_ARRIVED --> IN_PROGRESS : 4-digit pickup PIN verified
    IN_PROGRESS --> COMPLETED : trip completed (capture payment)
    DRIVER_ASSIGNED --> CANCELLED : rider / driver / admin cancel
    DRIVER_ARRIVING --> CANCELLED : rider / driver / admin cancel
    DRIVER_ARRIVED --> CANCELLED : rider / driver / admin cancel
    IN_PROGRESS --> CANCELLED : admin override only
    COMPLETED --> [*]
    CANCELLED --> [*]
```

### Hard Invariants Enforced Server-Side
1. **Only valid forward transitions** are allowed (no jumping from `SEARCHING_DRIVER` straight to `COMPLETED`).
2. **Pickup Verification PIN (`pickupOtp`):**
   - Generated when a ride is booked/assigned.
   - Visible **only to the rider** — explicitly stripped/masked (`pickupOtp: null`) from driver REST responses, admin views, and driver WebSocket payloads (`RidesGateway.emitRideUpdated`).
   - Required to transition `DRIVER_ARRIVED → IN_PROGRESS`.
3. **Driver availability coupling:**
   - Accepting a ride atomically sets `driver.status = BUSY`.
   - Completing or cancelling atomically releases `driver.status = AVAILABLE`.
   - Admin status toggles block directly assigning `BUSY` or flipping a currently `BUSY` driver offline mid-trip.

---

## 5. Six Engineering Deep Dives (Interview Gold)

### A. Preventing Double-Accept Race Conditions
- **Problem:** Two available drivers click **Accept** on the same ride at the exact same millisecond.
- **Solution:** Inside `prisma.$transaction`, the ride acceptance verifies the ride is still `SEARCHING_DRIVER` with `driverId: null` and the driver is still `AVAILABLE` before atomically updating both rows. Only one transaction wins; the loser gets a conflict error and removes the stale request from its feed via `ride.request.removed`.
- **Scaling upgrade:** Add optimistic conditional update (`UPDATE rides SET driver_id = $1, status = 'DRIVER_ASSIGNED' WHERE id = $2 AND status = 'SEARCHING_DRIVER' AND driver_id IS NULL`) or distributed Redis locks when sharding dispatch workers.

### B. Real-Time Security & Data Isolation (`RidesGateway`)
- **Problem:** WebSocket clients shouldn't be able to eavesdrop on other users' rides or pickup PINs.
- **Solution:**
  - On connect, `handleConnection` verifies `client.handshake.auth.token` with `JwtService.verifyAsync`. Invalid/missing tokens are immediately disconnected.
  - Every user joins `user:${userId}` derived **only from the verified JWT** (never client-supplied).
  - Drivers also join the `drivers` room. When ride state changes, **full payloads** go only to `user:${riderId}` and `user:${driverId}` (with `pickupOtp: null` stripped for the driver). Everyone else in `drivers` receives only a lightweight invalidation event (`ride.requests.changed`, `{ rideId }`) so rider data is never broadcast globally.
  - Live events emitted: `ride.updated`, `ride.request.created`, `ride.request.removed`, `ride.requests.changed`, `driver.location.updated`, `ride.cancelled`, `refund.updated`.
  - Frontend pairs Socket.IO with **reconnect reconciliation** (re-fetches active ride/requests on reconnect so missed events never leave stale UI).

### C. Durable Refund Job Queue (`RefundJob` Table)
- **Problem:** A ride cancellation succeeds in Postgres, then the payment provider API times out or the Node process crashes before issuing the refund.
- **Solution:**
  - Cancellations atomically create a `Refund` row and a `RefundJob` row (`status: PENDING`, unique `idempotencyKey`, `maxAttempts: 5`) inside the **same DB transaction** as the ride cancellation (transactional outbox pattern).
  - A background loop inside `RefundService` runs every **30 seconds** (`recoverCrashedJobs()` + `processPendingJobs()`), using `lockedAt` / `lockedBy` lease fields to recover stuck `PROCESSING` jobs and `nextRetryAt` for scheduled retries.
  - `idempotencyKey` is forwarded directly to Stripe (`stripe.refunds.create(..., { idempotencyKey })`), so retries can never double-refund a rider.
  - Admins can inspect and manually retry failed refund jobs from `/admin/payments`.

### D. Two-Phase Payments & Provider Strategy Pattern
- **Two-phase authorization:** `StripePaymentProvider` creates `PaymentIntent`s with `capture_method: "manual"` — funds are **held** on booking/auth, **captured** on `COMPLETED`, and **cancelled** on zero-fee cancellation (outside the DB `$transaction` so slow external calls never hold DB locks).
- **Webhooks:** `POST /payments/webhook/stripe` uses NestJS `{ rawBody: true }` to cryptographically verify `Stripe-Signature` and handles `payment_intent.amount_capturable_updated`, `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled`, and `charge.refunded`.
- **Automatic fallback:** `PAYMENT_PROVIDER` factory swaps seamlessly between `StripePaymentProvider` and `MockPaymentProvider` based on `STRIPE_SECRET_KEY`. Same pattern applies to routing/geocoding (`GoogleRoutesProvider` → legacy Directions → OSRM → Haversine road formula; `GooglePlacesProvider` → OSM Nominatim).

### E. Auth, Token Rotation & Zero-Migration Password Reset
- **Short-lived JWT access token** + **7-day opaque refresh token** stored as a **SHA-256 hash** in `RefreshToken`.
- `POST /auth/refresh` **atomically rotates** (deletes old hash + creates new hash) inside `$transaction`.
- Frontend (`apps/web/src/lib/api.ts`) implements **single-flight silent refresh** on `401` — if 5 parallel API calls return `401` simultaneously, only **one** refresh request fires and all 5 callers await and retry with the new token.
- **Zero-migration Forgot/Reset Password:** signs a reset token with an HMAC secret derived from `JWT_REFRESH_SECRET` + the user's current `passwordHash`. Once the password changes, `passwordHash` changes — automatically invalidating the reset link **without storing a reset-token column**. All refresh tokens are revoked on password reset. Demo reset tokens are hidden in `production` unless `ALLOW_DEMO_PASSWORD_RESET=true`.

### F. Production Ops, Security Hardening & Free-Tier Economics
- **Security layers:** `helmet`, `@nestjs/throttler` (global `120/min`, auth login/register `10/min`, forgot-password `5/min`, refresh `20/min`), strict `CORS_ORIGIN` whitelist shared across HTTP and Socket.IO, DTO `whitelist` + `forbidNonWhitelisted`, Vercel CSP headers (`geolocation=(self)`), `validateRequiredEnv()` enforcing ≥32-char secrets in production.
- **Quota-aware keep-alive:** `GET /health` runs `SELECT 1` for DB readiness checks, while **`GET /ping`** returns `{ status: "ok" }` with **zero DB queries**. UptimeRobot pings `/ping` every 10 minutes — keeping Render's free tier warm (sleeps at 15 min) while letting Neon PostgreSQL **scale to zero** to protect free monthly compute hours!

---

## 6. Known Trade-Offs & How It Scales (100× Traffic)

Be upfront about limitations — interviewers **love** candidates who know their own system's ceilings:

| Current Design (Demo / MVP) | Bottleneck at Scale | Production Upgrade Path |
| --- | --- | --- |
| In-memory `RideTimeoutService` (`Map<rideId, NodeJS.Timeout>`) | Timers lost on server restart; breaks with >1 API replica | Delayed job queue (**BullMQ + Redis**) or periodic Postgres sweep (`expiresAt < now()`) |
| Single Socket.IO instance | Clients on Instance A don't receive events emitted from Instance B | **`@socket.io/redis-adapter`** (pub/sub fan-out across pods) |
| Broadcast request signal to all online drivers | Too noisy at thousands of drivers per city | **Uber H3 hexagonal indexing** + **Redis GEO** to fan out only to nearest k-ring drivers matching vehicle class |
| `DriverLocation` upserted to Postgres on every GPS tick | High write amplification under 10k active drivers | Write hot telemetry to **Redis** (TTL) and batch-flush historical trails to Postgres/TimescaleDB |
| `setInterval` refund poller inside the API process | Competes with HTTP event loop; duplicates across replicas | Dedicated worker process using `FOR UPDATE SKIP LOCKED` or BullMQ |
| `sessionStorage` JWT tokens | Readable by JS if an XSS ever occurred | **`HttpOnly; Secure; SameSite=Lax`** cookie sessions + CSRF protection |
| Single `ADMIN` account created via idempotent seed | No MFA or immutable audit trail | TOTP MFA, append-only `AuditLog` table, and dual-approval admin actions |

---

## 7. How to Present RideFlow in an Interview

### 30-Second Elevator Pitch
> "I built **RideFlow**, a full-stack, role-based ride-hailing platform using **Next.js 16, NestJS 11, Prisma/PostgreSQL, and Socket.IO**, deployed live at **`rideflow.in`** on a **₹0/month** stack (Vercel, Render, Neon). It covers the complete Rider, Driver, and Admin lifecycle — real-time GPS tracking, a 4-digit pickup PIN security flow, atomic ride matching, two-phase Stripe-ready payments, and a durable Postgres-backed refund retry queue. On top of features, I focused heavily on correctness, security, and cost-aware engineering."

### 2-Minute Guided Walkthrough
1. **Context (15s):** Three roles (`RIDER`, `DRIVER`, `ADMIN`), 39 frontend routes, 10 backend controllers + Socket.IO gateway, 13 Prisma migrations, 24 Jest spec files.
2. **Core Flow (30s):** Rider searches (Google Places with free OSM fallback) → quotes `GO`/`PLUS`/`XL` → books (2-min timeout) → Driver accepts atomically → live tracking over authenticated Socket.IO rooms → wrong PIN rejected, right PIN starts ride → completes → receipt, tip, review, earnings.
3. **One Hard Problem (45s):** Pick **double-accept race conditions + OTP masking** *or* the **durable `RefundJob` outbox queue with idempotency keys & 30s crash recovery**. Mention *why* you built it that way and the exact failure mode it prevents.
4. **Ops & Trade-Offs (30s):** Zero-cost deployment with automatic provider fallbacks, `GET /ping` vs `GET /health` so UptimeRobot keeps Render awake without burning Neon's compute hours, and 2 honest upgrades for scale (Redis Socket.IO adapter + H3/Redis GEO dispatch).

### 5-Minute Whiteboard Order
1. Requirements & 3 roles (Rider, Driver, Admin)
2. High-level box diagram (Vercel → Render NestJS/WS → Neon PG + external provider adapters)
3. Ride state machine (`REQUESTED → ... → COMPLETED / CANCELLED`) + `DRIVER_ARRIVED` PIN gate
4. Data model highlights (`Ride`, `Payment`, `Refund`, `RefundJob`, `DriverLocation`, `RefreshToken`)
5. Deep dive on 1–2 topics interviewer probes (concurrency, WS auth, payments/refunds, scaling to 100×)

---

## 8. 10 Tough Interview Questions & Strong Answers

1. **"How do you stop two drivers from accepting the same ride?"**
   Inside a Prisma `$transaction`, I validate both `ride.status === SEARCHING_DRIVER && driverId === null` and `driver.status === AVAILABLE` before updating both rows. One succeeds; the other fails safely and clears the request from its UI.

2. **"Why not store driver GPS only in WebSocket memory?"**
   Memory is lost on reconnect or page refresh. Persisting the latest coordinate per driver in `DriverLocation` (`driverId @unique`) lets a rider immediately hydrate the map on load/reconnect, while Socket.IO pushes live deltas. At high scale, I'd move the hot write path to Redis with TTL and batch-flush trails to Postgres.

3. **"How do you prevent a driver from seeing the rider's pickup PIN?"**
   Defense in depth: the PIN (`pickupOtp`) is stripped at the REST serialization layer for drivers/admins *and* explicitly nulled (`pickupOtp: null`) inside `RidesGateway.emitRideUpdated` before emitting to the driver's private room.

4. **"What happens if the server crashes right after a ride is cancelled but before Stripe refunds the rider?"**
   The cancellation commits both `Refund` and `RefundJob` (`PENDING`, unique `idempotencyKey`) in the same DB transaction. On restart, `RefundService.onModuleInit()` runs `recoverCrashedJobs()`, picks up uncompleted jobs every 30s, and sends Stripe the same `idempotencyKey` so retries never double-refund.

5. **"Why did you build a `/ping` endpoint when you already had `/health`?"**
   `/health` executes `SELECT 1` to verify DB readiness. Pinging `/health` 24×7 from UptimeRobot would stop Neon Postgres from scaling to zero and burn its free monthly compute-hour cap. A DB-free `/ping` keeps Render's web dyno warm while letting Neon sleep when idle.

6. **"How does your forgot-password flow work without a password-reset table?"**
   It derives an HMAC signing secret from `JWT_REFRESH_SECRET` combined with the user's current `passwordHash`. The moment the password is updated, the old hash changes, automatically invalidating the reset token. Resetting also revokes all `RefreshToken` rows so compromised sessions are kicked out immediately.

7. **"How do you handle 5 simultaneous `401` errors on the frontend when an access token expires?"**
   Single-flight silent refresh in `apps/web/src/lib/api.ts`: a shared `inFlightRefresh` promise ensures only one `POST /auth/refresh` call hits the backend while all 5 callers await it. That's critical because refresh tokens rotate atomically — parallel refresh calls would otherwise revoke each other.

8. **"Why did you choose `capture_method: 'manual'` for Stripe?"**
   Same reason Uber does: ride fares can change or cancel before pickup. Pre-authorizing on booking and capturing on `COMPLETED` (or cancelling the hold on zero-fee cancel) avoids unnecessary card refunds and processing fees. Both capture and cancel happen outside the DB transaction so external network latency never holds DB locks.

9. **"Why didn't you use Kafka, Kubernetes, or microservices?"**
   Premature distribution adds operational overhead and distributed failure modes with zero benefit for a single-region demo. A modular monolith with strict module boundaries, Postgres `$transaction`, and clean provider interfaces delivers stronger consistency at ₹0/month — and I know exactly which seam (dispatch, telemetry, jobs) to extract first when traffic justifies it.

10. **"What would you fix first if real paying customers started using this tomorrow?"**
    Three things in order: (1) move JWTs from `sessionStorage` to `HttpOnly; Secure; SameSite` cookies with CSRF protection, (2) add Admin TOTP MFA + an append-only `AuditLog` table, and (3) replace in-memory `RideTimeoutService` timers with a persistent delayed queue (BullMQ/Redis or a Postgres sweep) alongside a Socket.IO Redis adapter for horizontal scaling.
