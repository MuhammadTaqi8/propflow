# PropFlow — Claude Code Context File
> **Purpose:** Feed this single file to Claude Code at the start of every session. It contains the complete Phase 1 architecture, all source files, and explicit build instructions. Claude Code should use this as the source of truth and begin building immediately.

---

## 1. PROJECT OVERVIEW

**PropFlow** is a multi-tenant UK landlord property finance & compliance platform.

- **Backend:** NestJS (TypeScript), PostgreSQL (TypeORM), BullMQ (Redis), AWS S3/SES
- **Mobile:** React Native / Expo Router (TypeScript)
- **Auth:** JWT (15 min access) + refresh token rotation (SHA-256 hashed at rest)
- **Multi-tenancy:** `org_id` on every row + PostgreSQL Row-Level Security
- **Core engine:** Recurrence service materialises `scheduled_events` up to 90 days ahead

### Monorepo layout
```
propflow/
├── backend/           ← NestJS API + workers
│   ├── src/
│   │   ├── main.ts
│   │   ├── app.module.ts
│   │   ├── common/
│   │   │   ├── guards/
│   │   │   ├── decorators/
│   │   │   ├── filters/
│   │   │   ├── interceptors/
│   │   │   └── pipes/
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── organisations/
│   │   │   ├── users/
│   │   │   ├── properties/
│   │   │   ├── obligations/
│   │   │   ├── recurrence/
│   │   │   ├── scheduler/
│   │   │   ├── notifications/
│   │   │   ├── documents/
│   │   │   ├── tasks/
│   │   │   ├── dashboard/
│   │   │   └── audit/
│   │   └── workers/
│   │       ├── reminder.worker.ts
│   │       └── notification.worker.ts
│   ├── package.json
│   ├── tsconfig.json
│   ├── Dockerfile
│   └── .env.example
├── mobile/            ← Expo Router app
│   ├── app/
│   │   ├── _layout.tsx
│   │   ├── (auth)/
│   │   │   ├── login.tsx
│   │   │   ├── register.tsx
│   │   │   └── onboarding.tsx
│   │   └── (app)/
│   │       ├── index.tsx
│   │       ├── properties/
│   │       ├── obligations/
│   │       ├── notifications/
│   │       └── settings/
│   └── src/
│       ├── api/
│       ├── store/
│       ├── hooks/
│       ├── components/
│       └── utils/
├── docker-compose.yml
└── .github/workflows/ci.yml
```

---

## 2. IMMEDIATE BUILD STEPS (in order)

1. **Create TypeORM entity files** for every table in the SQL schema (schema is source of truth — entities mirror 1:1).
2. **Wire NestJS modules** — each service/controller needs its own `*.module.ts` importing its dependencies.
3. **Run schema** against Postgres: `docker-compose up postgres` then the SQL auto-runs from the volume mount.
4. **Copy `.env.example` to `.env`** and fill in local values.
5. **Run API**: `docker-compose up api worker`.
6. **Mobile**: create `mobile/app.json` (Expo config, bundle IDs, FCM credentials), then `npx expo start`.

### TypeORM entities to create (one file each):
| Entity file | Table |
|---|---|
| `organisation.entity.ts` | `organisations` |
| `user.entity.ts` | `users` |
| `org-membership.entity.ts` | `org_memberships` |
| `refresh-token.entity.ts` | `refresh_tokens` |
| `property.entity.ts` | `properties` |
| `recurrence-rule.entity.ts` | `recurrence_rules` |
| `reminder-offset.entity.ts` | `reminder_offsets` |
| `obligation.entity.ts` | `obligations` |
| `mortgage.entity.ts` | `mortgages` |
| `council-tax-account.entity.ts` | `council_tax_accounts` |
| `compliance-certificate.entity.ts` | `compliance_certificates` |
| `property-licence.entity.ts` | `property_licences` |
| `scheduled-event.entity.ts` | `scheduled_events` |
| `notification-log.entity.ts` | `notification_logs` |
| `notification-preference.entity.ts` | `notification_preferences` |
| `push-token.entity.ts` | `push_tokens` |
| `document.entity.ts` | `documents` |
| `task.entity.ts` | `tasks` |
| `note.entity.ts` | `notes` |
| `audit-log.entity.ts` | `audit_logs` |

### NestJS modules to create:
Each module needs a `*.module.ts` that imports `TypeOrmModule.forFeature([...entities])` and declares its providers/controllers.
- `AuthModule` → exports `AuthService`, imports `JwtModule`, `UsersModule`, `AuditModule`
- `UsersModule` → exports `UsersService`
- `OrganisationsModule`
- `PropertiesModule`
- `ObligationsModule` → imports `RecurrenceModule`, `SchedulerModule`, `AuditModule`
- `RecurrenceModule` → exports `RecurrenceService`
- `SchedulerModule` → imports `RecurrenceModule`, `BullModule.registerQueue(REMINDER_QUEUE, NOTIFICATION_QUEUE)`
- `NotificationsModule`
- `DocumentsModule`
- `TasksModule`
- `DashboardModule`
- `AuditModule` → exports `AuditService`

---

## 3. KEY ARCHITECTURAL DECISIONS

### Recurrence Engine
Seven `recurrence_type` enum values map to UK obligation patterns:
- `council_tax_year` — 10-month (Apr–Jan) or 12-month, fixed day. Uses `active_months` array.
- `leasehold_quarterly` — hardcoded English Quarter Days: 25 Mar, 24 Jun, 29 Sep, 25 Dec.
- `interval_years` — gas safety (1yr), EICR (5yr), EPC (10yr).
- `interval_months` — mortgages, quarterly bills.
- `fixed_day_of_month` — e.g. 1st of every month.
- `annual_on_date` — same calendar date each year.
- `one_off` — single event.

Events are **materialised** 90 days ahead (not computed on query). This keeps dashboard queries fast and makes idempotency straightforward.

### Idempotency
- Every `scheduled_event` has a SHA-256 `idempotency_key` = hash of `obligationId::dueDate::offsetDays`
- Every `notification_log` has a SHA-256 `idempotency_key`
- Safe to run daily cron, retry workers, and manual triggers in parallel

### Multi-tenant Isolation (defence in depth)
1. Application layer: `org_id` filter on every query
2. Database layer: RLS — app sets `SET LOCAL app.current_org_id = '<uuid>'` at transaction start; policy rejects mismatched rows

### Token Security
- Refresh tokens: stored as SHA-256 hash only (raw token never persists)
- Access tokens: 15 minute TTL
- Rotation: old token revoked, new issued on every refresh use
- Account lockout: after 10 failed logins, locked for 15 minutes

### Document Upload Flow
1. Client calls `POST /documents/upload-url` → receives pre-signed S3 PUT URL (5 min TTL)
2. Client uploads directly to S3 (API server never proxies bytes)
3. Download URLs: `GET /documents/{id}/download-url` → pre-signed GET URL (15 min TTL)
4. S3 objects tagged with `orgId` for lifecycle policy enforcement

### BullMQ Queues
- `reminder-dispatch` queue — processed by `ReminderWorker` (concurrency: 5)
  - Job `fire-reminder`: dispatches push/email for a specific event + offset
  - Job `materialise`: on-demand event materialisation when obligation created/updated
- `notification-send` queue — processed by notification worker
  - Job `send-push`: FCM/APNs delivery

---

## 4. ENVIRONMENT VARIABLES

```bash
# backend/.env.example
NODE_ENV=development
PORT=3000

DATABASE_URL=postgresql://propflow:propflow_dev@localhost:5432/propflow
REDIS_URL=redis://localhost:6379

JWT_SECRET=change-me-in-production-min-64-chars
JWT_EXPIRY=15m
REFRESH_TOKEN_EXPIRY_DAYS=30

AWS_REGION=eu-west-2
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
S3_BUCKET=propflow-dev-documents

SES_FROM_ADDRESS=noreply@propflow.app

# PECR: set to true only after legal review of SMS comms
SMS_ENABLED=false
SNS_SMS_SENDER_ID=PropFlow

ALLOWED_ORIGINS=http://localhost:8081,http://localhost:19006
```

---

## 5. DATABASE SCHEMA (propflow-schema.sql)

