-- =============================================================================
-- PropFlow – PostgreSQL Schema (v1)
-- Multi-tenant, UK landlord/property finance & compliance platform
-- =============================================================================
-- Design principles:
--   • Every row carries org_id for tenant isolation (Row-Level Security ready)
--   • UUIDs everywhere – no sequential integer leakage across tenants
--   • Soft-delete pattern (deleted_at) so audit history is preserved
--   • Separate recurrence_rules table – keeps obligation tables lean
--   • scheduled_events materialised by the engine, not computed on every query
--   • notification_logs for PECR audit trail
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
  'mortgage',
  'council_tax',
  'utility_gas',
  'utility_electricity',
  'utility_water',
  'utility_broadband',
  'utility_other',
  'ground_rent',
  'service_charge',
  'insurance_landlord',
  'insurance_buildings',
  'insurance_contents',
  'insurance_rent_guarantee',
  'compliance_gas_safety',
  'compliance_eicr',
  'compliance_epc',
  'licence_hmo',
  'licence_selective',
  'licence_additional',
  'maintenance_contract',
  'other'
);

CREATE TYPE recurrence_type AS ENUM (
  'one_off',
  'fixed_day_of_month',       -- e.g. 1st of each month
  'interval_days',            -- every N days
  'interval_months',          -- every N months (mortgages, quarterly bills)
  'interval_years',           -- every N years (EICR, EPC)
  'council_tax_year',         -- UK council tax: Apr–Jan or Apr–Mar, specific day
  'leasehold_quarterly',      -- 25 Mar, 24 Jun, 29 Sep, 25 Dec (Quarter Days)
  'annual_on_date'            -- same calendar date each year
);

CREATE TYPE payment_status AS ENUM (
  'upcoming',
  'paid',
  'missed',
  'partial',
  'cancelled',
  'disputed'
);

CREATE TYPE notification_channel AS ENUM ('push', 'email', 'sms', 'in_app');

CREATE TYPE notification_status AS ENUM ('pending', 'sent', 'delivered', 'read', 'failed', 'suppressed');

