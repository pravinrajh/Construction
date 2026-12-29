# Tenant security

Tenant isolation is enforced in the API. The frontend can display a company id, but the server decides which company a request may touch.

## Request checks

1. `requireAuth` verifies the JWT signature and expiry, then loads the refresh session and user.
2. The session must be unrevoked, unreplaced, and unexpired. The user must be `ACTIVE`.
3. When the token carries `tid`, it must equal `refresh_sessions.active_tenant_id`.
4. `requireTenant` refuses a request that has no active company with `403 TENANT_REQUIRED`. If the client sends `x-tenant-id`, that header must equal the session's active company. A mismatch returns `403 CROSS_TENANT`.
5. Company permission checks load roles through the membership of the active company. `SUPER_ADMIN` bypasses company permission checks and still cannot be impersonated by a company role.
6. `GET` and `PUT /api/v1/tenants/:id` return `403 CROSS_TENANT` when the id is not the active company, unless the caller is a SaaS Super Admin.
7. `POST /api/v1/tenants/switch` returns `403 TENANT_SWITCH_DENIED` unless the user has an active membership in an active company.

Composite foreign keys on `user_roles` and `role_permissions` make it impossible to attach a role or permission from company A to a membership in company B.

## What the client must not be trusted for

- A body or header `tenant_id` does not select the company by itself.
- A company role named admin is not a platform administrator.
- A JWT that still has a valid signature is not enough after logout, rotation, or a tenant switch that changed `tid`.

## Platform boundary

`/api/v1/saas-admin/*` uses `requirePlatformAdmin`. The check reads `users.platform_role` on every request. Company Admin, including a user who holds `company_admin` in every company, receives `403 PLATFORM_FORBIDDEN`.

## Secrets

| Secret | Where it lives |
| --- | --- |
| Password | bcrypt hash on `users.password_hash` |
| Access token | Memory in the browser, `Authorization` header in transit |
| Refresh token | HttpOnly, SameSite=Lax cookie. `Secure` is set in production. Only the SHA-256 hash is stored. |
| Reset and invite tokens | Returned once to the mailer or inviting admin. Only the SHA-256 hash is stored. |

Redux does not persist, and the SPA does not write tokens to web storage.

## Tests

`npm test` in `backend` runs the authentication and tenant suite against an in-memory store. It covers valid login, invalid password, an expired access token, refresh rotation and reuse, logout, company registration, membership in two companies, a refused tenant switch, cross-company reads, and the refusal of SaaS Admin routes to a Company Admin.

The suite does not connect to MySQL. Apply `npx prisma migrate deploy` separately once `DATABASE_URL` authenticates.