```sql
-- =============================================================================
-- PropFlow – PostgreSQL Schema (v1)
-- Multi-tenant, UK landlord/property finance & compliance platform
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ---------------------------------------------------------------------------
-- ENUMS
-- ---------------------------------------------------------------------------

CREATE TYPE org_plan AS ENUM ('free', 'starter', 'pro', 'agency');
CREATE TYPE user_role AS ENUM ('owner', 'admin', 'manager', 'viewer', 'accountant');
CREATE TYPE property_type AS ENUM ('house', 'flat', 'hmo', 'commercial', 'land');
CREATE TYPE tenure AS ENUM ('freehold', 'leasehold', 'share_of_freehold', 'commonhold');
CREATE TYPE property_status AS ENUM ('owner_occupied', 'let', 'vacant', 'under_renovation', 'sold');

CREATE TYPE obligation_category AS ENUM (
  'mortgage', 'council_tax',
  'utility_gas', 'utility_electricity', 'utility_water', 'utility_broadband', 'utility_other',
  'ground_rent', 'service_charge',
  'insurance_landlord', 'insurance_buildings', 'insurance_contents', 'insurance_rent_guarantee',
  'compliance_gas_safety', 'compliance_eicr', 'compliance_epc',
  'licence_hmo', 'licence_selective', 'licence_additional',
  'maintenance_contract', 'other'
);

CREATE TYPE recurrence_type AS ENUM (
  'one_off',
  'fixed_day_of_month',
  'interval_days',
  'interval_months',
  'interval_years',
  'council_tax_year',
  'leasehold_quarterly',
  'annual_on_date'
);

CREATE TYPE payment_status AS ENUM (
  'upcoming', 'paid', 'missed', 'partial', 'cancelled', 'disputed'
);

CREATE TYPE notification_channel AS ENUM ('push', 'email', 'sms', 'in_app');
CREATE TYPE notification_status AS ENUM ('pending', 'sent', 'delivered', 'read', 'failed', 'suppressed');

CREATE TYPE document_type AS ENUM (
  'mortgage_offer', 'gas_certificate', 'eicr_report', 'epc_certificate',
  'hmo_licence', 'insurance_policy', 'council_tax_bill', 'utility_bill',
  'lease', 'tenancy_agreement', 'other'
);

CREATE TYPE task_status AS ENUM ('todo', 'in_progress', 'done', 'cancelled');

CREATE TYPE audit_action AS ENUM (
  'login', 'logout', 'password_change',
  'org_member_added', 'org_member_removed', 'org_member_role_changed',
  'property_created', 'property_updated', 'property_deleted',
  'obligation_created', 'obligation_updated', 'obligation_deleted',
  'payment_marked_paid', 'payment_marked_missed',
  'document_uploaded', 'document_deleted',
  'notification_preference_changed',
  'data_export_requested', 'account_deletion_requested'
);

-- ---------------------------------------------------------------------------
-- ORGANISATIONS
-- ---------------------------------------------------------------------------

CREATE TABLE organisations (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name            TEXT NOT NULL,
  slug            TEXT NOT NULL UNIQUE,
  plan            org_plan NOT NULL DEFAULT 'free',
  timezone        TEXT NOT NULL DEFAULT 'Europe/London',
  default_currency CHAR(3) NOT NULL DEFAULT 'GBP',
  settings        JSONB NOT NULL DEFAULT '{}',
  billing_email   TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at      TIMESTAMPTZ
);

CREATE INDEX idx_orgs_slug ON organisations(slug) WHERE deleted_at IS NULL;

-- ---------------------------------------------------------------------------
-- USERS
-- ---------------------------------------------------------------------------

CREATE TABLE users (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email             TEXT NOT NULL UNIQUE,
  email_verified_at TIMESTAMPTZ,
  password_hash     TEXT,
  full_name         TEXT NOT NULL,
  phone             TEXT,
  avatar_url        TEXT,
  marketing_email_consent    BOOLEAN NOT NULL DEFAULT FALSE,
  marketing_push_consent     BOOLEAN NOT NULL DEFAULT FALSE,
  transactional_email_opt_in BOOLEAN NOT NULL DEFAULT TRUE,
  transactional_push_opt_in  BOOLEAN NOT NULL DEFAULT TRUE,
  data_processing_consent_at TIMESTAMPTZ,
  mfa_enabled       BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_secret        TEXT,
  last_login_at     TIMESTAMPTZ,
  failed_login_count INT NOT NULL DEFAULT 0,
  locked_until      TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at        TIMESTAMPTZ
);

CREATE INDEX idx_users_email ON users(lower(email)) WHERE deleted_at IS NULL;

-- ---------------------------------------------------------------------------
-- ORGANISATION MEMBERSHIPS
-- ---------------------------------------------------------------------------

CREATE TABLE org_memberships (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id      UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role        user_role NOT NULL DEFAULT 'viewer',
  invited_by  UUID REFERENCES users(id),
  accepted_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, user_id)
);

CREATE INDEX idx_memberships_user ON org_memberships(user_id);
CREATE INDEX idx_memberships_org  ON org_memberships(org_id);

-- ---------------------------------------------------------------------------
-- REFRESH TOKENS
-- ---------------------------------------------------------------------------

CREATE TABLE refresh_tokens (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  device_info JSONB,
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_refresh_tokens_user ON refresh_tokens(user_id);

-- ---------------------------------------------------------------------------
-- PROPERTIES
-- ---------------------------------------------------------------------------

CREATE TABLE properties (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id          UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  address_line1   TEXT NOT NULL,
  address_line2   TEXT,
  city            TEXT NOT NULL,
  county          TEXT,
  postcode        TEXT NOT NULL,
  country         CHAR(2) NOT NULL DEFAULT 'GB',
  property_type   property_type NOT NULL,
  tenure          tenure NOT NULL,
  status          property_status NOT NULL DEFAULT 'let',
  bedrooms        SMALLINT,
  purchase_price  NUMERIC(14, 2),
  purchase_date   DATE,
  current_valuation NUMERIC(14, 2),
  valuation_date  DATE,
  ownership_notes TEXT,
  company_owned   BOOLEAN NOT NULL DEFAULT FALSE,
  lease_expiry_date   DATE,
  service_charge_pa   NUMERIC(10, 2),
  ground_rent_pa      NUMERIC(10, 2),
  is_hmo              BOOLEAN NOT NULL DEFAULT FALSE,
  hmo_max_occupants   SMALLINT,
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at      TIMESTAMPTZ
);

CREATE INDEX idx_properties_org  ON properties(org_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_properties_post ON properties(postcode);

-- ---------------------------------------------------------------------------
-- RECURRENCE RULES
-- ---------------------------------------------------------------------------

CREATE TABLE recurrence_rules (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  recurrence_type   recurrence_type NOT NULL,
  day_of_month      SMALLINT CHECK (day_of_month BETWEEN 1 AND 31),
  interval_value    SMALLINT CHECK (interval_value > 0),
  active_months     SMALLINT[],
  start_date        DATE NOT NULL,
  end_date          DATE,
  exception_dates   DATE[] NOT NULL DEFAULT '{}',
  description       TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- REMINDER OFFSETS
-- ---------------------------------------------------------------------------

CREATE TABLE reminder_offsets (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  recurrence_rule_id UUID NOT NULL REFERENCES recurrence_rules(id) ON DELETE CASCADE,
  offset_days       INT NOT NULL,
  label             TEXT,
  channels          notification_channel[] NOT NULL DEFAULT '{push,in_app}',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_reminder_offsets_rule ON reminder_offsets(recurrence_rule_id);

-- ---------------------------------------------------------------------------
-- OBLIGATIONS
-- ---------------------------------------------------------------------------

CREATE TABLE obligations (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id              UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  property_id         UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  category            obligation_category NOT NULL,
  name                TEXT NOT NULL,
  description         TEXT,
  recurrence_rule_id  UUID REFERENCES recurrence_rules(id),
  amount              NUMERIC(12, 2),
  currency            CHAR(3) NOT NULL DEFAULT 'GBP',
  next_due_date       DATE,
  expiry_date         DATE,
  renewal_notice_days SMALLINT DEFAULT 30,
  payment_method      TEXT,
  reference_number    TEXT,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  paused_until        DATE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at          TIMESTAMPTZ
);

CREATE INDEX idx_obligations_org      ON obligations(org_id)      WHERE deleted_at IS NULL;
CREATE INDEX idx_obligations_property ON obligations(property_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_obligations_due      ON obligations(next_due_date) WHERE deleted_at IS NULL AND is_active;
CREATE INDEX idx_obligations_category ON obligations(org_id, category) WHERE deleted_at IS NULL;

-- ---------------------------------------------------------------------------
-- MORTGAGES
-- ---------------------------------------------------------------------------

CREATE TABLE mortgages (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  obligation_id       UUID NOT NULL UNIQUE REFERENCES obligations(id) ON DELETE CASCADE,
  lender_name         TEXT NOT NULL,
  account_number      TEXT,
  product_type        TEXT,
  is_interest_only    BOOLEAN NOT NULL DEFAULT FALSE,
  principal           NUMERIC(14, 2) NOT NULL,
  current_balance     NUMERIC(14, 2),
  interest_rate       NUMERIC(6, 4) NOT NULL,
  rate_type           TEXT,
  monthly_payment     NUMERIC(10, 2) NOT NULL,
  direct_debit_day    SMALLINT NOT NULL CHECK (direct_debit_day BETWEEN 1 AND 31),
  start_date          DATE NOT NULL,
  fixed_rate_end_date DATE,
  term_end_date       DATE NOT NULL,
  early_repayment_charge_ends DATE,
  svr_rate            NUMERIC(6, 4),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- COUNCIL TAX ACCOUNTS
-- ---------------------------------------------------------------------------

CREATE TABLE council_tax_accounts (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  obligation_id     UUID NOT NULL UNIQUE REFERENCES obligations(id) ON DELETE CASCADE,
  local_authority   TEXT NOT NULL,
  band              CHAR(1) CHECK (band IN ('A','B','C','D','E','F','G','H')),
  annual_amount     NUMERIC(10, 2) NOT NULL,
  financial_year    SMALLINT NOT NULL,
  instalment_count  SMALLINT NOT NULL DEFAULT 10,
  instalment_day    SMALLINT NOT NULL DEFAULT 1,
  is_direct_debit   BOOLEAN NOT NULL DEFAULT TRUE,
  reference_number  TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- COMPLIANCE CERTIFICATES
-- ---------------------------------------------------------------------------

CREATE TABLE compliance_certificates (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  obligation_id     UUID NOT NULL UNIQUE REFERENCES obligations(id) ON DELETE CASCADE,
  certificate_type  TEXT NOT NULL,
  certificate_number TEXT,
  issue_date        DATE NOT NULL,
  expiry_date       DATE NOT NULL,
  issued_by         TEXT,
  gas_safe_reg_number TEXT,
  epc_rating        CHAR(1) CHECK (epc_rating IN ('A','B','C','D','E','F','G')),
  epc_potential_rating CHAR(1),
  remedial_deadline DATE,
  remedial_completed BOOLEAN DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- PROPERTY LICENCES
-- ---------------------------------------------------------------------------

CREATE TABLE property_licences (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  obligation_id     UUID NOT NULL UNIQUE REFERENCES obligations(id) ON DELETE CASCADE,
  licence_type      TEXT NOT NULL,
  licence_number    TEXT,
  issuing_authority TEXT NOT NULL,
  granted_date      DATE NOT NULL,
  expiry_date       DATE NOT NULL,
  conditions        TEXT,
  renewal_window_days SMALLINT DEFAULT 90,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- SCHEDULED EVENTS
-- ---------------------------------------------------------------------------

CREATE TABLE scheduled_events (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id              UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  obligation_id       UUID NOT NULL REFERENCES obligations(id) ON DELETE CASCADE,
  due_date            DATE NOT NULL,
  amount              NUMERIC(12, 2),
  status              payment_status NOT NULL DEFAULT 'upcoming',
  paid_at             TIMESTAMPTZ,
  paid_amount         NUMERIC(12, 2),
  notes               TEXT,
  idempotency_key     TEXT NOT NULL UNIQUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_events_org         ON scheduled_events(org_id, due_date);
CREATE INDEX idx_events_obligation  ON scheduled_events(obligation_id);
CREATE INDEX idx_events_due_status  ON scheduled_events(due_date, status) WHERE status IN ('upcoming', 'missed');

-- ---------------------------------------------------------------------------
-- NOTIFICATION LOGS
-- ---------------------------------------------------------------------------

CREATE TABLE notification_logs (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id              UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scheduled_event_id  UUID REFERENCES scheduled_events(id),
  obligation_id       UUID REFERENCES obligations(id),
  channel             notification_channel NOT NULL,
  status              notification_status NOT NULL DEFAULT 'pending',
  subject             TEXT,
  body_preview        TEXT,
  provider_message_id TEXT,
  sent_at             TIMESTAMPTZ,
  delivered_at        TIMESTAMPTZ,
  read_at             TIMESTAMPTZ,
  failed_at           TIMESTAMPTZ,
  failure_reason      TEXT,
  attempt_count       SMALLINT NOT NULL DEFAULT 0,
  next_retry_at       TIMESTAMPTZ,
  idempotency_key     TEXT NOT NULL UNIQUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notif_user    ON notification_logs(user_id, created_at DESC);
CREATE INDEX idx_notif_status  ON notification_logs(status, next_retry_at) WHERE status IN ('pending', 'failed');
CREATE INDEX idx_notif_event   ON notification_logs(scheduled_event_id);

-- ---------------------------------------------------------------------------
-- NOTIFICATION PREFERENCES
-- ---------------------------------------------------------------------------

CREATE TABLE notification_preferences (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  org_id              UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  mortgage_push       BOOLEAN NOT NULL DEFAULT TRUE,
  mortgage_email      BOOLEAN NOT NULL DEFAULT TRUE,
  council_tax_push    BOOLEAN NOT NULL DEFAULT TRUE,
  council_tax_email   BOOLEAN NOT NULL DEFAULT TRUE,
  utilities_push      BOOLEAN NOT NULL DEFAULT TRUE,
  utilities_email     BOOLEAN NOT NULL DEFAULT FALSE,
  compliance_push     BOOLEAN NOT NULL DEFAULT TRUE,
  compliance_email    BOOLEAN NOT NULL DEFAULT TRUE,
  licences_push       BOOLEAN NOT NULL DEFAULT TRUE,
  licences_email      BOOLEAN NOT NULL DEFAULT TRUE,
  insurance_push      BOOLEAN NOT NULL DEFAULT TRUE,
  insurance_email     BOOLEAN NOT NULL DEFAULT FALSE,
  tasks_push          BOOLEAN NOT NULL DEFAULT TRUE,
  tasks_email         BOOLEAN NOT NULL DEFAULT FALSE,
  quiet_hours_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  quiet_start         TIME,
  quiet_end           TIME,
  UNIQUE (user_id, org_id)
);

-- ---------------------------------------------------------------------------
-- PUSH DEVICE TOKENS
-- ---------------------------------------------------------------------------

CREATE TABLE push_tokens (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform    TEXT NOT NULL CHECK (platform IN ('ios', 'android', 'web')),
  token       TEXT NOT NULL UNIQUE,
  device_name TEXT,
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_push_tokens_user ON push_tokens(user_id) WHERE active = TRUE;

-- ---------------------------------------------------------------------------
-- DOCUMENTS
-- ---------------------------------------------------------------------------

CREATE TABLE documents (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id          UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  property_id     UUID REFERENCES properties(id),
  obligation_id   UUID REFERENCES obligations(id),
  uploaded_by     UUID NOT NULL REFERENCES users(id),
  document_type   document_type NOT NULL DEFAULT 'other',
  file_name       TEXT NOT NULL,
  s3_key          TEXT NOT NULL,
  content_type    TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL,
  valid_from      DATE,
  valid_until     DATE,
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at      TIMESTAMPTZ
);

CREATE INDEX idx_docs_org         ON documents(org_id)         WHERE deleted_at IS NULL;
CREATE INDEX idx_docs_property    ON documents(property_id)    WHERE deleted_at IS NULL;
CREATE INDEX idx_docs_obligation  ON documents(obligation_id)  WHERE deleted_at IS NULL;

-- ---------------------------------------------------------------------------
-- TASKS
-- ---------------------------------------------------------------------------

CREATE TABLE tasks (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id          UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  property_id     UUID REFERENCES properties(id),
  obligation_id   UUID REFERENCES obligations(id),
  created_by      UUID NOT NULL REFERENCES users(id),
  assigned_to     UUID REFERENCES users(id),
  title           TEXT NOT NULL,
  description     TEXT,
  status          task_status NOT NULL DEFAULT 'todo',
  due_date        DATE,
  completed_at    TIMESTAMPTZ,
  recurrence_rule_id UUID REFERENCES recurrence_rules(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at      TIMESTAMPTZ
);

CREATE INDEX idx_tasks_org      ON tasks(org_id)       WHERE deleted_at IS NULL;
CREATE INDEX idx_tasks_property ON tasks(property_id)  WHERE deleted_at IS NULL;
CREATE INDEX idx_tasks_assignee ON tasks(assigned_to)  WHERE deleted_at IS NULL AND status != 'done';

-- ---------------------------------------------------------------------------
-- NOTES
-- ---------------------------------------------------------------------------

CREATE TABLE notes (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id          UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  property_id     UUID REFERENCES properties(id),
  obligation_id   UUID REFERENCES obligations(id),
  task_id         UUID REFERENCES tasks(id),
  author_id       UUID NOT NULL REFERENCES users(id),
  content         TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at      TIMESTAMPTZ
);

CREATE INDEX idx_notes_property   ON notes(property_id)   WHERE deleted_at IS NULL;
CREATE INDEX idx_notes_obligation ON notes(obligation_id) WHERE deleted_at IS NULL;

-- ---------------------------------------------------------------------------
-- AUDIT LOGS
-- ---------------------------------------------------------------------------

CREATE TABLE audit_logs (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id      UUID REFERENCES organisations(id),
  user_id     UUID REFERENCES users(id),
  action      audit_action NOT NULL,
  entity_type TEXT,
  entity_id   UUID,
  old_values  JSONB,
  new_values  JSONB,
  ip_address  INET,
  user_agent  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_org    ON audit_logs(org_id, created_at DESC);
CREATE INDEX idx_audit_user   ON audit_logs(user_id, created_at DESC);
CREATE INDEX idx_audit_entity ON audit_logs(entity_type, entity_id);

-- ---------------------------------------------------------------------------
-- ROW-LEVEL SECURITY
-- ---------------------------------------------------------------------------

ALTER TABLE properties          ENABLE ROW LEVEL SECURITY;
ALTER TABLE obligations         ENABLE ROW LEVEL SECURITY;
ALTER TABLE scheduled_events    ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_logs   ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents           ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks               ENABLE ROW LEVEL SECURITY;
ALTER TABLE notes               ENABLE ROW LEVEL SECURITY;

-- App sets: SET LOCAL app.current_org_id = '<uuid>';
CREATE POLICY tenant_isolation ON properties
  USING (org_id = current_setting('app.current_org_id')::UUID);
-- (Repeat same pattern for every RLS-enabled table)

-- ---------------------------------------------------------------------------
-- VIEWS
-- ---------------------------------------------------------------------------

CREATE VIEW v_upcoming_items AS
SELECT
  se.org_id, se.obligation_id, o.category, o.name, o.property_id,
  p.address_line1, p.postcode, se.due_date, se.amount, se.status,
  (se.due_date - CURRENT_DATE) AS days_until_due
FROM scheduled_events se
JOIN obligations o ON o.id = se.obligation_id
JOIN properties  p ON p.id = o.property_id
WHERE se.status = 'upcoming'
  AND se.due_date BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '60 days'
  AND o.deleted_at IS NULL AND p.deleted_at IS NULL;

CREATE VIEW v_monthly_costs AS
SELECT
  o.org_id, o.property_id, o.category,
  DATE_TRUNC('month', se.due_date) AS month,
  SUM(se.amount) AS total_amount,
  COUNT(*) AS payment_count
FROM scheduled_events se
JOIN obligations o ON o.id = se.obligation_id
WHERE se.due_date >= DATE_TRUNC('month', CURRENT_DATE)
  AND se.due_date <  DATE_TRUNC('month', CURRENT_DATE) + INTERVAL '12 months'
  AND o.deleted_at IS NULL
GROUP BY o.org_id, o.property_id, o.category, DATE_TRUNC('month', se.due_date);

-- ---------------------------------------------------------------------------
-- TRIGGERS: updated_at auto-maintenance
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'organisations','users','org_memberships','properties',
    'recurrence_rules','obligations','mortgages','council_tax_accounts',
    'compliance_certificates','property_licences','scheduled_events',
    'notification_logs','notification_preferences','push_tokens',
    'documents','tasks','notes'
  ] LOOP
    EXECUTE format('
      CREATE TRIGGER trg_%I_updated_at
      BEFORE UPDATE ON %I
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
    ', t, t);
  END LOOP;
END $$;
```

