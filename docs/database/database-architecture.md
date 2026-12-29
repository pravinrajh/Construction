# Database architecture

SIPL Workflow 360 uses one shared MySQL 8 database, `sipl_workflow`, accessed through Prisma ORM 7.10.1. Every company lives in the same database. Tenant-owned rows carry `tenant_id`, and the foreign keys below make a cross-tenant link invalid.

Lead Management is the first ERP table set in this schema: `leads`, `lead_sequences`, `lead_status_histories`, and `lead_documents`. Each row carries `tenant_id`. Projects, invoices, payroll, and the other ERP tables are still added by the module that owns them.

## Connection

Prisma 7 keeps the datasource URL out of `schema.prisma`. The CLI reads it from `backend/prisma7.config.ts`:

```ts
datasource: {
  url: process.env['DATABASE_URL'],
}
```

The API does not use that URL directly. Prisma Client is constructed in `backend/src/config/database/index.ts` with the MySQL driver adapter `@prisma/adapter-mariadb`. The adapter receives host, port, user, password, and database parsed from `DATABASE_URL`.

```text
DATABASE_URL="mysql://USER:PASSWORD@localhost:3306/sipl_workflow"
```

`backend/.env` is gitignored. Only `backend/.env.example` is committed, and it contains placeholders.

## Identifier and column standards

- Primary keys are UUID strings stored as `CHAR(36)`. Prisma generates them with `@default(uuid())`, which MySQL can store without a native UUID column type.
- Timestamps are `created_at` and `updated_at`, both `DATETIME(3)`.
- Table and column names are `snake_case`. Prisma fields stay `camelCase`.
- Tables are created with `utf8mb4` / `utf8mb4_unicode_ci`, so email and slug uniqueness is case-insensitive.
- Tenant-owned tables index `tenant_id`, either as the leftmost column of a unique key or as an explicit index.
- Status is an enum on every record that has a lifecycle. Subscription status has no default, so a row cannot become active by accident.

## Relationships

```mermaid
erDiagram
  Tenant ||--o{ TenantUser : "has members"
  User ||--o{ TenantUser : "joins"
  Tenant ||--o{ Role : "owns"
  Tenant ||--o{ Permission : "owns"
  TenantUser ||--o{ UserRole : "receives"
  Role ||--o{ UserRole : "assigned through"
  Role ||--o{ RolePermission : "grants"
  Permission ||--o{ RolePermission : "granted through"
  Tenant ||--o{ Subscription : "subscribes"
  SubscriptionPlan ||--o{ Subscription : "prices"
  Tenant ||--o{ TenantSetting : "configures"
  Tenant ||--o{ AuditLog : "records"
  User ||--o{ AuditLog : "performs"
```

| From | To | Cardinality | Rule |
| --- | --- | --- | --- |
| `tenant_users.tenant_id` | `tenants.id` | many memberships per tenant | Deleting a tenant removes its memberships |
| `tenant_users.user_id` | `users.id` | many memberships per user | A user cannot be deleted while a membership exists |
| `roles.tenant_id` | `tenants.id` | many roles per tenant | Roles are deleted with the tenant |
| `permissions.tenant_id` | `tenants.id` | many permissions per tenant | Permissions are deleted with the tenant |
| `user_roles (tenant_user_id, tenant_id)` | `tenant_users (id, tenant_id)` | many roles per membership | The role and the membership must share `tenant_id` |
| `user_roles (role_id, tenant_id)` | `roles (id, tenant_id)` | many members per role | A role from another tenant cannot be assigned |
| `role_permissions (role_id, tenant_id)` | `roles (id, tenant_id)` | many permissions per role | Same-tenant constraint |
| `role_permissions (permission_id, tenant_id)` | `permissions (id, tenant_id)` | many roles per permission | Same-tenant constraint |
| `subscriptions.tenant_id` | `tenants.id` | many history rows per tenant | Billing history blocks tenant deletion |
| `subscriptions.plan_id` | `subscription_plans.id` | many subscriptions per plan | A plan in use cannot be deleted |
| `tenant_settings.tenant_id` | `tenants.id` | many keys per tenant | Settings are deleted with the tenant |
| `audit_logs.tenant_id` | `tenants.id` | many events per tenant | Audit history blocks tenant deletion. Null means a platform event |
| `audit_logs.actor_user_id` | `users.id` | many events per actor | Deleting a user keeps the event and clears the actor |

## Tenant isolation

The platform has one database and one user directory. Isolation is relational, not a separate database per company.

A tenant-owned table always has `tenant_id`. Queries for company data must filter on the tenant resolved for the request. A `tenant_id` sent by the browser is not proof of membership. The API has to load the authenticated user and then load an active `tenant_users` row before it reads or writes tenant data.

The composite foreign keys are the database guarantee:

- `user_roles` stores one `tenant_id` used by both parent keys. MySQL rejects a row whose membership belongs to company A and whose role belongs to company B.
- `role_permissions` uses the same pattern for roles and permissions.
- Unique keys `(tenant_id, code)` let every company define `company_admin` or `invoices.approve` without colliding with another company.

Future ERP tables should follow the same shape: `tenant_id`, a foreign key to `tenants`, an index on `tenant_id`, and a composite unique key wherever a business code must be unique inside one company only.

## User membership

`users` is the authentication record. `tenant_users` is the authorization membership.

