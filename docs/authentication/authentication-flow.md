# Authentication flow

SIPL Workflow 360 authenticates a person once, then resolves the company they are working in from a server-side session. Passwords are hashed with bcrypt. Access tokens are short-lived JWTs. Refresh tokens are opaque values stored only as SHA-256 hashes and delivered in an HttpOnly cookie.

The cookie name is `sipl_refresh`. Its path is `/api/v1/auth`, so the browser sends it only to authentication routes. API responses never include the refresh token.

## Token contents

The access token claims are:

| Claim | Meaning |
| --- | --- |
| `sub` | User id |
| `sid` | Refresh session id |
| `tid` | Active tenant id, or `null` before a company is selected |
| `exp` | Expiry. Default lifetime is 15 minutes (`JWT_ACCESS_EXPIRES_IN`). |

Every authenticated request loads that session from the database. A revoked, replaced, or expired session is rejected even when the JWT signature is still valid. If `tid` does not match the session's active tenant, the API returns `401 TOKEN_STALE` and the client must refresh.

The refresh token lives for 7 days by default (`JWT_REFRESH_EXPIRES_IN`). Rotation creates a new session and marks the presented session as replaced. Presenting a replaced token revokes every session for that user.

## Password rules

Email is trimmed and lowercased. A password must be 8 to 72 characters and contain a letter and a number. The hash uses 12 bcrypt rounds, or 4 when `NODE_ENV=test`. Password hashes are never returned.

## Endpoints

Base path: `/api/v1/auth`

### Register

```http
POST /api/v1/auth/register
Content-Type: application/json

{
  "email": "ada@example.com",
  "password": "Valid-pass-1",
  "firstName": "Ada",
  "lastName": "Lovelace"
}
```

`201` sets the refresh cookie and returns:

```json
{
  "data": {
    "accessToken": "<jwt>",
    "expiresIn": 900,
    "user": {
      "id": "uuid",
      "email": "ada@example.com",
      "firstName": "Ada",
      "lastName": "Lovelace",
      "status": "ACTIVE",
      "platformRole": "NONE"
    },
    "activeTenant": null,
    "roles": [],
    "permissions": [],
    "companies": []
  }
}
```

A duplicate email returns `409 EMAIL_IN_USE`.

### Login

```http
POST /api/v1/auth/login
Content-Type: application/json

{ "email": "ada@example.com", "password": "Valid-pass-1" }
```

`200` has the same body as registration. An unknown email and a wrong password both return `401 INVALID_CREDENTIALS` with the message `Invalid email or password.`

### Refresh

```http
POST /api/v1/auth/refresh
Cookie: sipl_refresh=<opaque-token>
```

`200` returns a new access token and replaces the cookie. The previous refresh token cannot be used again.

### Logout

```http
POST /api/v1/auth/logout
Authorization: Bearer <access-token>
Cookie: sipl_refresh=<opaque-token>
```

`204` with an empty body. The current session is revoked and the cookie is cleared. A later refresh or `/me` call with the old credentials returns `401`.

### Current session

```http
GET /api/v1/auth/me
Authorization: Bearer <access-token>
```

Returns the user, active company, company memberships, and the roles and permissions for the active company. An expired JWT returns `401 TOKEN_EXPIRED`.

### Forgot password

```http
POST /api/v1/auth/forgot-password
Content-Type: application/json

{ "email": "ada@example.com" }
```

The response is always:

```json
{ "data": { "message": "If an account exists for that email, password reset instructions have been sent." } }
```

The reset token is not included in the response. The mailer receives it out of band. The current mailer writes an audit-safe log line and does not print the token.

### Reset password

```http
POST /api/v1/auth/reset-password
Content-Type: application/json

{ "token": "<opaque-token>", "password": "New-pass-2" }
```

A valid token changes the password, revokes every session, and returns `200`. An unknown or expired token returns `400 RESET_TOKEN_INVALID`.

## Frontend storage

The browser keeps the access token in module memory. Redux stores the user, authentication status, companies, the active company, roles, and permissions. Redux persist is not used, and tokens are not written to `localStorage` or `sessionStorage`. Axios sends `withCredentials: true`. A `401` on a tenant API retries once through `/api/v1/auth/refresh`.

## Validation and errors

Zod validates every body. Invalid input returns `422 VALIDATION_ERROR` with `details`. Unexpected failures return `500 INTERNAL_ERROR` without a stack trace. Register, login, and forgot-password are limited to 20 requests per 15 minutes for each app instance.