---

## 6. BACKEND SOURCE (propflow-backend.ts)

### FILE: src/main.ts
```typescript
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import helmet from 'helmet';
import * as compression from 'compression';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  app.use(helmet());
  app.use(compression());
  app.enableCors({ origin: process.env.ALLOWED_ORIGINS?.split(',') ?? [] });

  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
  }));

  const config = new DocumentBuilder()
    .setTitle('PropFlow API')
    .setDescription('UK landlord property & compliance platform')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, config));

  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
```

### FILE: src/app.module.ts
```typescript
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthModule }          from './modules/auth/auth.module';
import { UsersModule }         from './modules/users/users.module';
import { OrganisationsModule } from './modules/organisations/organisations.module';
import { PropertiesModule }    from './modules/properties/properties.module';
import { ObligationsModule }   from './modules/obligations/obligations.module';
import { RecurrenceModule }    from './modules/recurrence/recurrence.module';
import { SchedulerModule }     from './modules/scheduler/scheduler.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { DocumentsModule }     from './modules/documents/documents.module';
import { TasksModule }         from './modules/tasks/tasks.module';
import { DashboardModule }     from './modules/dashboard/dashboard.module';
import { AuditModule }         from './modules/audit/audit.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({
        type: 'postgres',
        url: cfg.getOrThrow('DATABASE_URL'),
        ssl: cfg.get('NODE_ENV') === 'production' ? { rejectUnauthorized: true } : false,
        autoLoadEntities: true,
        synchronize: false,
        logging: cfg.get('NODE_ENV') !== 'production',
        extra: { max: 20 },
      }),
    }),

    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({
        connection: { url: cfg.getOrThrow('REDIS_URL') },
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: 100,
          removeOnFail: 500,
        },
      }),
    }),

    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    ScheduleModule.forRoot(),

    AuthModule, UsersModule, OrganisationsModule, PropertiesModule,
    ObligationsModule, RecurrenceModule, SchedulerModule,
    NotificationsModule, DocumentsModule, TasksModule, DashboardModule, AuditModule,
  ],
})
export class AppModule {}
```

