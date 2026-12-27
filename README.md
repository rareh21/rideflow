# RideFlow

> Full-stack, role-based ride-hailing platform built with **Next.js 16**, **NestJS 11**, **Prisma**, **PostgreSQL 18**, and **Socket.IO**.

> **Live Demo:** **[https://www.rideflow.in](https://www.rideflow.in)** (also `https://rideflow.in` → redirects to `www`) · **API Health:** [https://api.rideflow.in/health](https://api.rideflow.in/health)
>
> Hosted on a zero-cost stack: **Vercel** (Next.js web) · **Render** (NestJS API + Socket.IO) · **Neon** (PostgreSQL). *(Free-tier Render instances may take ~50s to wake after inactivity.)*

> **Portfolio Demo Notice:** Payments and payouts operate in simulated/mock mode unless Stripe test/live keys are explicitly configured. Do not use real passwords, personal details, or payment data on a public demo instance.

---

## Architecture

```text
rideflow/
├── apps/
│   ├── web/              # Next.js 16 App Router (React 19, Tailwind CSS 4)
│   └── api/              # NestJS 11 REST API, JWT Auth, Socket.IO, Prisma ORM
├── docs/                 # Project context, role briefs, and work queue
├── postman/              # Postman collection and environment
├── docker-compose.yml    # Local PostgreSQL 18
└── package.json          # Workspace root scripts
```

---

## Implemented Features

### Rider Flow (`/rider/*`)
- Register/login, profile management, saved places CRUD, preferences, and password change
- Location autocomplete, reverse geocoding, route preview, and fare quote (`GO`, `PLUS`, `XL`)
- Ride booking with 2-minute no-driver auto-cancel timeout
- Live driver tracking map via Socket.IO + GPS broadcasts
- 4-digit Pickup Verification PIN/OTP (visible to rider, masked from driver payloads)
- Cancellation with structured reasons and durable refund pipeline
- Post-ride receipt, interactive tipping (preset/custom), two-way ratings, payment history, and searchable ride history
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
- Platform rides console (`/admin/rides`) — list/filter/search, inspect details (OTP masked), match available driver, cancel stuck rides
- Users & drivers directory (`/admin/users`) — paginated role filter, search, vehicle & status visibility
- Payments & refunds console (`/admin/payments`) — fare/tip volume aggregates, filter/search, and retry failed refund jobs

### Security & Payments
- JWT auth, role guards (`RIDER`, `DRIVER`, `ADMIN`), permission guards, DTO validation (`whitelist` + `forbidNonWhitelisted`)
- `helmet` security headers, `@nestjs/throttler` rate limiting (stricter limits on `/auth/login` and `/auth/register`)
- Dynamic `CORS_ORIGIN` configuration for HTTP and Socket.IO
- Google Maps APIs (optional — falls back automatically to free OpenStreetMap Nominatim + OSRM when unset)
- Stripe PaymentProvider (`RF-010`) with automatic `MockPaymentProvider` fallback when `STRIPE_SECRET_KEY` is unset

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
| `JWT_ACCESS_SECRET` | Yes | Strong secret for access JWTs |
| `JWT_REFRESH_SECRET` | Yes | Strong secret for refresh tokens |
| `CORS_ORIGIN` | No | Comma-separated frontend origins (defaults to `http://localhost:3000`) |
| `GOOGLE_MAPS_API_KEY` | No | Backend-only Google Maps key; falls back to OSM/OSRM if omitted |
| `STRIPE_SECRET_KEY` | No | Enables Stripe provider; falls back to `MockPaymentProvider` if omitted |
| `STRIPE_WEBHOOK_SECRET` | No | Stripe webhook signing secret |

For the web client (`apps/web/.env.local`):
- `NEXT_PUBLIC_API_URL=http://localhost:4000`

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
pnpm test               # Run API unit tests (--runInBand)
pnpm prisma:validate    # Validate Prisma schema
pnpm generate:postman   # Regenerate Postman collection
```

---

## Deploying as a Free Personal / Portfolio Demo
1. **Database:** Create a free PostgreSQL database (Neon / Supabase / Render Postgres) and run `pnpm --filter api exec prisma migrate deploy`.
2. **API (`apps/api`):** Deploy to a persistent Node host (Render / Railway / Fly.io — required for Socket.IO).
   - Build: `pnpm --filter api exec prisma generate && pnpm --filter api build`
   - Start: `pnpm --filter api exec prisma migrate deploy && pnpm --filter api start:prod`
   - Set `DATABASE_URL`, fresh `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CORS_ORIGIN` (your Vercel URL), and `PORT`.
   - Leave `STRIPE_SECRET_KEY` unset for zero-cost mock mode, and leave `GOOGLE_MAPS_API_KEY` unset (or set strict billing quotas/budget alerts).
3. **Web (`apps/web`):** Deploy to Vercel with `NEXT_PUBLIC_API_URL` pointing to your live HTTPS API URL.
4. **Demo Tip:** Open two browser sessions (regular + incognito) to test Rider and Driver flows in real time.

---

## Known Demo Limitations
- Payments run in mock mode by default; Stripe Elements checkout UI and lifecycle capture/cancel/refund webhooks are implemented in code and activate automatically once `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` are configured.
- Driver earnings are simulated totals from completed trips (no live bank payouts / Stripe Connect).
- Proximity-based dispatch, vehicle class matching, in-ride chat/SOS, push/SMS/email delivery, and Redis/H3 scaling are post-demo items.
- Fallback map tiles/routing rely on public OpenStreetMap & OSRM servers (suitable for low-volume demos only).
