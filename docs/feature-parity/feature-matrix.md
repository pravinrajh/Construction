# Feature parity

SIPL Workflow 360 has two clients and one API.

| Client | Project | Build |
| --- | --- | --- |
| React web | `frontend` | Vite. Ant Design, Tailwind, React Router. |
| React Native | `mobile-app` | Expo SDK 58. React Navigation drawer and native stack. |
| Shared contracts | `packages/shared` | Types, Zod form contracts, API paths, module catalog. No React components. |
| API | `backend` | Express, Prisma, MySQL. Both clients call `/api/v1`. |

Business rules stay in the backend: validation, tenant membership, RBAC, and the later approval, DOA, and SLA engines. The clients do not each implement those rules.

A module is **complete** only when both clients can perform the same business actions against the same endpoints. A mobile card list and a web table count as the same action. A screen that is missing on either client keeps the module incomplete.

Tenant Management is the SaaS company record. Company Management is the later operating profile. They are different modules.

The web app keeps the access token in memory and the refresh token in the HttpOnly cookie `sipl_refresh`. The mobile app stores both in Expo SecureStore and sends the refresh value only as a `Cookie` header to the auth routes. Redux on both clients stores the user, companies, active company, roles, and permissions. Neither client writes tokens to web storage or Redux.

Device packages installed for later modules, and not called until those APIs exist:

| Package | Later use |
| --- | --- |
| `expo-image-picker` | Camera and photo attachments |
| `expo-document-picker` | Document upload and viewing |
| `expo-location` | Site attendance |
| `expo-notifications` | Notification delivery |
| `expo-secure-store` | Token storage |

Reserved permission codes for a module that has no API yet follow `<module>.read`, `<module>.create`, `<module>.update`, `<module>.delete`, `<module>.approve`, and `<module>.export`. They are names in the catalog. The API does not enforce them yet.

Standard actions for a module that is not started: create, view, edit, delete where permitted, search, filter, sort, pagination, form validation, file upload, document viewing, approval actions, status history, reports, and export.

## Matrix