### FILE: src/common/decorators/current-org.decorator.ts
```typescript
import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export const CurrentOrgId = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): string =>
    ctx.switchToHttp().getRequest().orgId,
);

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) =>
    ctx.switchToHttp().getRequest().user,
);
```

### FILE: src/common/guards/jwt-auth.guard.ts
```typescript
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthGuard }   from '@nestjs/passport';
import { Reflector }   from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) { super(); }

  canActivate(context) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    return super.canActivate(context);
  }

  handleRequest(err, user) {
    if (err || !user) throw err ?? new UnauthorizedException();
    return user;
  }
}
```

### FILE: src/modules/auth/auth.service.ts
```typescript
import { Injectable, UnauthorizedException, ConflictException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import { User }          from '../users/user.entity';
import { RefreshToken }  from './refresh-token.entity';
import { AuditService }  from '../audit/audit.service';

const BCRYPT_ROUNDS = 12;
const REFRESH_TTL_DAYS = 30;

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)         private users: Repository<User>,
    @InjectRepository(RefreshToken) private tokens: Repository<RefreshToken>,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
    private readonly dataSource: DataSource,
  ) {}

  async register(email: string, password: string, fullName: string) {
    const existing = await this.users.findOne({ where: { email: email.toLowerCase() } });
    if (existing) throw new ConflictException('Email already registered');

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const user = this.users.create({ email: email.toLowerCase(), passwordHash, fullName });
    await this.users.save(user);

    await this.audit.log({ action: 'login', userId: user.id });
    return this.issueTokenPair(user);
  }

  async login(email: string, password: string, deviceInfo?: object) {
    const user = await this.users.findOne({ where: { email: email.toLowerCase() } });
    if (!user || !(await bcrypt.compare(password, user.passwordHash ?? ''))) {
      if (user) {
        await this.users.increment({ id: user.id }, 'failedLoginCount', 1);
        if (user.failedLoginCount >= 9) {
          await this.users.update(user.id, {
            lockedUntil: new Date(Date.now() + 15 * 60 * 1000),
          });
        }
      }
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new UnauthorizedException('Account temporarily locked – try again later');
    }

    await this.users.update(user.id, { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() });
    await this.audit.log({ action: 'login', userId: user.id });
    return this.issueTokenPair(user, deviceInfo);
  }

  async refresh(rawRefreshToken: string) {
    const hash = createHash('sha256').update(rawRefreshToken).digest('hex');
    const stored = await this.tokens.findOne({
      where: { tokenHash: hash },
      relations: ['user'],
    });

    if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    await this.tokens.update(stored.id, { revokedAt: new Date() });
    return this.issueTokenPair(stored.user);
  }

  async logout(rawRefreshToken: string) {
    const hash = createHash('sha256').update(rawRefreshToken).digest('hex');
    await this.tokens.update({ tokenHash: hash }, { revokedAt: new Date() });
  }

  private async issueTokenPair(user: User, deviceInfo?: object) {
    const payload = { sub: user.id, email: user.email };
    const accessToken = this.jwt.sign(payload, { expiresIn: '15m' });

    const raw = randomBytes(48).toString('base64url');
    const tokenHash = createHash('sha256').update(raw).digest('hex');
    const expiresAt = new Date(Date.now() + REFRESH_TTL_DAYS * 86_400_000);

    await this.tokens.save(this.tokens.create({ user, tokenHash, expiresAt, deviceInfo }));

    return { accessToken, refreshToken: raw, expiresIn: 900 };
  }
}
```

### FILE: src/modules/recurrence/recurrence.service.ts
```typescript
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import {
  addDays, addMonths, addYears,
  startOfMonth, setDate,
  isAfter, isBefore, isEqual,
  format,
} from 'date-fns';
import { RecurrenceRule, RecurrenceType } from './recurrence-rule.entity';
import { ScheduledEvent } from '../scheduler/scheduled-event.entity';
import { Obligation } from '../obligations/obligation.entity';
import { createHash } from 'crypto';

// UK Leasehold Quarter Days (English law)
const QUARTER_DAYS: [number, number][] = [
  [3, 25],  // 25 March
  [6, 24],  // 24 June
  [9, 29],  // 29 September
  [12, 25], // 25 December
];

export interface SchedulePreview {
  dueDate: string;
  reminderDates: Array<{ date: string; offsetDays: number; label: string }>;
}

@Injectable()
export class RecurrenceService {
  private readonly logger = new Logger(RecurrenceService.name);

  constructor(
    @InjectRepository(RecurrenceRule) private rules: Repository<RecurrenceRule>,
    @InjectRepository(ScheduledEvent) private events: Repository<ScheduledEvent>,
    private readonly dataSource: DataSource,
  ) {}

  preview(rule: RecurrenceRule, count = 12): SchedulePreview[] {
    const dates = this.expandDates(rule, rule.startDate, count);
    return dates.map(d => ({
      dueDate: format(d, 'yyyy-MM-dd'),
      reminderDates: (rule.reminderOffsets ?? []).map(ro => ({
        date: format(addDays(d, ro.offsetDays), 'yyyy-MM-dd'),
        offsetDays: ro.offsetDays,
        label: ro.label ?? this.defaultOffsetLabel(ro.offsetDays),
      })),
    }));
  }

  async materialize(obligation: Obligation, lookAheadDays = 90): Promise<number> {
    const rule = obligation.recurrenceRule;
    if (!rule) return 0;

    const from = new Date();
    const to   = addDays(from, lookAheadDays);
    const dates = this.expandDates(rule, from, undefined, to);

    let created = 0;
    for (const d of dates) {
      const key = this.idempotencyKey(obligation.id, d, 0);
      const exists = await this.events.findOne({ where: { idempotencyKey: key } });
      if (exists) continue;

      const event = this.events.create({
        orgId: obligation.orgId,
        obligationId: obligation.id,
        dueDate: d,
        amount: obligation.amount,
        status: 'upcoming',
        idempotencyKey: key,
      });
      await this.events.save(event);
      created++;
    }

    return created;
  }

  private expandDates(rule: RecurrenceRule, from: Date, count?: number, to?: Date): Date[] {
    const results: Date[] = [];
    const exclusions = new Set((rule.exceptionDates ?? []).map(d => format(d, 'yyyy-MM-dd')));

    const addIfValid = (d: Date) => {
      if (isBefore(d, rule.startDate)) return;
      if (rule.endDate && isAfter(d, rule.endDate)) return;
      if (to && isAfter(d, to)) return;
      if (!isBefore(d, from) || isEqual(d, from)) {
        const key = format(d, 'yyyy-MM-dd');
        if (!exclusions.has(key)) results.push(new Date(d));
      }
    };

    switch (rule.recurrenceType) {
      case RecurrenceType.ONE_OFF: {
        addIfValid(rule.startDate);
        break;
      }
      case RecurrenceType.FIXED_DAY_OF_MONTH: {
        const day = rule.dayOfMonth ?? 1;
        let cursor = setDate(startOfMonth(from), Math.min(day, 28));
        while ((!count || results.length < count) && (!to || !isAfter(cursor, to))) {
          addIfValid(cursor);
          cursor = setDate(addMonths(cursor, 1), Math.min(day, 28));
        }
        break;
      }
      case RecurrenceType.INTERVAL_MONTHS: {
        const interval = rule.intervalValue ?? 1;
        let cursor = rule.startDate;
        while ((!count || results.length < count) && (!to || !isAfter(cursor, to))) {
          addIfValid(cursor);
          cursor = addMonths(cursor, interval);
        }
        break;
      }
      case RecurrenceType.INTERVAL_YEARS: {
        const interval = rule.intervalValue ?? 1;
        let cursor = rule.startDate;
        while ((!count || results.length < count) && (!to || !isAfter(cursor, to))) {
          addIfValid(cursor);
          cursor = addYears(cursor, interval);
        }
        break;
      }
      case RecurrenceType.INTERVAL_DAYS: {
        const interval = rule.intervalValue ?? 1;
        let cursor = rule.startDate;
        while ((!count || results.length < count) && (!to || !isAfter(cursor, to))) {
          addIfValid(cursor);
          cursor = addDays(cursor, interval);
        }
        break;
      }
      case RecurrenceType.ANNUAL_ON_DATE: {
        const month = rule.startDate.getMonth();
        const day   = rule.startDate.getDate();
        let year = from.getFullYear();
        while ((!count || results.length < count)) {
          const d = new Date(year, month, day);
          if (to && isAfter(d, to)) break;
          addIfValid(d);
          year++;
        }
        break;
      }
      case RecurrenceType.COUNCIL_TAX_YEAR: {
        const activeMonths = new Set(rule.activeMonths ?? [4,5,6,7,8,9,10,11,12,1]);
        const day = rule.dayOfMonth ?? 1;
        const yearStart = rule.startDate.getFullYear();
        const yearEnd   = (rule.endDate ?? addYears(new Date(), 2)).getFullYear();

        for (let y = yearStart; y <= yearEnd; y++) {
          for (let m = 1; m <= 12; m++) {
            if (!activeMonths.has(m)) continue;
            const d = new Date(y, m - 1, Math.min(day, 28));
            if (to && isAfter(d, to)) break;
            addIfValid(d);
          }
        }
        break;
      }
      case RecurrenceType.LEASEHOLD_QUARTERLY: {
        let year = from.getFullYear() - 1;
        while ((!count || results.length < count)) {
          for (const [month, day] of QUARTER_DAYS) {
            const d = new Date(year, month - 1, day);
            if (to && isAfter(d, to)) return results;
            addIfValid(d);
          }
          year++;
          if (year > from.getFullYear() + 20) break;
        }
        break;
      }
      default:
        this.logger.warn(`Unknown recurrenceType: ${rule.recurrenceType}`);
    }

    return results.slice(0, count ?? results.length);
  }

  idempotencyKey(obligationId: string, date: Date, offsetDays: number): string {
    return createHash('sha256')
      .update(`${obligationId}::${format(date, 'yyyy-MM-dd')}::${offsetDays}`)
      .digest('hex');
  }

  private defaultOffsetLabel(offsetDays: number): string {
    if (offsetDays === 0)   return 'On due date';
    if (offsetDays > 0)     return `${offsetDays} days overdue`;
    return `${Math.abs(offsetDays)} days before due`;
  }
}
```

