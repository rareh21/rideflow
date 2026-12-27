# RideFlow Security & Release Gate (`RF-005`)

Every milestone or production deployment must satisfy this checklist before release.
Critical failures cannot be waived by implementation; record command output or manual
evidence directly in the ticket hand-off.

## 1. Authentication & Session Security
| Check | Verification | Severity | Owner |
| --- | --- | --- | --- |
| Password hashing uses bcrypt (12 rounds); `passwordHash` is never returned in API payloads | Code review + unit tests (`users.service.spec.ts`, `auth.service.spec.ts`) | Critical | Platform |
| Refresh tokens stored as SHA-256 hashes, rotated atomically, replay/expiry rejected | `pnpm --filter api test -- src/auth` | Critical | Platform |
| `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET` fail fast when missing (and require ≥32 chars in prod) | `validateRequiredEnv()` (`src/config/env.spec.ts`) | Critical | Platform |
| Logout deletes server refresh tokens and clears client `accessToken` + `refreshToken` | Manual two-tab logout check | High | Quality |
| Unauthenticated requests redirect to `/login?returnUrl=...` after single-flight refresh fails | Manual expired-token check | High | Quality |
| Production move: migrate from `sessionStorage` to `HttpOnly; Secure; SameSite=Lax` cookies | Deferred post-demo (REQ-11) | Medium | Platform |

## 2. Authorization, RBAC & IDOR Prevention
| Check | Verification | Severity | Owner |
| --- | --- | --- | --- |
| Every protected route enforces `JwtAuthGuard` + `RolesGuard` / `PermissionsGuard` | Controller audit | Critical | Quality |
| Rider/driver ownership enforced on rides, receipts, reviews, payments, refunds, saved places | `rides.lifecycle.spec.ts`, `rides.cancellation.spec.ts`, `refund.service.spec.ts` | Critical | Platform |
| `pickupOtp` masked to `null` for `DRIVER` and `ADMIN` responses and WebSocket events | `rides.lifecycle.spec.ts` + `rides.gateway.ts` | Critical | Quality |
| `GET /users/count`, `GET /users`, `GET /rides`, `GET /payments`, `GET /payments/refunds`, `PATCH /drivers/:id/status` are `ADMIN`-only | Controller review + 403 manual test as rider/driver | Critical | Quality |
| No public self-registration as `DRIVER` or `ADMIN` | `auth.service.ts` always creates `UserRole.RIDER` | Critical | Quality |

## 3. Input Validation, Transport & Abuse Protection
| Check | Verification | Severity | Owner |
| --- | --- | --- | --- |
| Global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`) | `apps/api/src/main.ts` | Critical | Platform |
| `helmet()` headers + dynamic `CORS_ORIGIN` on HTTP and Socket.IO | `main.ts`, `rides.gateway.ts`, `cors.spec.ts` | High | Platform |
| Rate limiting active (`120/min` global, `10/min` login/register, `20/min` refresh; health & Stripe webhook skipped) | `app.module.ts`, `auth.controller.ts`, `app.controller.ts` | High | Platform |
| Frontend security headers & CSP (`apps/web/vercel.json`) with `geolocation=(self)` | JSON check + browser DevTools header inspection after deploy | High | Quality |
| No secrets, `.env` files, or real customer data committed to git | `git status` / secret scan before push | Critical | Quality |

## 4. Automated Verification Gate (Required Evidence Format)
```text
pnpm prisma:validate          -> exit 0 (schema valid)
pnpm --filter api exec tsc --noEmit -> exit 0 (0 errors)
pnpm test                     -> 24/24 suites, 270/270 tests pass
pnpm build                    -> exit 0 (API + Web 37/37 routes)
```
Plus manual smoke test on live URL (`https://rideflow.in`):
1. Rider registers → quotes → books → sees 4-digit PIN.
2. Admin approves driver application → driver sets vehicle → goes `AVAILABLE` → accepts ride.
3. Wrong PIN rejected (`400`); right PIN starts trip → completes → receipt + tip + review.
4. Rider/driver/admin cancellation releases `BUSY` driver back to `AVAILABLE` and triggers eligible refund.
5. `wss://api.rideflow.in` delivers live updates with zero CORS or CSP console errors.