CREATE TYPE document_type AS ENUM (
  'mortgage_offer',
  'gas_certificate',
  'eicr_report',
  'epc_certificate',
  'hmo_licence',
  'insurance_policy',
  'council_tax_bill',
  'utility_bill',
  'lease',
  'tenancy_agreement',
  'other'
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
-- ORGANISATIONS  (tenants)
-- ---------------------------------------------------------------------------

CREATE TABLE organisations (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name            TEXT NOT NULL,
  slug            TEXT NOT NULL UNIQUE,           -- URL-safe identifier
  plan            org_plan NOT NULL DEFAULT 'free',
  timezone        TEXT NOT NULL DEFAULT 'Europe/London',
  default_currency CHAR(3) NOT NULL DEFAULT 'GBP',
  settings        JSONB NOT NULL DEFAULT '{}',   -- notification defaults, etc.
  billing_email   TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at      TIMESTAMPTZ                    -- soft-delete
);

CREATE INDEX idx_orgs_slug ON organisations(slug) WHERE deleted_at IS NULL;

-- ---------------------------------------------------------------------------
-- USERS
-- ---------------------------------------------------------------------------

CREATE TABLE users (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email             TEXT NOT NULL UNIQUE,
  email_verified_at TIMESTAMPTZ,
  password_hash     TEXT,                        -- NULL if SSO-only
  full_name         TEXT NOT NULL,
  phone             TEXT,                        -- E.164 format
  avatar_url        TEXT,
  -- PECR consent flags
  marketing_email_consent   BOOLEAN NOT NULL DEFAULT FALSE,
  marketing_push_consent    BOOLEAN NOT NULL DEFAULT FALSE,
  transactional_email_opt_in BOOLEAN NOT NULL DEFAULT TRUE,
  transactional_push_opt_in  BOOLEAN NOT NULL DEFAULT TRUE,
  -- GDPR
  data_processing_consent_at TIMESTAMPTZ,
  -- Security
  mfa_enabled       BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_secret        TEXT,                        -- encrypted at rest
  last_login_at     TIMESTAMPTZ,
  failed_login_count INT NOT NULL DEFAULT 0,
  locked_until      TIMESTAMPTZ,
  -- Lifecycle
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
-- REFRESH TOKENS  (JWT refresh token rotation)
-- ---------------------------------------------------------------------------

CREATE TABLE refresh_tokens (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,              -- SHA-256 hash of the raw token
  device_info JSONB,                             -- user agent, platform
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
  -- Address
  address_line1   TEXT NOT NULL,
  address_line2   TEXT,
  city            TEXT NOT NULL,
  county          TEXT,
  postcode        TEXT NOT NULL,
  country         CHAR(2) NOT NULL DEFAULT 'GB',
  -- Metadata
  property_type   property_type NOT NULL,
  tenure          tenure NOT NULL,
  status          property_status NOT NULL DEFAULT 'let',
  bedrooms        SMALLINT,
  -- Financial
  purchase_price  NUMERIC(14, 2),
  purchase_date   DATE,
  current_valuation NUMERIC(14, 2),
  valuation_date  DATE,
  -- Ownership
  ownership_notes TEXT,                          -- e.g. "Joint 50/50 with spouse"
  company_owned   BOOLEAN NOT NULL DEFAULT FALSE,
  -- Leasehold
  lease_expiry_date   DATE,
  service_charge_pa   NUMERIC(10, 2),            -- approximate, for forecasting
  ground_rent_pa      NUMERIC(10, 2),
  -- HMO
  is_hmo              BOOLEAN NOT NULL DEFAULT FALSE,
  hmo_max_occupants   SMALLINT,
  -- Notes
  notes           TEXT,
  -- Lifecycle
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at      TIMESTAMPTZ
);

CREATE INDEX idx_properties_org  ON properties(org_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_properties_post ON properties(postcode);

-- ---------------------------------------------------------------------------
-- RECURRENCE RULES
-- ---------------------------------------------------------------------------
-- Kept separate so any obligation type can reference one without duplication.

CREATE TABLE recurrence_rules (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  recurrence_type   recurrence_type NOT NULL,
  -- For fixed_day_of_month / council_tax_year
  day_of_month      SMALLINT CHECK (day_of_month BETWEEN 1 AND 31),
  -- For interval_days / interval_months / interval_years
  interval_value    SMALLINT CHECK (interval_value > 0),
  -- For council_tax_year: months active (1=Jan..12=Dec), e.g. '{4,5,6,7,8,9,10,11,12,1}'
  active_months     SMALLINT[],
  -- Start / end bounds
  start_date        DATE NOT NULL,
  end_date          DATE,                        -- NULL = indefinite
  -- Exceptions: dates to skip (holidays, custom adjustments)
  exception_dates   DATE[] NOT NULL DEFAULT '{}',
  -- Human-readable description generated by the engine
  description       TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- REMINDER OFFSETS
-- One recurrence rule may have multiple reminder offsets
-- e.g. gas cert: -60 days, -14 days, 0 (on due date), +7 (if still outstanding)
-- ---------------------------------------------------------------------------

CREATE TABLE reminder_offsets (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  recurrence_rule_id UUID NOT NULL REFERENCES recurrence_rules(id) ON DELETE CASCADE,
  offset_days       INT NOT NULL,               -- negative = before, 0 = on date, positive = after
  label             TEXT,                       -- e.g. "2 months before expiry"
  channels          notification_channel[] NOT NULL DEFAULT '{push,in_app}',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_reminder_offsets_rule ON reminder_offsets(recurrence_rule_id);

-- ---------------------------------------------------------------------------
-- OBLIGATIONS  (the core entity — covers ALL bill/compliance types)
-- ---------------------------------------------------------------------------

CREATE TABLE obligations (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id              UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  property_id         UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  category            obligation_category NOT NULL,
  name                TEXT NOT NULL,             -- user-defined label
  description         TEXT,
  recurrence_rule_id  UUID REFERENCES recurrence_rules(id),
  -- Financial
  amount              NUMERIC(12, 2),
  currency            CHAR(3) NOT NULL DEFAULT 'GBP',
  -- Renewal / expiry tracking
  next_due_date       DATE,                      -- denormalised for fast querying
  expiry_date         DATE,                      -- for certificates, licences, insurance
  renewal_notice_days SMALLINT DEFAULT 30,       -- days before expiry to start alerting
  -- Payment method
  payment_method      TEXT,                      -- "Direct debit", "BACS", etc.
  reference_number    TEXT,                      -- account ref / policy number
  -- Status
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  paused_until        DATE,
  -- Lifecycle
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at          TIMESTAMPTZ
);

CREATE INDEX idx_obligations_org      ON obligations(org_id)      WHERE deleted_at IS NULL;
CREATE INDEX idx_obligations_property ON obligations(property_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_obligations_due      ON obligations(next_due_date) WHERE deleted_at IS NULL AND is_active;
CREATE INDEX idx_obligations_category ON obligations(org_id, category) WHERE deleted_at IS NULL;

-- ---------------------------------------------------------------------------
-- MORTGAGES  (extends obligations with mortgage-specific fields)
-- ---------------------------------------------------------------------------

CREATE TABLE mortgages (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  obligation_id       UUID NOT NULL UNIQUE REFERENCES obligations(id) ON DELETE CASCADE,
  lender_name         TEXT NOT NULL,
  account_number      TEXT,
  product_type        TEXT,                      -- "2yr fixed repayment", etc.
  is_interest_only    BOOLEAN NOT NULL DEFAULT FALSE,
  principal           NUMERIC(14, 2) NOT NULL,
  current_balance     NUMERIC(14, 2),
  interest_rate       NUMERIC(6, 4) NOT NULL,    -- e.g. 4.2500
  rate_type           TEXT,                      -- 'fixed' | 'variable' | 'tracker' | 'svr'
  monthly_payment     NUMERIC(10, 2) NOT NULL,
  direct_debit_day    SMALLINT NOT NULL CHECK (direct_debit_day BETWEEN 1 AND 31),
  start_date          DATE NOT NULL,
  fixed_rate_end_date DATE,                      -- when fixed period expires → trigger remortgage reminder
  term_end_date       DATE NOT NULL,
  early_repayment_charge_ends DATE,
  -- Rate change tracking
  svr_rate            NUMERIC(6, 4),             -- lender's SVR (for forecasting post-fix)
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
  financial_year    SMALLINT NOT NULL,           -- e.g. 2024 means Apr 2024–Mar 2025
  instalment_count  SMALLINT NOT NULL DEFAULT 10, -- usually 10 (Apr–Jan) or 12
  instalment_day    SMALLINT NOT NULL DEFAULT 1,  -- day of month payment due
  is_direct_debit   BOOLEAN NOT NULL DEFAULT TRUE,
  reference_number  TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- COMPLIANCE CERTIFICATES  (Gas, EICR, EPC)
-- ---------------------------------------------------------------------------

CREATE TABLE compliance_certificates (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  obligation_id     UUID NOT NULL UNIQUE REFERENCES obligations(id) ON DELETE CASCADE,
  certificate_type  TEXT NOT NULL,               -- 'gas_safety' | 'eicr' | 'epc'
  certificate_number TEXT,
  issue_date        DATE NOT NULL,
  expiry_date       DATE NOT NULL,
  issued_by         TEXT,                        -- engineer / inspector name / company
  gas_safe_reg_number TEXT,                      -- for CP12
  epc_rating        CHAR(1) CHECK (epc_rating IN ('A','B','C','D','E','F','G')),
  epc_potential_rating CHAR(1),
  remedial_deadline DATE,                        -- EICR: deadline for remedial work
  remedial_completed BOOLEAN DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- PROPERTY LICENCES  (HMO, selective, additional)
-- ---------------------------------------------------------------------------

CREATE TABLE property_licences (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  obligation_id     UUID NOT NULL UNIQUE REFERENCES obligations(id) ON DELETE CASCADE,
  licence_type      TEXT NOT NULL,               -- 'hmo_mandatory' | 'hmo_additional' | 'selective'
  licence_number    TEXT,
  issuing_authority TEXT NOT NULL,
  granted_date      DATE NOT NULL,
  expiry_date       DATE NOT NULL,
  conditions        TEXT,
  renewal_window_days SMALLINT DEFAULT 90,       -- start reminding N days before expiry
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- SCHEDULED EVENTS  (materialised by the recurrence engine)
-- One row per individual due date generated from an obligation's recurrence rule
-- ---------------------------------------------------------------------------

CREATE TABLE scheduled_events (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id              UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  obligation_id       UUID NOT NULL REFERENCES obligations(id) ON DELETE CASCADE,
  due_date            DATE NOT NULL,
  amount              NUMERIC(12, 2),            -- snapshot at time of generation
  status              payment_status NOT NULL DEFAULT 'upcoming',
  paid_at             TIMESTAMPTZ,
  paid_amount         NUMERIC(12, 2),
  notes               TEXT,
  -- Idempotency key: obligation_id + due_date + reminder_offset_days
  idempotency_key     TEXT NOT NULL UNIQUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_events_org         ON scheduled_events(org_id, due_date);
CREATE INDEX idx_events_obligation  ON scheduled_events(obligation_id);
CREATE INDEX idx_events_due_status  ON scheduled_events(due_date, status) WHERE status IN ('upcoming', 'missed');

-- ---------------------------------------------------------------------------
-- NOTIFICATION LOGS  (PECR-compliant audit trail)
-- ---------------------------------------------------------------------------

CREATE TABLE notification_logs (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id              UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scheduled_event_id  UUID REFERENCES scheduled_events(id),
  obligation_id       UUID REFERENCES obligations(id),
  channel             notification_channel NOT NULL,
  status              notification_status NOT NULL DEFAULT 'pending',
  -- Content snapshot (so we can show what was sent)
  subject             TEXT,
  body_preview        TEXT,
  -- Delivery metadata
  provider_message_id TEXT,
  sent_at             TIMESTAMPTZ,
  delivered_at        TIMESTAMPTZ,
  read_at             TIMESTAMPTZ,
  failed_at           TIMESTAMPTZ,
  failure_reason      TEXT,
  -- Retry tracking
  attempt_count       SMALLINT NOT NULL DEFAULT 0,
  next_retry_at       TIMESTAMPTZ,
  -- Idempotency
  idempotency_key     TEXT NOT NULL UNIQUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notif_user    ON notification_logs(user_id, created_at DESC);
CREATE INDEX idx_notif_status  ON notification_logs(status, next_retry_at) WHERE status IN ('pending', 'failed');
CREATE INDEX idx_notif_event   ON notification_logs(scheduled_event_id);

-- ---------------------------------------------------------------------------
-- USER NOTIFICATION PREFERENCES
-- ---------------------------------------------------------------------------

CREATE TABLE notification_preferences (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  org_id              UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  -- Per-category opt-ins (TRUE = user wants notifications for this category)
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
  -- Quiet hours (device-local time)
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
  s3_key          TEXT NOT NULL,                 -- path within org-scoped S3 prefix
  content_type    TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL,
  -- Date range the document covers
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
  entity_type TEXT,                              -- 'property', 'obligation', etc.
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
-- ROW-LEVEL SECURITY (RLS) – enable per table, policies added by app roles
-- ---------------------------------------------------------------------------
-- Example for properties; apply the same pattern to all org-scoped tables:

ALTER TABLE properties          ENABLE ROW LEVEL SECURITY;
ALTER TABLE obligations         ENABLE ROW LEVEL SECURITY;
ALTER TABLE scheduled_events    ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_logs   ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents           ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks               ENABLE ROW LEVEL SECURITY;
ALTER TABLE notes               ENABLE ROW LEVEL SECURITY;

-- The application sets: SET LOCAL app.current_org_id = '<uuid>';
-- Policy (repeat for each table):
CREATE POLICY tenant_isolation ON properties
  USING (org_id = current_setting('app.current_org_id')::UUID);

-- ---------------------------------------------------------------------------
-- USEFUL VIEWS
-- ---------------------------------------------------------------------------

-- Portfolio dashboard: upcoming items per org, next 60 days
CREATE VIEW v_upcoming_items AS
SELECT
  se.org_id,
  se.obligation_id,
  o.category,
  o.name,
  o.property_id,
  p.address_line1,
  p.postcode,
  se.due_date,
  se.amount,
  se.status,
  (se.due_date - CURRENT_DATE) AS days_until_due
FROM scheduled_events se
JOIN obligations o ON o.id = se.obligation_id
JOIN properties  p ON p.id = o.property_id
WHERE se.status = 'upcoming'
  AND se.due_date BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '60 days'
  AND o.deleted_at IS NULL
  AND p.deleted_at IS NULL;

-- Monthly cost forecast per property
CREATE VIEW v_monthly_costs AS
SELECT
  o.org_id,
  o.property_id,
  o.category,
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
-- TRIGGERS: updated_at maintenance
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