### FILE: src/modules/scheduler/scheduler.service.ts
```typescript
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Obligation } from '../obligations/obligation.entity';
import { ScheduledEvent } from './scheduled-event.entity';
import { RecurrenceService } from '../recurrence/recurrence.service';
import { addDays } from 'date-fns';

export const REMINDER_QUEUE    = 'reminder-dispatch';
export const NOTIFICATION_QUEUE = 'notification-send';

@Injectable()
export class SchedulerService {
  private readonly logger = new Logger(SchedulerService.name);

  constructor(
    @InjectRepository(Obligation)     private obligations: Repository<Obligation>,
    @InjectRepository(ScheduledEvent) private events: Repository<ScheduledEvent>,
    @InjectQueue(REMINDER_QUEUE)      private reminderQueue: Queue,
    @InjectQueue(NOTIFICATION_QUEUE)  private notifQueue: Queue,
    private readonly recurrence: RecurrenceService,
  ) {}

  @Cron('5 0 * * *', { name: 'daily-reminder-scan', timeZone: 'UTC' })
  async dailyScan() {
    this.logger.log('Starting daily reminder scan');
    const start = Date.now();

    const active = await this.obligations.find({
      where: { isActive: true, deletedAt: null },
      relations: ['recurrenceRule', 'recurrenceRule.reminderOffsets'],
    });

    let totalCreated = 0;
    for (const obl of active) {
      try {
        const n = await this.recurrence.materialize(obl, 90);
        totalCreated += n;
      } catch (err) {
        this.logger.error(`Failed to materialize obligation ${obl.id}`, err);
      }
    }

    const today = new Date();
    const horizon = addDays(today, 90);

    const upcoming = await this.events
      .createQueryBuilder('se')
      .innerJoinAndSelect('se.obligation', 'o')
      .innerJoinAndSelect('o.recurrenceRule', 'rr')
      .innerJoinAndSelect('rr.reminderOffsets', 'ro')
      .where('se.status = :status', { status: 'upcoming' })
      .andWhere('se.dueDate BETWEEN :today AND :horizon', { today, horizon })
      .getMany();

    let enqueued = 0;
    for (const event of upcoming) {
      const offsets = event.obligation?.recurrenceRule?.reminderOffsets ?? [];
      for (const offset of offsets) {
        const fireDate = addDays(event.dueDate, offset.offsetDays);
        if (fireDate.toDateString() === today.toDateString()) {
          await this.reminderQueue.add(
            'fire-reminder',
            { eventId: event.id, offsetId: offset.id },
            { jobId: `reminder:${event.id}:${offset.id}:${today.toISOString().slice(0,10)}` },
          );
          enqueued++;
        }
      }
    }

    this.logger.log(`Daily scan done: ${totalCreated} events created, ${enqueued} reminders enqueued (${Date.now() - start}ms)`);
  }

  async triggerMaterialise(obligationId: string) {
    await this.reminderQueue.add('materialise', { obligationId }, {
      jobId: `materialise:${obligationId}:${Date.now()}`,
      delay: 0,
    });
  }
}
```

### FILE: src/workers/reminder.worker.ts
```typescript
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, Injectable } from '@nestjs/common';
import { Job } from 'bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { REMINDER_QUEUE } from '../modules/scheduler/scheduler.service';
import { ScheduledEvent }   from '../modules/scheduler/scheduled-event.entity';
import { Obligation }       from '../modules/obligations/obligation.entity';
import { NotificationsService } from '../modules/notifications/notifications.service';
import { RecurrenceService }    from '../modules/recurrence/recurrence.service';

@Processor(REMINDER_QUEUE, { concurrency: 5 })
@Injectable()
export class ReminderWorker extends WorkerHost {
  private readonly logger = new Logger(ReminderWorker.name);

  constructor(
    @InjectRepository(ScheduledEvent) private events: Repository<ScheduledEvent>,
    @InjectRepository(Obligation)     private obligations: Repository<Obligation>,
    private readonly notifications: NotificationsService,
    private readonly recurrence: RecurrenceService,
  ) { super(); }

  async process(job: Job) {
    switch (job.name) {
      case 'fire-reminder':  return this.handleFireReminder(job.data);
      case 'materialise':    return this.handleMaterialise(job.data);
      default: this.logger.warn(`Unknown job name: ${job.name}`);
    }
  }

  private async handleFireReminder({ eventId, offsetId }: { eventId: string; offsetId: string }) {
    const event = await this.events.findOne({
      where: { id: eventId },
      relations: ['obligation', 'obligation.property', 'obligation.recurrenceRule', 'obligation.recurrenceRule.reminderOffsets'],
    });

    if (!event) return;
    if (event.status === 'paid' || event.status === 'cancelled') return;

    const offset = event.obligation.recurrenceRule?.reminderOffsets?.find(r => r.id === offsetId);
    if (!offset) return;

    await this.notifications.dispatch({
      orgId:          event.orgId,
      obligationId:   event.obligation.id,
      eventId:        event.id,
      channels:       offset.channels,
      title:          this.buildTitle(event.obligation, offset.offsetDays),
      body:           this.buildBody(event),
      idempotencyKey: `notif:${eventId}:${offsetId}:${new Date().toISOString().slice(0,10)}`,
    });
  }

  private async handleMaterialise({ obligationId }: { obligationId: string }) {
    const obligation = await this.obligations.findOne({
      where: { id: obligationId },
      relations: ['recurrenceRule', 'recurrenceRule.reminderOffsets'],
    });
    if (!obligation) return;
    const n = await this.recurrence.materialize(obligation, 90);
    this.logger.log(`Materialised ${n} events for obligation ${obligationId}`);
  }

  private buildTitle(obligation: Obligation, offsetDays: number): string {
    if (offsetDays < 0) return `Due in ${Math.abs(offsetDays)} days: ${obligation.name}`;
    if (offsetDays === 0) return `Due today: ${obligation.name}`;
    return `Overdue (${offsetDays}d): ${obligation.name}`;
  }

  private buildBody(event: ScheduledEvent): string {
    const prop = event.obligation?.property;
    const addr = prop ? `${prop.addressLine1}, ${prop.postcode}` : 'your property';
    const amt  = event.amount ? ` – £${event.amount.toFixed(2)}` : '';
    return `${event.obligation.name}${amt} due at ${addr}`;
  }
}
```

### FILE: src/modules/notifications/notifications.service.ts
```typescript
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { Repository } from 'typeorm';
import { Queue } from 'bullmq';
import { NotificationLog } from './notification-log.entity';
import { NotificationPreference } from './notification-preference.entity';
import { PushToken } from './push-token.entity';
import { NOTIFICATION_QUEUE } from '../scheduler/scheduler.service';

interface DispatchPayload {
  orgId: string;
  obligationId?: string;
  eventId?: string;
  channels: string[];
  title: string;
  body: string;
  idempotencyKey: string;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectRepository(NotificationLog)        private logs: Repository<NotificationLog>,
    @InjectRepository(NotificationPreference) private prefs: Repository<NotificationPreference>,
    @InjectRepository(PushToken)              private pushTokens: Repository<PushToken>,
    @InjectQueue(NOTIFICATION_QUEUE)          private queue: Queue,
  ) {}

  async dispatch(payload: DispatchPayload) {
    const tokens = await this.pushTokens.find({ where: { active: true }, relations: ['user'] });

    for (const token of tokens) {
      if (!payload.channels.includes('push')) continue;

      const logKey = `${payload.idempotencyKey}:push:${token.userId}`;
      const exists = await this.logs.findOne({ where: { idempotencyKey: logKey } });
      if (exists) continue;

      const log = this.logs.create({
        orgId: payload.orgId, userId: token.userId,
        scheduledEventId: payload.eventId, obligationId: payload.obligationId,
        channel: 'push', status: 'pending',
        subject: payload.title, bodyPreview: payload.body,
        idempotencyKey: logKey,
      });
      await this.logs.save(log);

      await this.queue.add('send-push', {
        logId: log.id, platform: token.platform,
        token: token.token, title: payload.title, body: payload.body,
      }, { jobId: `push:${log.id}` });
    }

    if (payload.channels.includes('in_app')) {
      const logKey = `${payload.idempotencyKey}:in_app`;
      const exists = await this.logs.findOne({ where: { idempotencyKey: logKey } });
      if (!exists) {
        await this.logs.save(this.logs.create({
          orgId: payload.orgId, obligationId: payload.obligationId,
          scheduledEventId: payload.eventId,
          channel: 'in_app', status: 'sent',
          subject: payload.title, bodyPreview: payload.body,
          sentAt: new Date(), idempotencyKey: logKey,
        }));
      }
    }
  }

  async markRead(logId: string, userId: string) {
    await this.logs.update({ id: logId, userId }, { status: 'read', readAt: new Date() });
  }

  async getInAppNotifications(userId: string, orgId: string, cursor?: Date) {
    const q = this.logs.createQueryBuilder('nl')
      .where('nl.userId = :userId', { userId })
      .andWhere('nl.orgId = :orgId', { orgId })
      .andWhere('nl.channel = :ch', { ch: 'in_app' })
      .orderBy('nl.createdAt', 'DESC')
      .take(50);
    if (cursor) q.andWhere('nl.createdAt < :cursor', { cursor });
    return q.getMany();
  }
}
```

