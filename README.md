# RideFlow

> Full-stack, role-based ride-hailing platform built with **Next.js 16**, **NestJS 11**, **Prisma**, **PostgreSQL**, and **Socket.IO**.

**[Live Demo: https://www.rideflow.in](https://www.rideflow.in)** · **[API Health: https://api.rideflow.in/health](https://api.rideflow.in/health)** · **[System Design](docs/system-design-and-interview-guide.md)** · *(also accessible at `https://rideflow.in` → redirects to `www`)*

> **Portfolio Demo Notice:** Payments and payouts operate in simulated/mock mode unless Stripe keys are configured. Please do not enter real passwords, personal details, or payment data on the public demo.

---

## Why This Project Stands Out

| Area | Highlight |
| --- | --- |
| **Scale of App** | **39** Next.js App Router pages · **10** NestJS controllers + Socket.IO gateway · **13** Prisma migrations · **24** Jest spec files |
| **Real-Time Architecture** | Live ride status updates & GPS driver tracking over WebSockets (`wss://api.rideflow.in`) with reconnect reconciliation |
| **Transactional Safety** | Atomic Prisma `$transaction` state transitions for ride acceptance, driver release (`BUSY → AVAILABLE`), refresh-token rotation, and durable refund job retries |
| **Security & Auth** | JWT access + SHA-256 hashed rotating refresh tokens, RBAC + fine-grained permission guards, password reset via derived HMAC tokens, `helmet`, `@nestjs/throttler` rate limiting, strict CSP headers, and DTO whitelisting |
| **Cost-Aware Engineering** | Hosted at **₹0/month** on **Vercel + Render + Neon** with automatic free fallbacks (OpenStreetMap Nominatim + OSRM when `GOOGLE_MAPS_API_KEY` is unset; `MockPaymentProvider` when `STRIPE_SECRET_KEY` is unset) |

---

## Screenshots

| Sign In | Rider Route & Fare Quotes |
| --- | --- |
| ![RideFlow Sign In](docs/screenshots/login.png) | ![Rider Route and Fare Quotes](docs/screenshots/rider-route.png) |
| **Live Tracking & Pickup PIN** | **Driver Active Ride Console** |
| ![Live Driver Tracking and PIN](docs/screenshots/rider-tracking.png) | ![Driver Active Ride Console](docs/screenshots/driver-console.png) |
| **Driver Earnings Summary** | **Admin Operations Dashboard** |
| ![Driver Earnings Summary](docs/screenshots/driver-earning.png) | ![Admin Operations Dashboard](docs/screenshots/admin-console.png) |

---

## Architecture

```mermaid
flowchart LR
    User["Rider / Driver / Admin Browser"] -->|"HTTPS + CSP"| Web["Vercel: Next.js 16 (apps/web)"]
    Web -->|"REST API (JWT + Silent Refresh)"| API["Render: NestJS 11 (apps/api)"]
    Web <-->|"Socket.IO (wss://api.rideflow.in)"| API
    API -->|"Prisma ORM"| DB[("Neon: PostgreSQL")]
    API -->|"Optional (Fallback: OSM/OSRM)"| Maps["Google Maps / OSRM + Nominatim"]
    API -->|"Optional (Fallback: Mock Provider)"| Stripe["Stripe PaymentIntents & Webhooks"]
```

```text
rideflow/
├── apps/
│   ├── web/              # Next.js 16 App Router (React 19, Tailwind CSS 4)
│   └── api/              # NestJS 11 REST API, JWT Auth, Socket.IO, Prisma ORM
├── docs/                 # Project context, role briefs, release gate & work queue
├── postman/              # Postman collection and environment
├── render.yaml           # Render Blueprint config (API)
├── docker-compose.yml    # Local PostgreSQL 18
└── package.json          # Workspace root scripts
```

---

## 2-Minute Live Demo Walkthrough

Open **`https://www.rideflow.in`** in two browser windows (**normal + incognito**) to experience the full real-time flow:

1. **Rider (Window 1):** Register a test account → enter pickup & drop-off (powered by free OSM search) → view route & fare quotes (`GO`, `PLUS`, `XL`) → book a ride → note the **4-digit Pickup PIN**.
2. **Driver (Window 2):** Register as a rider, submit a driver application *(or use a pre-approved driver account)* → approve via Admin → set up vehicle → go **AVAILABLE** → accept the live ride request.
3. **Live Trip Loop:** Watch the Rider view update instantly via WebSockets → Driver marks **Arrived** → verify a **wrong PIN is rejected** and the **right PIN starts the trip** → complete the ride → view receipt, add a tip, submit two-way reviews, and check **Driver Earnings** (`/driver/earnings`).
4. **Admin Operations (`/admin/*`):** Review driver applications, inspect platform rides (PINs masked), force-cancel or toggle driver availability (`AVAILABLE ↔ OFFLINE`), and retry failed refund jobs.

*(Note: Free-tier Render instances may take ~50s to wake after inactivity if not kept warm with a health-check ping.)*

---

## Implemented Features

### Rider Flow (`/rider/*`)
- Register/login, forgot/reset password, profile management, saved places CRUD, and preferences
- Location autocomplete, reverse geocoding, route preview, and fare quotes (`GO`, `PLUS`, `XL`)
- Ride booking with 2-minute no-driver auto-cancel timeout
- Live driver tracking map via Socket.IO + GPS broadcasts (handles `DRIVER_ARRIVED` cleanly)
- 4-digit Pickup Verification PIN/OTP (visible to rider, masked from driver & admin payloads)
- Cancellation with structured reasons and durable refund pipeline
- Post-ride receipt (with rounded distance formatting), interactive tipping, two-way ratings, payment history, and searchable ride history
- Driver application submission & reapply flow

### Driver Flow (`/driver/*`)
- Availability management (`OFFLINE`, `AVAILABLE`, `BUSY`) and vehicle management
- Live ride request feed, atomic ride acceptance, and status progression (`DRIVER_ASSIGNED → DRIVER_ARRIVING → DRIVER_ARRIVED → IN_PROGRESS` with PIN verification → `COMPLETED`)
- Driver cancellation with reason/note, atomic driver release (`BUSY → AVAILABLE`), and automatic rider refund/notification
- Earnings summary (`/driver/earnings`) with lifetime/today/7-day totals, tips, payment breakdown, and recent trips
- Searchable ride history and rider ratings

### Admin Flow (`/admin/*`)
- Operations dashboard (`/admin`)
- Driver application review portal (`/admin/driver-applications`) — approve/reject with reason and atomic role promotion
- Platform rides console (`/admin/rides`) — list/filter/search, inspect details (OTP masked), match available driver, cancel stuck rides (including `IN_PROGRESS` override)
- Users & drivers directory (`/admin/users`) — paginated role filter, search, vehicle & status visibility, Force Offline / Set Available controls
- Payments & refunds console (`/admin/payments`) — fare/tip volume aggregates, filter/search, and retry failed refund jobs

### Security & Payments
- JWT access tokens + SHA-256 hashed 7-day rotating refresh tokens (`POST /auth/refresh`) with single-flight silent refresh on the client
- Zero-migration forgot/reset password flow using per-user derived HMAC tokens (revokes all active refresh tokens on reset; demo token hidden in production)
- Role guards (`RIDER`, `DRIVER`, `ADMIN`), permission guards, and strict DTO validation (`whitelist` + `forbidNonWhitelisted`)
- `helmet` security headers, `@nestjs/throttler` rate limiting (stricter limits on `/auth/login`, `/auth/register`, `/auth/forgot-password`), and strict Vercel CSP headers
- Dynamic `CORS_ORIGIN` configuration for HTTP and Socket.IO
- Stripe `PaymentProvider` (`capture_method: 'manual'`), webhook verification (`payment_intent.amount_capturable_updated`, `succeeded`, `canceled`, `charge.refunded`), and Stripe Elements checkout UI — falls back automatically to `MockPaymentProvider` when unset

---

## Local Setup

### 1. Prerequisites
- Node.js 20+
- pnpm 11+
- Docker (for PostgreSQL 18)

### 2. Start PostgreSQL
```powershell
docker compose up -d
```

### 3. Configure Environment
Copy `apps/api/.env.example` to `apps/api/.env` and fill in values:

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `JWT_ACCESS_SECRET` | Yes | Strong secret for access JWTs (≥32 chars in production) |
| `JWT_REFRESH_SECRET` | Yes | Strong secret for refresh tokens (≥32 chars in production) |
| `CORS_ORIGIN` | No | Comma-separated frontend origins (defaults to `http://localhost:3000`) |
| `GOOGLE_MAPS_API_KEY` | No | Backend-only Google Maps key; falls back to OSM/OSRM if omitted |
| `STRIPE_SECRET_KEY` | No | Enables Stripe provider; falls back to `MockPaymentProvider` if omitted |
| `STRIPE_WEBHOOK_SECRET` | No | Stripe webhook signing secret |

For the web client (`apps/web/.env.local`):
- `NEXT_PUBLIC_API_URL=http://localhost:4000`
- `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` *(optional — omit for mock payment mode)*

### 4. Install, Migrate & Run
```powershell
pnpm install
pnpm --filter api exec prisma migrate deploy
pnpm --filter api start:dev
# In a second terminal:
pnpm --filter web dev
```

---

## Workspace Commands

```powershell
pnpm build              # Build API and Web apps
pnpm lint               # Run non-mutating ESLint checks on API and Web
pnpm test               # Run API unit & lifecycle tests (--runInBand)
pnpm prisma:validate    # Validate Prisma schema
pnpm generate:postman   # Regenerate Postman collection
```

---

## Production Stack (₹0/month)
- **Database:** [Neon](https://neon.tech) PostgreSQL (Singapore region, 13 migrations applied)
- **API:** [Render](https://render.com) Web Service (`render.yaml`, Singapore region, custom domain `api.rideflow.in`)
- **Web:** [Vercel](https://vercel.com) Hobby Plan (`apps/web`, custom domains `rideflow.in` & `www.rideflow.in`)
- **DNS:** GoDaddy (`A @ → 216.198.79.1`, `CNAME www → Vercel`, `CNAME api → Render`)

---

## Known Demo Limitations
- Payments run in mock mode by default; Stripe Elements checkout UI and lifecycle capture/cancel/refund webhooks activate automatically once `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` are configured.
- Driver earnings are simulated totals from completed trips (no live bank payouts / Stripe Connect).
- Proximity-based dispatch, vehicle class matching, in-ride chat/SOS, push/SMS/email delivery, Admin MFA/`AuditLog`, and Redis/H3 scaling are intentional post-demo items.
- Fallback map tiles/routing rely on public OpenStreetMap & OSRM servers (suitable for low-volume demos only).
