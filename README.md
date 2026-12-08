# Kontorol SaaS Backend

NestJS + TypeScript backend for the Kontorol multi-tenant Inventory, POS & Business Management platform.

## Stack

- **NestJS 10** (TypeScript, CQRS via `@nestjs/cqrs`)
- **TypeORM** + **PostgreSQL 16** (Docker)
- **Passport/JWT** authentication
- **Swagger/OpenAPI** documentation
- **class-validator / class-transformer** validation & serialization
- Unified response envelope, request-id tracking, global exception filter

## Quick start

```bash
# 1. Install dependencies
pnpm install

# 2. Start PostgreSQL (Docker required)
docker-compose up -d

# 3. Copy env and run
cp .env.example .env
pnpm run start:dev
```

- API base: `http://localhost:4000/api/v1`
- Swagger UI: `http://localhost:4000/api/docs`
- Health: `GET /api/v1/health`

If Docker is not available, point `DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME`
in `.env` at any reachable PostgreSQL 16 instance.

## Architecture

```
src/
  common/           # Unified response envelope, filters, interceptors, decorators
  core/             # RBAC: roles enum + permission service + PermissionsGuard
  auth/             # Auth module: register/login/refresh/logout/password/MFA/email
  tenant/           # Multi-tenancy: tenants, branches, audit logs, notifications
  modules/
    business/       # Business profile CQRS sample (commands/queries/events)
    product/        # Products & inventory CQRS (stock in/out/transfer/adjust/damaged/expired)
    pos/ orders/ customers/ suppliers/ purchases/ finance/ cash-register/
    online-store/ marketplace/ missed-sales/ reports/ settings/ team/
    platform-admin/ dashboard/   # Business domain modules (CRUD + Swagger)
  integrations/
    payment/        # Adapter-based payments (Paystack default, Monnify stub)
    email/          # Adapter-based email (Resend default, SMTP stub)
    storage/        # Adapter-based file storage (Cloudinary default, Cloudflare stub)
```

### CQRS

Commands mutate state, queries read state, events are emitted after state changes.
Each feature module registers its command/query handlers with `CqrsModule`.

### Multi-tenancy

All business entities carry a `tenantId`. Requests resolve the tenant from the
authenticated JWT payload; the `Tenant` decorator exposes it to handlers/services.

### RBAC

`BusinessRole` (owner, branch manager, cashier, inventory officer, accountant,
procurement officer, sales representative, auditor) plus platform roles
(platform admin, support, billing). Endpoints declare `@Roles(...)` and
`@Permissions('resource.action')`; `PermissionsGuard` enforces them using the
role→permission map in `core/permissions/permission.service.ts`.

## Unified response envelope

Every response follows:

```json
{
  "status": "success",
  "message": "Human readable message",
  "data": { },
  "errors": { "field": ["message"] },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-01-01T00:00:00.000Z",
    "pagination": { "page": 1, "limit": 20, "total": 100, "totalPages": 5 }
  }
}
```

Errors are normalized by `AllExceptionsFilter`; a `requestId` is attached by
`RequestIdInterceptor`.

## Scripts

| Command | Description |
| --- | --- |
| `pnpm run start:dev` | Watch mode |
| `pnpm run build` | Compile to `dist/` |
| `pnpm run start:prod` | Run compiled app |
| `pnpm run lint` | ESLint |

## Notes

- `synchronize` is enabled outside production for convenience. Production applies registered TypeORM migrations at startup.
- A platform admin is seeded on bootstrap in non-production (or when `SEED_PLATFORM_ADMIN=true`):
  - Email: `admin@kontorol.com` (override via `SEED_ADMIN_EMAIL`)
  - Password: `Admin123!` (override via `SEED_ADMIN_PASSWORD`)
  - Login requires an OTP sent to the admin email; in development the OTP is logged to the console.
