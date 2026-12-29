# Tenant management

A tenant is one company. A user can belong to many companies and can hold a different role in each one. The active company is stored on the refresh session. Switching companies checks membership on the server and issues a new access token for the same session.

Company Admin is the tenant role `company_admin`. SaaS Super Admin is `users.platform_role = SUPER_ADMIN`. A company role cannot call platform APIs.

## Create a company

```http
POST /api/v1/tenants
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "name": "Acme Industries",
  "email": "hello@acme.test",
  "phone": "+91-80-4000-1000",
  "address": {
    "line1": "1 Industrial Road",
    "city": "Bengaluru",
    "country": "India"
  },
  "registrationNumber": "REG-100"
}
```

The API generates a unique company code such as `ACMEINDU-A1B2C3D4`. In one transaction it creates:

- the tenant, status `ACTIVE`
- base permissions `company.read`, `company.update`, `members.invite`, `members.read`
- system roles `company_admin` (all base permissions) and `member` (`company.read`)
- an active membership and the `company_admin` assignment for the caller
- default settings: `Asia/Kolkata`, `en-IN`, `INR`

The caller's session becomes that company. `201` returns the new access token, the company, and the session view. The refresh cookie is unchanged.

## List and read

```http
GET /api/v1/tenants/my-companies
Authorization: Bearer <access-token>
```

Returns every company the caller belongs to, with membership status and role codes.

```http
GET /api/v1/tenants
GET /api/v1/tenants/:id
PUT /api/v1/tenants/:id
```

`GET /api/v1/tenants` returns the caller's companies. A SaaS Super Admin receives every company from this list as well. Reading or updating another company's id while a different company is active returns `403 CROSS_TENANT`. Updating requires `company.update` or platform admin.

`PUT` accepts any subset of name, email, phone, address, registration number, and settings. At least one field is required.

## Switch company

```http
POST /api/v1/tenants/switch
Authorization: Bearer <access-token>
Content-Type: application/json

{ "tenantId": "uuid" }
```

The user must have an `ACTIVE` membership and the company must be `ACTIVE`. Otherwise the API returns `403 TENANT_SWITCH_DENIED`. A successful switch updates `refresh_sessions.active_tenant_id` and returns a new access token. The client-supplied id is accepted only after that membership check.

## Invitations

A company admin with `members.invite`, working in that company, creates an invitation:

```http
POST /api/v1/tenants/:tenantId/invitations
Authorization: Bearer <access-token>
Content-Type: application/json

{ "email": "ada@example.com", "roleCode": "member" }
```

`201` returns `invitePath`, for example `/invitations?token=...`. The raw token is not stored. There is no mail transport yet, so the path is returned once to the inviting administrator.

```http
GET /api/v1/invitations/:token
POST /api/v1/invitations/accept
POST /api/v1/invitations/reject
```

Accept and reject require a signed-in user whose email matches the invitation. Accept activates the membership and assigns the invited role. Reject records `REJECTED`. An invitation lasts 7 days.

## SaaS Super Admin

These routes require `platformRole = SUPER_ADMIN`. A Company Admin receives `403 PLATFORM_FORBIDDEN`.

```http
GET    /api/v1/saas-admin/tenants
PATCH  /api/v1/saas-admin/tenants/:id/status
GET    /api/v1/saas-admin/users
GET    /api/v1/saas-admin/subscription-plans
POST   /api/v1/saas-admin/subscription-plans
PUT    /api/v1/saas-admin/subscription-plans/:id
```

Status changes accept `ACTIVE`, `SUSPENDED`, or `CANCELLED`.

```http
PATCH /api/v1/saas-admin/tenants/:id/status
Content-Type: application/json

{ "status": "SUSPENDED" }
```

A plan body:

```json
{
  "code": "GROWTH",
  "name": "Growth",
  "billingInterval": "MONTHLY",
  "priceAmount": "4999.00",
  "currency": "INR"
}
```

There is no public API that promotes a user to Super Admin. That flag is a direct data change, separate from company roles.

## Frontend

After sign-in, a user with no active company lands on `/tenants/select`. That page lists companies and registers a new one. The workspace at `/` is available only after a company is active. `/invitations` previews a token and accepts or declines it when the signed-in email matches.
