# PropFlow scaffold – run from the folder CONTAINING propflow-api and propflow-mobile
# Usage: .\scaffold.ps1

$api    = "propflow-api/src"
$mobile = "propflow-mobile/src"

$dirs = @(
    # Backend – modules
    "$api/modules/auth",
    "$api/modules/users",
    "$api/modules/organisations",
    "$api/modules/properties",
    "$api/modules/obligations/dto",
    "$api/modules/recurrence",
    "$api/modules/scheduler",
    "$api/modules/notifications",
    "$api/modules/documents",
    "$api/modules/tasks",
    "$api/modules/dashboard",
    "$api/modules/audit",
    "$api/workers",
    "$api/common/guards",
    "$api/common/decorators",
    "$api/common/filters",
    "$api/common/interceptors",
    "$api/common/pipes",

    # Mobile – src
    "$mobile/api",
    "$mobile/store",
    "$mobile/hooks",
    "$mobile/components/ui",
    "$mobile/components/screens",
    "$mobile/utils",

    # Mobile – Expo Router app dir
    "propflow-mobile/app/(auth)",
    "propflow-mobile/app/(app)/properties",
    "propflow-mobile/app/(app)/obligations",
    "propflow-mobile/app/(app)/notifications",
    "propflow-mobile/app/(app)/settings"
)

$files = @(
    # ── Entities ────────────────────────────────────────────────────
    "$api/modules/organisations/organisation.entity.ts",
    "$api/modules/users/user.entity.ts",
    "$api/modules/users/org-membership.entity.ts",
    "$api/modules/auth/refresh-token.entity.ts",
    "$api/modules/properties/property.entity.ts",
    "$api/modules/recurrence/recurrence-rule.entity.ts",
    "$api/modules/recurrence/reminder-offset.entity.ts",
    "$api/modules/obligations/obligation.entity.ts",
    "$api/modules/obligations/mortgage.entity.ts",
    "$api/modules/obligations/council-tax-account.entity.ts",
    "$api/modules/obligations/compliance-certificate.entity.ts",
    "$api/modules/obligations/property-licence.entity.ts",
    "$api/modules/scheduler/scheduled-event.entity.ts",
    "$api/modules/notifications/notification-log.entity.ts",
    "$api/modules/notifications/notification-preference.entity.ts",
    "$api/modules/notifications/push-token.entity.ts",
    "$api/modules/documents/document.entity.ts",
    "$api/modules/tasks/task.entity.ts",
    "$api/modules/tasks/note.entity.ts",
    "$api/modules/audit/audit-log.entity.ts",

    # ── Modules ─────────────────────────────────────────────────────
    "$api/modules/auth/auth.module.ts",
    "$api/modules/users/users.module.ts",
    "$api/modules/organisations/organisations.module.ts",
    "$api/modules/properties/properties.module.ts",
    "$api/modules/obligations/obligations.module.ts",
    "$api/modules/recurrence/recurrence.module.ts",
    "$api/modules/scheduler/scheduler.module.ts",
    "$api/modules/notifications/notifications.module.ts",
    "$api/modules/documents/documents.module.ts",
    "$api/modules/tasks/tasks.module.ts",
    "$api/modules/dashboard/dashboard.module.ts",
    "$api/modules/audit/audit.module.ts",

    # ── Services / Controllers (pre-filled from context) ────────────
    "$api/modules/auth/auth.service.ts",
    "$api/modules/recurrence/recurrence.service.ts",
    "$api/modules/scheduler/scheduler.service.ts",
    "$api/modules/notifications/notifications.service.ts",
    "$api/modules/obligations/obligations.service.ts",
    "$api/modules/obligations/obligations.controller.ts",
    "$api/modules/dashboard/dashboard.service.ts",
    "$api/modules/audit/audit.service.ts",
    "$api/modules/documents/documents.service.ts",
    "$api/workers/reminder.worker.ts",

    # ── DTOs ────────────────────────────────────────────────────────
    "$api/modules/obligations/dto/create-obligation.dto.ts",
    "$api/modules/obligations/dto/update-obligation.dto.ts",

    # ── Common ──────────────────────────────────────────────────────
    "$api/common/guards/jwt-auth.guard.ts",
    "$api/common/decorators/current-org.decorator.ts",
    "$api/common/decorators/public.decorator.ts",

    # ── Config / infra ──────────────────────────────────────────────
    "propflow-api/.env",
    "propflow-api/.env.example",
    "propflow-api/schema.sql",

    # ── Tests ───────────────────────────────────────────────────────
    "$api/modules/recurrence/recurrence.service.spec.ts",

    # ── Mobile: API layer ────────────────────────────────────────────
    "$mobile/api/client.ts",
    "$mobile/api/auth.ts",
    "$mobile/api/obligations.ts",
    "$mobile/api/properties.ts",
    "$mobile/api/notifications.ts",
    "$mobile/api/dashboard.ts",
    "$mobile/api/documents.ts",

    # ── Mobile: Stores ───────────────────────────────────────────────
    "$mobile/store/auth.store.ts",
    "$mobile/store/obligations.store.ts",
    "$mobile/store/notifications.store.ts",

    # ── Mobile: Hooks ────────────────────────────────────────────────
    "$mobile/hooks/usePushNotifications.ts",
    "$mobile/hooks/useOfflineSync.ts",

    # ── Mobile: Components ───────────────────────────────────────────
    "$mobile/components/ui/ComplianceIndicator.tsx",
    "$mobile/components/ui/RecurrenceWizard.tsx",
    "$mobile/components/ui/StatusBadge.tsx",
    "$mobile/components/ui/Card.tsx",
    "$mobile/components/screens/ObligationRow.tsx",
    "$mobile/components/screens/DashboardSummaryCard.tsx",
    "$mobile/components/screens/PropertyCard.tsx",

    # ── Mobile: Utils ────────────────────────────────────────────────
    "$mobile/utils/recurrence.utils.ts",
    "$mobile/utils/currency.utils.ts",
    "$mobile/utils/date.utils.ts",
    "$mobile/utils/category.utils.ts",

    # ── Expo Router screens ──────────────────────────────────────────
    "propflow-mobile/app/_layout.tsx",
    "propflow-mobile/app/(auth)/login.tsx",
    "propflow-mobile/app/(auth)/register.tsx",
    "propflow-mobile/app/(auth)/onboarding.tsx",
    "propflow-mobile/app/(app)/index.tsx",
    "propflow-mobile/app/(app)/properties/index.tsx",
    "propflow-mobile/app/(app)/properties/[id].tsx",
    "propflow-mobile/app/(app)/properties/add.tsx",
    "propflow-mobile/app/(app)/obligations/add.tsx",
    "propflow-mobile/app/(app)/obligations/[id].tsx",
    "propflow-mobile/app/(app)/notifications/index.tsx",
    "propflow-mobile/app/(app)/settings/index.tsx",

    # ── Root infra ───────────────────────────────────────────────────
    "docker-compose.yml",
    ".github/workflows/ci.yml"
)

foreach ($d in $dirs)  { New-Item -ItemType Directory -Force -Path $d | Out-Null }
foreach ($f in $files) { if (-not (Test-Path $f)) { New-Item -ItemType File -Force -Path $f | Out-Null } }

Write-Host "Scaffold complete. $($dirs.Count) dirs, $($files.Count) files created." -ForegroundColor Green
Write-Host "Next: paste content from PROPFLOW_CONTEXT.md into the pre-filled service files, then run Claude Code." -ForegroundColor Cyan