### FILE: src/modules/obligations/obligations.service.ts
```typescript
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Obligation }          from './obligation.entity';
import { CreateObligationDto } from './dto/create-obligation.dto';
import { UpdateObligationDto } from './dto/update-obligation.dto';
import { SchedulerService }    from '../scheduler/scheduler.service';
import { AuditService }        from '../audit/audit.service';

@Injectable()
export class ObligationsService {
  constructor(
    @InjectRepository(Obligation) private obligations: Repository<Obligation>,
    private readonly scheduler: SchedulerService,
    private readonly audit: AuditService,
  ) {}

  async create(orgId: string, dto: CreateObligationDto, actorId: string): Promise<Obligation> {
    const obl = this.obligations.create({ ...dto, orgId });
    const saved = await this.obligations.save(obl);
    await this.scheduler.triggerMaterialise(saved.id);
    await this.audit.log({ action: 'obligation_created', orgId, userId: actorId, entityType: 'obligation', entityId: saved.id, newValues: dto });
    return saved;
  }

  async findAll(orgId: string, propertyId?: string): Promise<Obligation[]> {
    const query = this.obligations.createQueryBuilder('o')
      .where('o.orgId = :orgId', { orgId })
      .andWhere('o.deletedAt IS NULL')
      .leftJoinAndSelect('o.property', 'p')
      .orderBy('o.nextDueDate', 'ASC');
    if (propertyId) query.andWhere('o.propertyId = :propertyId', { propertyId });
    return query.getMany();
  }

  async findOne(orgId: string, id: string): Promise<Obligation> {
    const obl = await this.obligations.findOne({
      where: { id, orgId, deletedAt: null },
      relations: ['property', 'recurrenceRule', 'recurrenceRule.reminderOffsets'],
    });
    if (!obl) throw new NotFoundException('Obligation not found');
    return obl;
  }

  async update(orgId: string, id: string, dto: UpdateObligationDto, actorId: string): Promise<Obligation> {
    const obl = await this.findOne(orgId, id);
    const old = { ...obl };
    Object.assign(obl, dto);
    const saved = await this.obligations.save(obl);
    await this.scheduler.triggerMaterialise(saved.id);
    await this.audit.log({ action: 'obligation_updated', orgId, userId: actorId, entityType: 'obligation', entityId: id, oldValues: old, newValues: dto });
    return saved;
  }

  async softDelete(orgId: string, id: string, actorId: string): Promise<void> {
    await this.findOne(orgId, id);
    await this.obligations.update(id, { deletedAt: new Date(), isActive: false });
    await this.audit.log({ action: 'obligation_deleted', orgId, userId: actorId, entityType: 'obligation', entityId: id });
  }
}
```

### FILE: src/modules/obligations/obligations.controller.ts
```typescript
import { Controller, Get, Post, Patch, Delete, Param, Body, Query, ParseUUIDPipe, HttpCode, HttpStatus, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { ObligationsService }  from './obligations.service';
import { RecurrenceService }   from '../recurrence/recurrence.service';
import { CreateObligationDto } from './dto/create-obligation.dto';
import { UpdateObligationDto } from './dto/update-obligation.dto';
import { JwtAuthGuard }        from '../../common/guards/jwt-auth.guard';
import { CurrentOrgId, CurrentUser } from '../../common/decorators/current-org.decorator';

@ApiTags('obligations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'obligations', version: '1' })
export class ObligationsController {
  constructor(
    private readonly obligations: ObligationsService,
    private readonly recurrence: RecurrenceService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List all obligations for the current organisation' })
  @ApiQuery({ name: 'propertyId', required: false })
  findAll(@CurrentOrgId() orgId: string, @Query('propertyId') propertyId?: string) {
    return this.obligations.findAll(orgId, propertyId);
  }

  @Get(':id')
  findOne(@CurrentOrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.obligations.findOne(orgId, id);
  }

  @Post()
  create(@CurrentOrgId() orgId: string, @CurrentUser() user: any, @Body() dto: CreateObligationDto) {
    return this.obligations.create(orgId, dto, user.id);
  }

  @Patch(':id')
  update(@CurrentOrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: any, @Body() dto: UpdateObligationDto) {
    return this.obligations.update(orgId, id, dto, user.id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentOrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: any) {
    return this.obligations.softDelete(orgId, id, user.id);
  }

  @Post('preview-schedule')
  @ApiOperation({ summary: 'Preview next N due dates for a recurrence rule (no DB write)' })
  previewSchedule(@Body() dto: any) {
    return this.recurrence.preview(dto as any, dto.count ?? 12);
  }
}
```

### FILE: src/modules/dashboard/dashboard.service.ts
```typescript
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ScheduledEvent } from '../scheduler/scheduled-event.entity';
import { addDays, startOfMonth, endOfMonth } from 'date-fns';

@Injectable()
export class DashboardService {
  constructor(@InjectRepository(ScheduledEvent) private events: Repository<ScheduledEvent>) {}

  async getHomeDashboard(orgId: string) {
    const today = new Date();
    const [overdue, thisWeek, thisMonth, monthlyTotal] = await Promise.all([
      this.events.createQueryBuilder('se').innerJoinAndSelect('se.obligation', 'o').innerJoinAndSelect('o.property', 'p')
        .where('se.orgId = :orgId', { orgId }).andWhere('se.status = :s', { s: 'upcoming' })
        .andWhere('se.dueDate < :today', { today }).orderBy('se.dueDate', 'ASC').getMany(),
      this.events.createQueryBuilder('se').innerJoinAndSelect('se.obligation', 'o').innerJoinAndSelect('o.property', 'p')
        .where('se.orgId = :orgId', { orgId }).andWhere('se.status = :s', { s: 'upcoming' })
        .andWhere('se.dueDate BETWEEN :today AND :in7', { today, in7: addDays(today, 7) }).orderBy('se.dueDate', 'ASC').getMany(),
      this.events.createQueryBuilder('se').innerJoinAndSelect('se.obligation', 'o').innerJoinAndSelect('o.property', 'p')
        .where('se.orgId = :orgId', { orgId }).andWhere('se.status = :s', { s: 'upcoming' })
        .andWhere('se.dueDate BETWEEN :today AND :in30', { today, in30: addDays(today, 30) }).orderBy('se.dueDate', 'ASC').getMany(),
      this.events.createQueryBuilder('se').select('o.category', 'category').addSelect('SUM(se.amount)', 'total').addSelect('COUNT(*)', 'count')
        .innerJoin('se.obligation', 'o').where('se.orgId = :orgId', { orgId })
        .andWhere('se.dueDate BETWEEN :s AND :e', { s: startOfMonth(today), e: endOfMonth(today) })
        .groupBy('o.category').getRawMany(),
    ]);

    return {
      overdue: overdue.map(this.summarise),
      dueThisWeek: thisWeek.map(this.summarise),
      dueThisMonth: thisMonth.map(this.summarise),
      monthlyCosts: monthlyTotal,
    };
  }

  async getComplianceStatus(orgId: string, propertyId: string) {
    const categories = ['compliance_gas_safety', 'compliance_eicr', 'compliance_epc', 'licence_hmo', 'licence_selective'];
    const obligations = await this.events.manager.createQueryBuilder()
      .select('o.category', 'category').addSelect('o.expiry_date', 'expiryDate').addSelect('o.name', 'name')
      .from('obligations', 'o')
      .where('o.org_id = :orgId', { orgId }).andWhere('o.property_id = :propertyId', { propertyId })
      .andWhere('o.category = ANY(:cats)', { cats: categories }).andWhere('o.deleted_at IS NULL')
      .getRawMany();

    return obligations.map(o => {
      const daysUntil = o.expiryDate ? Math.floor((new Date(o.expiryDate).getTime() - Date.now()) / 86_400_000) : null;
      return { ...o, daysUntilExpiry: daysUntil,
        status: daysUntil === null ? 'unknown' : daysUntil < 0 ? 'expired' : daysUntil < 30 ? 'critical' : daysUntil < 90 ? 'warning' : 'ok' };
    });
  }

  private summarise = (se: ScheduledEvent) => ({
    id: se.id, dueDate: se.dueDate, amount: se.amount, status: se.status,
    name: se.obligation?.name, category: se.obligation?.category,
    property: { id: se.obligation?.property?.id, address: se.obligation?.property?.addressLine1, postcode: se.obligation?.property?.postcode },
  });
}
```

### FILE: src/modules/audit/audit.service.ts
```typescript
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from './audit-log.entity';

interface LogPayload {
  action: string; orgId?: string; userId?: string;
  entityType?: string; entityId?: string;
  oldValues?: object; newValues?: object;
  ipAddress?: string; userAgent?: string;
}

@Injectable()
export class AuditService {
  constructor(@InjectRepository(AuditLog) private repo: Repository<AuditLog>) {}

  async log(payload: LogPayload): Promise<void> {
    await this.repo.save(this.repo.create(payload as Partial<AuditLog>));
  }
}
```

