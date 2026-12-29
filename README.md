# SIPL Workflow 360

Multi-tenant SaaS ERP foundation. One React web application and one Expo mobile application share one Express API and one MySQL database. Authentication and company membership run on both clients. The remaining ERP modules are catalogued for both clients and are not implemented yet. See `docs/feature-parity/feature-matrix.md`.

## Architecture

- The web application and the mobile application are separate builds. They call the same API.
- Shared request types, response types, and form contracts live in `packages/shared`. UI components stay in each app.
- One backend application owns the API.
- One MySQL database, `sipl_workflow`, is shared by every tenant.
- Tenant-owned records are isolated with `tenant_id`. See `docs/database/database-architecture.md`.
- Authentication is common. Roles and permissions are company-specific.
- `saas-admin` is the SaaS super-admin boundary. It checks `users.platform_role`, which is separate from the company role `company_admin`.
- `tenants`, `users`, `roles`, and `permissions` are the company-admin boundary.

Tenant platform code has dedicated homes, separate from feature modules:

| Concern | Location |
| --- | --- |
| Tenant records | `backend/src/modules/tenants` |
| Subscriptions | `backend/src/modules/subscriptions` |
| Active tenant | `backend/src/modules/tenants/services/tenant-context.ts` |
| New tenant setup | `backend/src/modules/tenants/services/tenant.service.ts` |
| Request tenant scope | `backend/src/middleware/tenant` |

## Tech stack

**Web:** React 19, TypeScript, Vite, Ant Design, Tailwind CSS, Redux Toolkit, React Router DOM, Axios, React Hook Form, Zod.

**Mobile:** React Native, Expo SDK 58, TypeScript, React Navigation, Redux Toolkit, Axios, React Hook Form, Zod, Expo SecureStore, Expo Location, Expo Notifications, Expo Image Picker, Expo Document Picker.

**Backend:** Node.js, Express, TypeScript, Prisma ORM, MySQL, JWT, RBAC folders, Zod, Winston.

MySQL is the only database. Prisma is configured with `provider = "mysql"`.

## Repository layout

```text
SIPL-WORKFLOW-360/
├── frontend/          React web application
├── mobile-app/        Expo application
├── packages/shared/   API contracts used by both clients
├── backend/           Express modular monolith
├── docs/              Architecture and the feature matrix
├── scripts/           Operational scripts
├── .gitignore
└── README.md
```

Empty directories contain `.gitkeep` so Git keeps the architecture.

`App.tsx` and `main.tsx` live in `frontend/src` because that is the Vite source root. `app.ts` and `server.ts` live in `backend/src`.

### Frontend

```text
frontend/
├── index.html
├── package.json
├── tsconfig.json
├── tsconfig.node.json
├── vite.config.ts
├── .env.example
└── src/
    ├── main.tsx
    ├── App.tsx
    ├── app/
    │   ├── store/             Redux store
    │   ├── providers/         Redux, Ant Design, router composition
    │   └── hooks/             Typed dispatch and selector hooks
    ├── assets/{images,icons,fonts}
    ├── components/{common,forms,tables,modals,feedback,navigation}
    ├── layouts/{AuthLayout,MainLayout,DashboardLayout}
    ├── modules/<module>/
    ├── routes/
    ├── services/              Shared Axios client
    ├── hooks/
    ├── redux/                 Cross-module slices
    ├── utils/
    ├── constants/
    ├── types/
    ├── schemas/
    ├── theme/
    ├── config/
    └── styles/
```

State is split on purpose:

- `src/app/store` creates the store.
- `src/redux` holds slices used by more than one module.
- `src/modules/<module>/redux` holds that module's slices.

### Frontend modules

Each module contains `components/`, `pages/`, `services/`, `hooks/`, `redux/`, `types/`, `schemas/`, and `index.ts`.

`auth`, `dashboard`, `saas-admin`, `tenants`, `subscriptions`, `billing`, `users`, `roles`, `permissions`, `companies`, `employees`, `departments`, `sites`, `leads`, `opportunities`, `tenders`, `quotations`, `projects`, `boq`, `materials`, `vendors`, `indents`, `approvals`, `procurement`, `rfq`, `purchase-orders`, `grn`, `invoices`, `payments`, `attendance`, `leaves`, `payroll`, `notifications`, `reports`.

### Backend