- One person has one `users` row, found by email.
- The same person can belong to many companies. Each membership is one `tenant_users` row.
- `(tenant_id, user_id)` is unique. A removed member stays on that row with status `REMOVED`, and a later rejoin updates the same row instead of inserting a duplicate.
- Membership status starts at `INVITED`. Tenant permissions apply only when that status is `ACTIVE`.
- `users.password_hash` is optional because an invited person may not have chosen a password yet. The column stores a hash, never the password itself.
- A user can sign in only when `users.status` is `ACTIVE` and `password_hash` is present. Locking or disabling the user stops authentication for every tenant without deleting memberships.
- Deleting a user is restricted while any membership row exists.

Authentication answers "who is this person?". Membership answers "which companies can this person enter?". Those checks stay separate.

## Roles and permissions

Company access is not stored on `users`.

1. The request resolves the signed-in user.
2. It resolves the active tenant from a verified membership, not from an unverified client value.
3. It loads `user_roles` for that membership.
4. It keeps roles whose `roles.status` is `ACTIVE`.
5. It loads `role_permissions` and keeps permissions whose `permissions.status` is `ACTIVE`.

Role codes and permission codes are unique per tenant. `is_system` marks rows created by provisioning, including the Company Admin role. The Company Admin role code is `company_admin`. Provisioning creates that role inside the new tenant and assigns it to the first member. It is not a global row.

SaaS Super Admin is `users.platform_role = SUPER_ADMIN`. That value is platform access. It is intentionally absent from `roles`, so a company administrator cannot create a role that grants platform access. Super Admin routes are authorized from `platform_role` before any tenant role is considered. Acting inside one company as a normal member still requires an active `tenant_users` row.

## Subscriptions

`subscription_plans` belong to the platform. `subscriptions` belong to one tenant.

A tenant keeps its full subscription history. `is_current` is `true` on the current row and `NULL` on older rows. The unique key `(tenant_id, is_current)` allows many historical nulls and only one current row per tenant. Replacing the current subscription is a transaction:

1. Set the existing current row's `is_current` to `NULL`.
2. Insert or update the new row with `is_current = true`.

Both writes must run through `withTransaction` in `backend/src/config/database/index.ts`. A second current row fails the unique key.

Subscription and plan deletes are `RESTRICT`, so billing history is not removed by deleting a tenant or a plan.

## Tenant settings

`tenant_settings` stores one value per key per tenant. `(tenant_id, key)` is unique. A setting row has no meaning without its tenant, and the foreign key removes settings when the tenant is removed. There is no global settings table in this schema.

## Audit

`audit_logs` records the actor, the optional tenant, the action, and the entity. Platform actions leave `tenant_id` null. Tenant actions must set `tenant_id` from the verified membership.

Audit rows restrict tenant deletion. If the actor user is removed later, `actor_user_id` is set to null and the event remains.

## Transactions

Use `withTransaction` whenever more than one row must succeed or fail together:

- Create a tenant, its initial settings, the `company_admin` role, the first membership, and that membership's role assignment.
- Change which subscription is current.
- Suspend a membership and write the audit event.

The composite foreign keys already reject cross-tenant role assignment even outside an explicit transaction. The transaction is still required so a failed provisioning attempt does not leave a tenant without its administrator.

## Migration

Authentication and company profile columns are added by a second versioned migration. It does not drop tables or rows. `tenants.code` is added as nullable, backfilled for any existing tenant, then set to `NOT NULL`.

| Table | Purpose |
| --- | --- |
| `refresh_sessions` | Stores the SHA-256 hash of an opaque refresh token, its expiry, revocation, rotation successor, and the active tenant for that session. |
| `password_reset_tokens` | Stores the SHA-256 hash of a one-time reset token. The raw token is never stored. |
| `tenant_invitations` | Stores a pending company invitation, the role code to grant, and the SHA-256 hash of the invite token. |

`tenants` also stores company email, phone, address, and registration number. `users.platform_role` remains the only SaaS Super Admin flag. Company Admin is the tenant role code `company_admin`, not a platform role.

The versioned migrations are:

```text
backend/prisma/migrations/20261129093000_init_saas_foundation/migration.sql
backend/prisma/migrations/20261129100000_auth_and_tenant_management/migration.sql
```

Create the empty database, then apply the migration. This does not reset or delete an existing database.

```sql
CREATE DATABASE sipl_workflow CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

```bash
cd backend
cp .env.example .env
npm install
npx prisma generate
npx prisma migrate deploy
```

`prisma migrate deploy` applies pending migration files. Do not replace it with `prisma db push`. Do not run `prisma migrate reset` against a database that already contains data.

`npm run prisma:migrate` remains available for creating the next migration during development. `npm run prisma:migrate:deploy` applies the files already in source control.

## Remaining configuration

- MySQL 8 must be running on `localhost:3306`.
- `DATABASE_URL` must use a MySQL account that can create tables in `sipl_workflow`. URL-encode any reserved characters in the password.
- `JWT_SECRET` in the example is a placeholder. Production needs a random secret of at least 32 bytes. The application rejects secrets shorter than 16 characters.
- Run `npx prisma migrate deploy` once the database and account exist. The migration file is already generated.
- Authentication, tenant membership, and platform administration use this schema. ERP tables are still absent. A request must not be trusted because it sends a tenant identifier; the API checks membership on the server.