### FILE: src/modules/documents/documents.service.ts
```typescript
import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Document } from './document.entity';
import { randomUUID } from 'crypto';

@Injectable()
export class DocumentsService {
  private readonly s3: S3Client;
  private readonly bucket: string;

  constructor(
    @InjectRepository(Document) private docs: Repository<Document>,
    private readonly cfg: ConfigService,
  ) {
    this.bucket = cfg.getOrThrow('S3_BUCKET');
    this.s3 = new S3Client({ region: cfg.getOrThrow('AWS_REGION') });
  }

  async getUploadUrl(orgId: string, userId: string, options: {
    fileName: string; contentType: string; fileSize: number;
    propertyId?: string; obligationId?: string; documentType: string;
  }) {
    const key = `orgs/${orgId}/${options.propertyId ?? 'general'}/${randomUUID()}/${options.fileName}`;
    const cmd = new PutObjectCommand({
      Bucket: this.bucket, Key: key,
      ContentType: options.contentType, ContentLength: options.fileSize,
      ServerSideEncryption: 'AES256', Tagging: `orgId=${orgId}`,
    });
    const uploadUrl = await getSignedUrl(this.s3, cmd, { expiresIn: 300 });
    const doc = await this.docs.save(this.docs.create({
      orgId, uploadedBy: userId, propertyId: options.propertyId,
      obligationId: options.obligationId, documentType: options.documentType,
      fileName: options.fileName, s3Key: key, contentType: options.contentType,
      fileSizeBytes: options.fileSize,
    }));
    return { documentId: doc.id, uploadUrl, key };
  }

  async getDownloadUrl(orgId: string, documentId: string): Promise<string> {
    const doc = await this.docs.findOne({ where: { id: documentId, orgId, deletedAt: null } });
    if (!doc) throw new NotFoundException('Document not found');
    return getSignedUrl(this.s3, new GetObjectCommand({ Bucket: this.bucket, Key: doc.s3Key }), { expiresIn: 900 });
  }

  async softDelete(orgId: string, documentId: string): Promise<void> {
    await this.docs.update({ id: documentId, orgId }, { deletedAt: new Date() });
  }
}
```

---

## 7. MOBILE SOURCE (propflow-mobile.ts)

### FILE: src/api/client.ts
```typescript
import axios, { AxiosInstance, AxiosRequestConfig } from 'axios';
import * as SecureStore from 'expo-secure-store';

const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? 'https://api.propflow.app/api/v1';
const ACCESS_TOKEN_KEY  = 'propflow:access_token';
const REFRESH_TOKEN_KEY = 'propflow:refresh_token';
const ORG_ID_KEY        = 'propflow:org_id';

export const api: AxiosInstance = axios.create({
  baseURL: BASE_URL, timeout: 15_000,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use(async (config) => {
  const token = await SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
  const orgId = await SecureStore.getItemAsync(ORG_ID_KEY);
  if (token)  config.headers.Authorization = `Bearer ${token}`;
  if (orgId)  config.headers['X-Org-Id']   = orgId;
  return config;
});

let isRefreshing = false;
let failedQueue: Array<{ resolve: (v: string) => void; reject: (e: unknown) => void }> = [];
const processQueue = (error: unknown, token: string | null) => {
  failedQueue.forEach(p => error ? p.reject(error) : p.resolve(token!));
  failedQueue = [];
};

api.interceptors.response.use(res => res, async (error) => {
  const original = error.config as AxiosRequestConfig & { _retry?: boolean };
  if (error.response?.status !== 401 || original._retry) return Promise.reject(error);

  if (isRefreshing) {
    return new Promise((resolve, reject) => failedQueue.push({ resolve, reject }))
      .then(token => { original.headers = { ...original.headers, Authorization: `Bearer ${token}` }; return api(original); });
  }

  original._retry = true;
  isRefreshing = true;

  try {
    const refresh = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
    if (!refresh) throw new Error('No refresh token');
    const { data } = await axios.post(`${BASE_URL}/auth/refresh`, { refreshToken: refresh });
    await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, data.accessToken);
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, data.refreshToken);
    processQueue(null, data.accessToken);
    original.headers = { ...original.headers, Authorization: `Bearer ${data.accessToken}` };
    return api(original);
  } catch (err) {
    processQueue(err, null);
    await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY);
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
    return Promise.reject(err);
  } finally { isRefreshing = false; }
});

export async function saveTokens(accessToken: string, refreshToken: string, orgId: string) {
  await Promise.all([
    SecureStore.setItemAsync(ACCESS_TOKEN_KEY, accessToken),
    SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken),
    SecureStore.setItemAsync(ORG_ID_KEY, orgId),
  ]);
}

export async function clearTokens() {
  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
    SecureStore.deleteItemAsync(ORG_ID_KEY),
  ]);
}
```

### FILE: src/store/auth.store.ts (Zustand)
```typescript
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { saveTokens, clearTokens } from '../api/client';
import { AuthAPI, LoginResponse } from '../api/auth';

interface AuthState {
  user: { id: string; email: string; fullName: string } | null;
  orgs: Array<{ id: string; name: string; slug: string; role: string }>;
  activeOrgId: string | null;
  isLoading: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, fullName: string) => Promise<void>;
  logout: () => Promise<void>;
  setActiveOrg: (orgId: string) => void;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>()(persist(
  (set, get) => ({
    user: null, orgs: [], activeOrgId: null, isLoading: false, error: null,

    login: async (email, password) => {
      set({ isLoading: true, error: null });
      try {
        const data: LoginResponse = await AuthAPI.login(email, password);
        const defaultOrg = data.orgs[0];
        await saveTokens(data.accessToken, data.refreshToken, defaultOrg?.id ?? '');
        set({ user: data.user, orgs: data.orgs, activeOrgId: defaultOrg?.id ?? null, isLoading: false });
      } catch (e: any) {
        set({ isLoading: false, error: e.response?.data?.message ?? 'Login failed' });
        throw e;
      }
    },

    register: async (email, password, fullName) => {
      set({ isLoading: true, error: null });
      try {
        const data: LoginResponse = await AuthAPI.register(email, password, fullName);
        const defaultOrg = data.orgs[0];
        await saveTokens(data.accessToken, data.refreshToken, defaultOrg?.id ?? '');
        set({ user: data.user, orgs: data.orgs, activeOrgId: defaultOrg?.id ?? null, isLoading: false });
      } catch (e: any) {
        set({ isLoading: false, error: e.response?.data?.message ?? 'Registration failed' });
        throw e;
      }
    },

    logout: async () => { await AuthAPI.logout(); await clearTokens(); set({ user: null, orgs: [], activeOrgId: null }); },
    setActiveOrg: (orgId) => { set({ activeOrgId: orgId }); import('expo-secure-store').then(ss => ss.setItemAsync('propflow:org_id', orgId)); },
    clearError: () => set({ error: null }),
  }),
  { name: 'propflow-auth', storage: createJSONStorage(() => AsyncStorage),
    partialize: state => ({ user: state.user, orgs: state.orgs, activeOrgId: state.activeOrgId }) },
));
```

### FILE: src/hooks/usePushNotifications.ts
```typescript
import { useEffect, useRef } from 'react';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { api } from '../api/client';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowAlert: true, shouldPlaySound: true, shouldSetBadge: true }),
});

export function usePushNotifications(onNotification?: (n: Notifications.Notification) => void) {
  const notifListener = useRef<Notifications.Subscription>();
  const responseListener = useRef<Notifications.Subscription>();

  useEffect(() => {
    registerForPushNotificationsAsync();
    notifListener.current = Notifications.addNotificationReceivedListener(n => onNotification?.(n));
    responseListener.current = Notifications.addNotificationResponseReceivedListener(res => {
      const data = res.notification.request.content.data;
      if (data?.obligationId) { /* router.push(`/obligations/${data.obligationId}`) */ }
    });
    return () => {
      notifListener.current && Notifications.removeNotificationSubscription(notifListener.current);
      responseListener.current && Notifications.removeNotificationSubscription(responseListener.current);
    };
  }, []);
}

async function registerForPushNotificationsAsync() {
  if (!Device.isDevice) return;
  const { status: existing } = await Notifications.getPermissionsAsync();
  let finalStatus = existing;
  if (existing !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== 'granted') return;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'PropFlow Reminders', importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250], lightColor: '#0F6E56',
    });
  }

  const token = (await Notifications.getExpoPushTokenAsync()).data;
  try {
    await api.post('/notifications/push-tokens', { token, platform: Platform.OS, deviceName: Device.deviceName });
  } catch (e) { console.warn('Failed to register push token', e); }
}
```

### FILE: src/components/ui/RecurrenceWizard.tsx
```typescript
// Recurrence template templates for all UK obligation types
const TEMPLATES = [
  { id: 'mortgage',            label: 'Monthly direct debit (mortgage/rent)',
    rule: { recurrenceType: 'fixed_day_of_month', intervalValue: 1 },
    defaultOffsets: [{ offsetDays: -5, label: '5 days before', channels: ['push','in_app'] }, { offsetDays: 0, label: 'On due date', channels: ['push','in_app'] }] },
  { id: 'council_tax',         label: 'Council tax (Apr–Jan, 10 months)',
    rule: { recurrenceType: 'council_tax_year', dayOfMonth: 1, activeMonths: [4,5,6,7,8,9,10,11,12,1] },
    defaultOffsets: [{ offsetDays: -3, label: '3 days before', channels: ['push','in_app'] }, { offsetDays: 0, channels: ['push','email','in_app'] }, { offsetDays: 7, label: '7 days late', channels: ['push','email','in_app'] }] },
  { id: 'gas_safety',          label: 'Gas Safety Certificate (annual)',
    rule: { recurrenceType: 'interval_years', intervalValue: 1 },
    defaultOffsets: [{ offsetDays: -60, label: '2 months before', channels: ['push','email','in_app'] }, { offsetDays: -14, label: '2 weeks before', channels: ['push','in_app'] }, { offsetDays: 0, label: 'Expiry date', channels: ['push','email','in_app'] }] },
  { id: 'eicr',                label: 'EICR (every 5 years)',
    rule: { recurrenceType: 'interval_years', intervalValue: 5 },
    defaultOffsets: [{ offsetDays: -180, label: '6 months before', channels: ['push','email','in_app'] }, { offsetDays: -30, label: '1 month before', channels: ['push','email','in_app'] }] },
  { id: 'epc',                 label: 'EPC (every 10 years)',
    rule: { recurrenceType: 'interval_years', intervalValue: 10 },
    defaultOffsets: [{ offsetDays: -365, label: '1 year before', channels: ['push','email','in_app'] }, { offsetDays: -90, label: '3 months before', channels: ['push','email','in_app'] }] },
  { id: 'leasehold_quarterly', label: 'Leasehold ground rent (Quarter Days)',
    rule: { recurrenceType: 'leasehold_quarterly' },
    defaultOffsets: [{ offsetDays: -14, label: '2 weeks before', channels: ['push','in_app'] }, { offsetDays: 0, label: 'On due date', channels: ['push','in_app'] }] },
  { id: 'quarterly',           label: 'Quarterly (every 3 months)',
    rule: { recurrenceType: 'interval_months', intervalValue: 3 },
    defaultOffsets: [{ offsetDays: -7, label: '1 week before', channels: ['push','in_app'] }] },
  { id: 'annual',              label: 'Annual (insurance, licence, etc.)',
    rule: { recurrenceType: 'annual_on_date' },
    defaultOffsets: [{ offsetDays: -90, label: '3 months before', channels: ['push','email','in_app'] }, { offsetDays: -30, label: '1 month before', channels: ['push','in_app'] }] },
  { id: 'custom',              label: 'Custom schedule', rule: { recurrenceType: 'fixed_day_of_month' }, defaultOffsets: [] },
];
```