```text
backend/
├── package.json
├── tsconfig.json
├── prisma7.config.ts
├── .env.example
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
└── src/
    ├── app.ts
    ├── server.ts
    ├── config/{database,env,logger,cors}
    ├── modules/<module>/
    ├── middleware/{auth,tenant,permissions,validation,error-handling,rate-limiting}
    ├── shared/{errors,responses,constants,types,utils,validators}
    ├── services/
    │   ├── tenant-context/
    │   ├── tenant-provisioning/
    │   ├── workflow/
    │   ├── approval/
    │   ├── doa/
    │   ├── sla/
    │   ├── notification/
    │   ├── file-storage/
    │   ├── audit/
    │   └── accounting-adapter/
    ├── jobs/
    ├── events/
    ├── routes/                Mount point for module routers
    └── tests/{unit,integration,e2e}
```

Each backend module follows Controller–Service–Repository and contains `controllers/`, `services/`, `repositories/`, `routes/`, `validators/`, `dto/`, `types/`, and `index.ts`.

There is no `dashboard` module on the backend. Dashboard is a frontend composition of other APIs.

### Backend modules

`auth`, `saas-admin`, `tenants`, `subscriptions`, `billing`, `users`, `roles`, `permissions`, `companies`, `employees`, `departments`, `sites`, `leads`, `opportunities`, `tenders`, `quotations`, `projects`, `boq`, `materials`, `vendors`, `indents`, `approvals`, `procurement`, `rfq`, `purchase-orders`, `grn`, `invoices`, `payments`, `attendance`, `leaves`, `payroll`, `notifications`, `reports`.

## Prisma and MySQL

Prisma ORM 7.10.1. The datasource provider is `mysql`. The connection string lives in `prisma7.config.ts`, which is the Prisma 7.10 config file. The initial SaaS models and relationships are documented in `docs/database/database-architecture.md`.

```prisma
generator client {
  provider     = "prisma-client"
  output       = "../src/generated/prisma"
  moduleFormat = "esm"
}

datasource db {
  provider = "mysql"
}
```

The MySQL driver adapter is `@prisma/adapter-mariadb`. Prisma Client is created in `backend/src/config/database`. Generated client output is gitignored. `prisma/seed.ts` is the seed entry and does not insert data.

Create the database before applying the initial migration. Do not use `prisma migrate reset` on a database that already has data.

```sql
CREATE DATABASE sipl_workflow CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

```bash
npx prisma migrate deploy
```

## Setup

Requires Node.js 22 or newer and a MySQL 8 server.

```bash
cd backend
cp .env.example .env
npm install
npx prisma generate
npx prisma migrate deploy
npm run dev
```

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

```bash
cd mobile-app
cp .env.example .env
npm install
npx expo start
```

- Web: http://localhost:5173
- Mobile: Expo Dev Tools from `npx expo start`. The iOS simulator uses `http://localhost:5000`. An Android emulator uses `http://10.0.2.2:5000`.
- API health: http://localhost:5000/health

Replace `JWT_SECRET` and the database password before the API is exposed beyond a local machine.

Authentication and company APIs are mounted at `/api/v1`. See `docs/authentication/authentication-flow.md`, `docs/saas/tenant-management.md`, and `docs/security/tenant-security.md`.

`npx prisma migrate deploy` needs a MySQL account that can use `sipl_workflow`. The example `DATABASE_URL` is a placeholder. Do not run `prisma migrate reset`.

## Scripts

| App | Command | Purpose |
| --- | --- | --- |
| Web | `npm run dev` | Vite dev server |
| Web | `npm run typecheck` | Strict TypeScript check |
| Web | `npm run lint` | TypeScript lint check |
| Web | `npm run build` | Typecheck and production build |
| Mobile | `npx expo start` | Expo dev server |
| Mobile | `npm run typecheck` | Strict TypeScript check |
| Shared | `npm run typecheck` | Contract typecheck |
| Backend | `npm run dev` | API with reload |
| Backend | `npm run typecheck` | Strict TypeScript check |
| Backend | `npm run lint` | TypeScript lint check |
| Backend | `npm test` | Authentication and tenant isolation tests |
| Backend | `npm run build` | Compile to `dist/` |
| Backend | `npm start` | Run the compiled API |
| Backend | `npm run prisma:generate` | Generate Prisma Client |
| Backend | `npm run prisma:migrate` | Create a new development migration |
| Backend | `npm run prisma:migrate:deploy` | Apply versioned migrations |
| Backend | `npm run prisma:seed` | Run the empty seed entry |

## Not implemented

SaaS admin screens, billing checkout, subscription assignment, and every ERP workflow. Both clients already have a folder for each module. `docs/feature-parity/feature-matrix.md` records which side is complete. A module is complete only when both clients perform the same actions through the same API.