| Module | Status | React web | React Native | Backend API | Actions | Permissions | Testing |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Authentication | Complete | `frontend/src/modules/auth/pages` — login, register, forgot password, reset password | `mobile-app/src/modules/auth/screens` — the same four screens. Reset reads a pasted token instead of a URL. | `/api/v1/auth` register, login, refresh, logout, me, forgot-password, reset-password | Register, login, refresh, logout, current session, forgot password, reset password | Signed-in user. No company permission. | Web API suite passed. Mobile typecheck uses the same paths and Zod contracts. |
| Tenant Management | Complete | `frontend/src/modules/tenants/pages` — company selection, registration, invitation | `mobile-app/src/modules/tenants/screens` — company cards, registration, invitation token | `/api/v1/tenants`, `/api/v1/invitations` | Create, list mine, read, update, switch, invite, accept, reject | `company.read`, `company.update`, `members.invite`, `members.read`. Switch requires an active membership. | Web API suite passed for registration, two companies, refused switch, and cross-company reads. Mobile calls those endpoints. |
| SaaS Super Admin | API only | `frontend/src/modules/saas-admin` folder only | `mobile-app/src/modules/saas-admin` folder only | `/api/v1/saas-admin` tenants, tenant status, users, subscription plans | List tenants, activate or suspend a tenant, list users, list, create, and update plans | `users.platform_role = SUPER_ADMIN`. Company Admin receives 403. | API suite checks the 403. No client screen. |
| Subscription Management | Not started | `frontend/src/modules/subscriptions` | `mobile-app/src/modules/subscriptions` | No endpoint yet. It will be added to the existing `/api/v1` router. | Standard record actions | `subscriptions.read/create/update/delete/approve/export` reserved | Not started |
| Billing | Not started | `frontend/src/modules/billing` | `mobile-app/src/modules/billing` | No endpoint yet | Standard record actions | `billing.*` reserved | Not started |
| User Management | Not started | `frontend/src/modules/users` | `mobile-app/src/modules/users` | No company-user endpoint yet. Platform user list is under SaaS admin. | Standard record actions | `users.*` reserved | Not started |
| Role Management | Not started | `frontend/src/modules/roles` | `mobile-app/src/modules/roles` | No endpoint yet | Standard record actions | `roles.*` reserved | Not started |
| Permission Management | Not started | `frontend/src/modules/permissions` | `mobile-app/src/modules/permissions` | No endpoint yet | Standard record actions | `permissions.*` reserved | Not started |
| Company Management | Not started | `frontend/src/modules/companies` | `mobile-app/src/modules/companies` | No endpoint yet. This is not Tenant Management. | Standard record actions | `companies.*` reserved | Not started |
| Employee Management | Not started | `frontend/src/modules/employees` | `mobile-app/src/modules/employees` | No endpoint yet | Standard record actions | `employees.*` reserved | Not started |
| Department Management | Not started | `frontend/src/modules/departments` | `mobile-app/src/modules/departments` | No endpoint yet | Standard record actions | `departments.*` reserved | Not started |
| Site Management | Not started | `frontend/src/modules/sites` | `mobile-app/src/modules/sites` | No endpoint yet | Standard record actions | `sites.*` reserved | Not started |
| Lead Management | Web only | `frontend/src/modules/leads/pages` — list, create, edit, detail | `mobile-app/src/modules/leads` folder only | `/api/v1/leads` create, list, read, update, status, archive, history, documents | Create, view, edit, archive, search, filter, sort, pagination, duplicate warning, status history, document upload | `leads.read`, `leads.create`, `leads.update`, `leads.status`, `leads.archive`. Company Admin receives them. Member does not. | Web API suite passed. Mobile screen is not built. |
| Opportunity Management | Not started | `frontend/src/modules/opportunities` | `mobile-app/src/modules/opportunities` | No endpoint yet | Standard record actions | `opportunities.*` reserved | Not started |
| Tender Management | Not started | `frontend/src/modules/tenders` | `mobile-app/src/modules/tenders` | No endpoint yet | Standard record actions | `tenders.*` reserved | Not started |
| Quotation Management | Not started | `frontend/src/modules/quotations` | `mobile-app/src/modules/quotations` | No endpoint yet | Standard record actions | `quotations.*` reserved | Not started |
| Project Management | Not started | `frontend/src/modules/projects` | `mobile-app/src/modules/projects` | No endpoint yet | Standard record actions | `projects.*` reserved | Not started |
| BOQ Management | Not started | `frontend/src/modules/boq` | `mobile-app/src/modules/boq` | No endpoint yet | Standard record actions | `boq.*` reserved | Not started |
| Material Management | Not started | `frontend/src/modules/materials` | `mobile-app/src/modules/materials` | No endpoint yet | Standard record actions | `materials.*` reserved | Not started |
| Vendor Management | Not started | `frontend/src/modules/vendors` | `mobile-app/src/modules/vendors` | No endpoint yet | Standard record actions | `vendors.*` reserved | Not started |
| Indent Management | Not started | `frontend/src/modules/indents` | `mobile-app/src/modules/indents` | No endpoint yet | Standard record actions | `indents.*` reserved | Not started |
| Approval Management | Not started | `frontend/src/modules/approvals` | `mobile-app/src/modules/approvals` | No endpoint yet. Approval rules will live in the backend. | Standard record actions, including approval decisions | `approvals.*` reserved | Not started |
| Procurement Management | Not started | `frontend/src/modules/procurement` | `mobile-app/src/modules/procurement` | No endpoint yet | Standard record actions | `procurement.*` reserved | Not started |
| RFQ Management | Not started | `frontend/src/modules/rfq` | `mobile-app/src/modules/rfq` | No endpoint yet | Standard record actions | `rfq.*` reserved | Not started |
| Purchase Order Management | Not started | `frontend/src/modules/purchase-orders` | `mobile-app/src/modules/purchase-orders` | No endpoint yet | Standard record actions | `purchase-orders.*` reserved | Not started |
| GRN Management | Not started | `frontend/src/modules/grn` | `mobile-app/src/modules/grn` | No endpoint yet | Standard record actions | `grn.*` reserved | Not started |
| Invoice Management | Not started | `frontend/src/modules/invoices` | `mobile-app/src/modules/invoices` | No endpoint yet | Standard record actions | `invoices.*` reserved | Not started |
| Payment Management | Not started | `frontend/src/modules/payments` | `mobile-app/src/modules/payments` | No endpoint yet | Standard record actions | `payments.*` reserved | Not started |
| Attendance Management | Not started | `frontend/src/modules/attendance` | `mobile-app/src/modules/attendance` | No endpoint yet. Mobile location is reserved for this module. | Standard record actions | `attendance.*` reserved | Not started |
| Leave Management | Not started | `frontend/src/modules/leaves` | `mobile-app/src/modules/leaves` | No endpoint yet | Standard record actions | `leaves.*` reserved | Not started |
| Payroll Management | Not started | `frontend/src/modules/payroll` | `mobile-app/src/modules/payroll` | No endpoint yet | Standard record actions | `payroll.*` reserved | Not started |
| Notifications | Not started | `frontend/src/modules/notifications` | `mobile-app/src/modules/notifications` | No endpoint yet. Expo Notifications is installed for delivery. | Standard record actions | `notifications.*` reserved | Not started |
| Reports and Analytics | Not started | `frontend/src/modules/reports` | `mobile-app/src/modules/reports` | No endpoint yet. Web reports will use tables. Mobile reports will use scrollable cards of the same figures. | View, filter, sort, pagination, export | `reports.read`, `reports.export` reserved | Not started |

## Navigation

Web routes that exist today: `/login`, `/register`, `/forgot-password`, `/reset-password`, `/invitations`, `/tenants/select`, `/`, and `/bd/leads` with create, detail, and edit.

Mobile navigation that exists today: an auth stack (sign in, register, forgot password, reset password) and a drawer (workspace, companies, invitation). The workspace lists every catalog module and its status. It does not open a form for a module whose API does not exist.

## How a module becomes complete

1. Add the endpoint to the existing Express router. Do not add a second backend.
2. Add the request and response types to `packages/shared`.
3. Build the web screen in `frontend/src/modules/<id>`.
4. Build the mobile screen in `mobile-app/src/modules/<id>` with the same actions.
5. Change that row from `not-started` to `complete` and record the test that exercised both clients.