### FILE: src/components/ui/ComplianceIndicator.tsx
```typescript
// Status config for green/amber/red compliance pills
const STATUS_CONFIG = {
  ok:       { bg: '#EAF3DE', text: '#3B6D11', label: 'Valid' },
  warning:  { bg: '#FAEEDA', text: '#854F0B', label: 'Due soon' },
  critical: { bg: '#FAECE7', text: '#993C1D', label: 'Urgent' },
  expired:  { bg: '#FCEBEB', text: '#A32D2D', label: 'Expired' },
  unknown:  { bg: '#F1EFE8', text: '#5F5E5A', label: 'Unknown' },
};
// Threshold logic: daysUntilExpiry < 0 = expired, < 30 = critical, < 90 = warning, else ok
```

### Brand colours
```
Primary green:  #0F6E56
Background:     #F8F8F6
Text primary:   #2C2C2A
Text muted:     #888780
Border:         #D3D1C7
Surface:        #FFF
Chip/tag bg:    #F1EFE8
```

---

## 8. OPENAPI CONTRACT (all endpoints)

### Auth
- `POST /auth/login` — returns `TokenResponse` (accessToken, refreshToken, user, orgs)
- `POST /auth/register` — same as login + fullName required
- `POST /auth/refresh` — body: `{ refreshToken }` → new token pair
- `POST /auth/logout` — revokes refresh token → 204

### Properties
- `GET /properties` — query: status, page, limit
- `POST /properties`
- `GET /properties/{id}`
- `PATCH /properties/{id}`
- `DELETE /properties/{id}` → 204 (soft delete)
- `GET /properties/{id}/compliance` → compliance status array per category

### Obligations
- `GET /obligations` — query: propertyId, category, page
- `POST /obligations`
- `POST /obligations/preview-schedule` — recurrence preview, no DB write
- `GET /obligations/{id}`
- `PATCH /obligations/{id}`
- `DELETE /obligations/{id}` → 204

### Scheduled Events
- `GET /scheduled-events` — query: propertyId, status, from, to, page
- `PATCH /scheduled-events/{id}` — body: `{ status, paidAmount?, notes? }`

### Dashboard
- `GET /dashboard` → `{ overdue[], dueThisWeek[], dueThisMonth[], monthlyCosts[] }`
- `GET /dashboard/forecast` — 12-month forecast by category/property
- `GET /dashboard/export` — CSV, query: from, to

### Notifications
- `GET /notifications` — in-app feed, cursor-paginated
- `POST /notifications/{id}/read` → 204
- `POST /notifications/push-tokens` — register device token

### Documents
- `POST /documents/upload-url` → `{ documentId, uploadUrl, key }`
- `GET /documents/{id}/download-url` → `{ downloadUrl }`
- `DELETE /documents/{id}` → 204

---

## 9. INFRASTRUCTURE CONFIG

### docker-compose.yml (local dev)
```yaml
version: '3.9'
services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: propflow
      POSTGRES_USER: propflow
      POSTGRES_PASSWORD: propflow_dev
    ports: ['5432:5432']
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./backend/schema.sql:/docker-entrypoint-initdb.d/01-schema.sql
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U propflow']
      interval: 5s
  redis:
    image: redis:7-alpine
    ports: ['6379:6379']
    command: redis-server --maxmemory 256mb --maxmemory-policy allkeys-lru
  api:
    build: { context: ./backend, target: development }
    environment:
      NODE_ENV: development
      DATABASE_URL: postgresql://propflow:propflow_dev@postgres:5432/propflow
      REDIS_URL: redis://redis:6379
      JWT_SECRET: super-secret-change-in-production
      AWS_REGION: eu-west-2
      S3_BUCKET: propflow-dev-documents
      PORT: 3000
    ports: ['3000:3000']
    volumes: ['./backend/src:/app/src']
    depends_on: { postgres: { condition: service_healthy }, redis: { condition: service_healthy } }
    command: npm run start:dev
  worker:
    build: { context: ./backend, target: development }
    environment:
      NODE_ENV: development
      DATABASE_URL: postgresql://propflow:propflow_dev@postgres:5432/propflow
      REDIS_URL: redis://redis:6379
      JWT_SECRET: super-secret-change-in-production
      AWS_REGION: eu-west-2
      S3_BUCKET: propflow-dev-documents
    depends_on: [api]
    command: npm run start:worker
volumes:
  postgres_data:
```

### backend/package.json (key dependencies)
```json
{
  "dependencies": {
    "@nestjs/bullmq": "^10.0.1",
    "@nestjs/common": "^10.0.0",
    "@nestjs/config": "^3.0.0",
    "@nestjs/core": "^10.0.0",
    "@nestjs/jwt": "^10.1.0",
    "@nestjs/passport": "^10.0.0",
    "@nestjs/platform-express": "^10.0.0",
    "@nestjs/schedule": "^4.0.0",
    "@nestjs/swagger": "^7.0.0",
    "@nestjs/throttler": "^5.0.0",
    "@nestjs/typeorm": "^10.0.0",
    "@aws-sdk/client-s3": "^3.400.0",
    "@aws-sdk/client-ses": "^3.400.0",
    "@aws-sdk/s3-request-presigner": "^3.400.0",
    "bcrypt": "^5.1.0",
    "bullmq": "^5.0.0",
    "class-transformer": "^0.5.1",
    "class-validator": "^0.14.0",
    "compression": "^1.7.4",
    "date-fns": "^3.0.0",
    "helmet": "^7.0.0",
    "ioredis": "^5.3.2",
    "passport": "^0.6.0",
    "passport-jwt": "^4.0.0",
    "pg": "^8.11.0",
    "reflect-metadata": "^0.1.13",
    "rxjs": "^7.8.0",
    "typeorm": "^0.3.17"
  }
}
```

### backend/tsconfig.json
```json
{
  "compilerOptions": {
    "module": "commonjs",
    "declaration": true,
    "removeComments": true,
    "emitDecoratorMetadata": true,
    "experimentalDecorators": true,
    "allowSyntheticDefaultImports": true,
    "target": "ES2021",
    "sourceMap": true,
    "outDir": "./dist",
    "baseUrl": "./",
    "incremental": true,
    "skipLibCheck": true,
    "strictNullChecks": true,
    "noImplicitAny": true,
    "strictBindCallApply": true,
    "forceConsistentCasingInFileNames": true,
    "noFallthroughCasesInSwitch": true
  }
}
```

### Dockerfile (multi-stage)
```dockerfile
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production && npm ci
COPY . .
RUN npm run build

FROM node:20-alpine AS production
RUN addgroup -S propflow && adduser -S propflow -G propflow
WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY package.json ./
USER propflow
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://localhost:3000/api/health || exit 1
CMD ["node", "dist/main"]

FROM node:20-alpine AS development
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
CMD ["npm", "run", "start:dev"]
```

### CI Pipeline (.github/workflows/ci.yml)
- Triggers on push/PR to `main` and `develop`
- Jobs: `test-backend` (Postgres + Redis services, lint → typecheck → jest --coverage → codecov), `test-mobile`, `build-and-push` (ECR) → `Deploy to ECS` (main branch only)
- AWS region: `eu-west-2`

---

## 10. UNIT TESTS (recurrence engine)

```typescript
// backend/src/modules/recurrence/recurrence.service.spec.ts
describe('RecurrenceService', () => {
  describe('council_tax_year', () => {
    it('generates 10 monthly instalments April to January on the 1st');
    // result[0] = '2024-04-01', result[9] = '2025-01-01'
    it('skips months not in activeMonths (no February or March payment)');
  });

  describe('leasehold_quarterly', () => {
    it('generates English Quarter Days');
    // Expects: 3-25 (25 Mar), 6-24 (24 Jun), 9-29 (29 Sep), 12-25 (25 Dec)
  });

  describe('interval_years (gas safety)', () => {
    it('generates annual dates from 2023-06-15 → 2024-06-15 → 2025-06-15');
  });

  describe('exception dates', () => {
    it('skips dates in the exception list (e.g. skip March in monthly interval)');
  });

  describe('idempotency key', () => {
    it('produces consistent SHA-256 keys (length 64)');
    it('produces different keys for different offset days');
  });
});
```

---

## 11. RECURRENCE ENGINE DIAGRAM

The SVG diagram (`propflow_recurrence_engine.svg`) illustrates the complete flow:
1. **Obligation created** → `ObligationsService.create()` → `SchedulerService.triggerMaterialise()`
2. **BullMQ** `reminder-dispatch` queue → `ReminderWorker.handleMaterialise()`
3. **RecurrenceService.materialize()** → expands dates via `expandDates()` → writes `scheduled_events` rows with SHA-256 idempotency keys
4. **Daily cron** (00:05 UTC) → re-materialises all active obligations → finds events where a reminder offset fires today → enqueues `fire-reminder` jobs
5. **ReminderWorker.handleFireReminder()** → `NotificationsService.dispatch()` → writes `notification_logs` + enqueues `send-push` to `notification-send` queue

---

*End of PropFlow context file. Pass this entire document to Claude Code at session start.*
