# Backend & Database Business Analysis — Metro Intra-City Ticketing System

> **Source of Truth**: `origin/dev` snapshot at commit `e629d26`  
> **Architecture**: .NET Minimal API (`Metro.API`), Clean Application layer (`Metro.Application`), Domain entities (`Metro.Domain`), EF Core + Npgsql Infrastructure (`Metro.Infrastructure`), PostgreSQL 16/Neon (`infra/database/deploy.sql`, 18 migrations)  
> **Purpose**: Authoritative Phase 1 business & technical reference for the design-first Figma redesign. Every endpoint, DTO field, enum, validation rule, and limitation below is verified directly from source code.

---

## 1. Overview & Source Snapshot

- **Repository Snapshot**: `origin/dev` @ `e629d26`
- **Backend Solution**: `backend/Metro.sln`
  - `backend/src/Metro.API/Program.cs` — Minimal API host, JWT Bearer auth, RBAC policies, FluentValidation auto-validation, RFC 9457 `ProblemDetails`, CORS, rate limiting, security headers.
  - `backend/src/Metro.API/Endpoints/*.cs` — 24 endpoint group files (no MVC controllers).
  - `backend/src/Metro.Application/Abstractions/**/*.cs` — Request/Response DTO contracts and service interfaces.
  - `backend/src/Metro.Application/{Booking,Catalog,Fare,Finance,Gates,Metro,Network,Operations,Ticketing,Validation}/*.cs` — Deterministic domain rules & FluentValidation validators.
  - `backend/src/Metro.Domain/Entities/**/*.cs` — EF Core entities and C# enums.
  - `backend/src/Metro.Infrastructure/**/*.cs` — Service implementations, EF Core `ApplicationDbContext`, PostgreSQL SQL functions, MoMo sandbox gateway, S3/Neon object storage, background workers (`TicketIssuanceWorker`, `GateEmailWorker`, `ProfileEligibilityLifecycle`).
- **Database**: `infra/database/deploy.sql` (compiled from `infra/database/migrations/001_identity_and_access.sql` through `018_metro_map_geometry.sql`), PostgreSQL schema `metro` + ASP.NET Identity tables in `public`.
- **Multi-tenancy**: Operator-scoped (`metro.operators`). Public/read endpoints accept optional `operatorCode` (defaults to first `ACTIVE` operator); Booking (`POST /api/v1/orders`), Operations (`/api/v1/admin/trips/*`, `/api/v1/admin/disruptions/*`, `/api/v1/trips/{id}/load`), and Gate (`/api/v1/gate/*`) require `operatorCode`.
- **Timezone**: Fixed `Asia/Ho_Chi_Minh` (`UTC+7`, no DST) for business dates, age calculation, and ticket validity boundaries (`backend/src/Metro.Application/Ticketing/TicketRules.cs`, `FareRules.cs`, `ReportService.cs`). All persisted timestamps are UTC.

---

## 2. User Roles & Permissions Matrix

Defined in `backend/src/Metro.API/Program.cs` (lines 81–87) and `backend/src/Metro.API/Endpoints/AdministrationEndpoints.cs` (lines 20–25) & `backend/src/Metro.Infrastructure/Identity/AdministrationService.cs` (lines 15, 54–62).

| Role / Policy | Identity Role Name | Description | Mutually Exclusive With | Retains Passenger Access? |
| :--- | :--- | :--- | :--- | :--- |
| **Anonymous (Guest)** | *(none)* | Unauthenticated visitor | — | N/A |
| **Passenger** | `Passenger` | Default role assigned on registration | — | Yes |
| **Station Staff** | `StationStaff` | Ticket inspector & station gate support | `Admin` | Yes (BR-012: always paired with `Passenger`) |
| **Administrator** | `Admin` | Operator back-office & system administrator | `StationStaff` | Yes (BR-012: always paired with `Passenger`) |
| **StaffOrAdmin** *(policy)* | `Admin` OR `StationStaff` | Shared policy for gate operations and ticket change approval | — | — |

### Permission Matrix by Functional Area

| Functional Area | Anonymous | Passenger | StationStaff | Admin |
| :--- | :---: | :---: | :---: | :---: |
| Auth (`register`, `verify-email`, `login`, `refresh`, `logout`) | ✅ | ✅ | ✅ | ✅ |
| Public Catalog (`lines`, `stations`, `journeys`, `service-status`, `trips/{id}/load`) | ✅ | ✅ | ✅ | ✅ |
| Public Metro Map (`metro/map`, `metro/stations/*`, `metro/lines/*`) | ✅ | ✅ | ✅ | ✅ |
| Fare Quote (`GET /api/v1/fares/quote`) | ✅ *(guest quote)* | ✅ *(profile-aware)* | ✅ | ✅ |
| Own Profile & Concession Eligibility (`/me`, `/me/eligibility/*`) | ❌ | ✅ | ✅ | ✅ |
| Booking, Consent, Payment, My Tickets/Orders/Payments, Free Child Issue | ❌ | ✅ | ✅ | ✅ |
| Request Refund (`POST /refunds`), Request Ticket Change (`POST /tickets/{id}/change-requests`) | ❌ | ✅ | ✅ | ✅ |
| Gate Scans, Resolutions, Lookup, QR Support (`/api/v1/gate/*`) | ❌ | ❌ | ✅ | ✅ |
| Approve Ticket Change (`POST /ticket-change-requests/{id}/approve`) | ❌ | ❌ | ✅ | ✅ |
| Gate Escalations Queue (`GET /api/v1/gate/escalations`) | ❌ | ❌ | ❌ | ✅ |
| Approve Refund (`POST /api/v1/refunds/{id}/approve`) | ❌ | ❌ | ❌ | ✅ |
| Concession Verification Review Queue (`/api/v1/eligibility/*`) | ❌ | ❌ | ❌ | ✅ |
| Account & Passenger Administration (`/api/v1/admin/accounts/*`, `/passengers/*`, `/roles`) | ❌ | ❌ | ❌ | ✅ |
| Network, Schedules, Trips, Trainsets, Load Profiles, Notices, Map Geometry Admin | ❌ | ❌ | ❌ | ✅ |
| Products, Fare Policies, Eligibility Policies Admin | ❌ | ❌ | ❌ | ✅ |
| Service Operations (Manual ETA, Manual Load, Trip Status, Disruptions) | ❌ | ❌ | ❌ | ✅ |
| Revenue & Ticket Reports + CSV Export (`/api/v1/reports/*`) | ❌ | ❌ | ❌ | ✅ |

**Security Enforcement Notes**:
- Every authenticated JWT request is re-validated against PostgreSQL in `AccountAccess` (`backend/src/Metro.Infrastructure/Identity/AccountAccess.cs`): checks `EmailConfirmed`, `SecurityStamp`, `UserProfile.Status` (blocks `LOCKED`, `DISABLED`, `CLOSED`), and active unrevoked `AuthSession` (`session_id` claim).
- Forbidden attempts to `/api/v1/admin/*` are automatically logged to `metro.audit_logs` as `ADMIN_ACCESS_DENIED` (`backend/src/Metro.API/Middleware/AdministrationAuthorizationHandler.cs`).

---

## 3. Feature Inventory (Backend Reality Check)

| Domain | Feature | Status | Evidence / Notes |
| :--- | :--- | :---: | :--- |
| **1. Auth & Profile** | Register, Email OTP verify, Login, Refresh (rotation), Logout, `/auth/me` | **SUPPORTED** | `AuthEndpoints.cs`, `AuthService.cs` |
| | Get & Update own profile (`fullName`, `birthDate`, `locale`, `emailNotifications`, `phoneNumber`) | **SUPPORTED** | `ProfileEndpoints.cs`; email immutable; `fullName`/`birthDate` lock after verification |
| | Forgot password / Reset password / Change password / Resend OTP | **NOT SUPPORTED** | No endpoints in `AuthEndpoints.cs` or `ProfileEndpoints.cs` |
| | Bank account & Citizen ID self-edit in profile | **NOT SUPPORTED** | Returned masked (`citizenIdLast4`, `bankCode`, `bankAccountLast4`, `bankHolderName`) in `GET /me`, but `PUT /me` does not accept them |
| **2. Metro Infrastructure** | Public Lines, Stations, Optimal Journey Search (with transfers), Service Status (incidents, notices, manual ETA) | **SUPPORTED** | `CatalogEndpoints.cs`, `CatalogService.cs`, `RouteFinder.cs` |
| | VietMap-ready Metro Map contract (stations with lat/lng, lines with `#RRGGBB` color, verified GeoJSON `LineString` geometry, autocomplete) | **SUPPORTED** | `MetroMapEndpoints.cs`, `MetroMapService.cs` |
| | Public Trip Load status (`GET /api/v1/trips/{id}/load`) | **SUPPORTED** | `OperationsEndpoints.cs` |
| | Public Timetable / Planned Trips browsing for passengers | **NOT SUPPORTED** | `GET /api/v1/admin/trips` is Admin-only; passengers only see trip hints on orders/tickets (`GET /orders/{id}/suggestion`, `GET /tickets/{id}`) |
| **3. Ticketing** | Ticket products (`SINGLE_TRIP`, `DAY`, `WEEK`, `MONTH`), Fare quotes, Validity windows, QR PNG rendering | **SUPPORTED** | `FareEndpoints.cs`, `TicketEndpoints.cs`, `AdminProductEndpoints.cs`, `AdminFareEndpoints.cs` |
| | Public / Passenger Ticket Products catalog list | **NOT SUPPORTED** | Only `GET /api/v1/admin/products` exists (Admin-only). Frontend has no public API to fetch `ticketProductId`s dynamically. |
| | 3-day passes, multi-month passes, seat/capacity reservations | **NOT SUPPORTED** | Explicitly prohibited by `FareRules.cs` & `BookingRules.cs` |
| **4. Booking & Payment** | Draft order, Revise version, Confirm, Cancel (`DELETE` & `POST /cancel`), Buy-for-other Consent (`GET /consents`, `POST /consent`), Trip Suggestion | **SUPPORTED** | `BookingEndpoints.cs`, `BookingService.cs` |
| | Free Child Under 6 single-trip issuance (`POST /orders/{id}/issue-free` + auto-issue on confirm) | **SUPPORTED** | `TicketEndpoints.cs`, `BookingService.cs` |
| | MoMo Sandbox payment initiation, get payment, retry (max 3 attempts), signed webhook | **SUPPORTED** | `PaymentEndpoints.cs`, `PaymentService.cs`, `MoMoPaymentGateway.cs` |
| | My Orders history (`GET /orders`) & My Payments/Refunds history (`GET /payments`) | **SUPPORTED** | `TicketEndpoints.cs` |
| | Refund request (`POST /refunds`), get detail (`GET /refunds/{id}`), admin approve (`POST /refunds/{id}/approve`) | **PARTIAL** | No list/queue endpoint (`GET /refunds`) and no explicit reject endpoint |
| | Disruption Ticket Change request (`POST /tickets/{id}/change-requests`), get detail, staff/admin approve | **PARTIAL** | Max 1 change/ticket; no list/queue endpoint and no reject endpoint |
| **5. Ticket Usage (Gate)** | Online QR scan (`ENTRY` / `EXIT`, single or atomic guardian+child pair), Scan result recovery | **SUPPORTED** | `GateEndpoints.cs`, `GateService.cs` (online-only; no offline validation) |
| | Gate exception resolutions (`CLOSE_JOURNEY`, `SUPPLY_ENTRY_AND_EXIT`, `UNDO_SCAN`, `ESCALATE`, `CLOSE_SUPPORT`) | **SUPPORTED** | `GateEndpoints.cs`, `GateService.Changes.cs` |
| | Audited ticket lookup by ticket code or phone | **SUPPORTED** | `POST /api/v1/gate/lookup` (never reveals QR) |
| | Verified QR Support (Email OTP or Document proof → Display or Atomically Replace QR) | **SUPPORTED** | `GateEndpoints.cs`, `GateQrSupportService.cs` |
| | Passenger Journey / Tap-In-Tap-Out Usage History | **NOT SUPPORTED** | `metro.journeys` & `metro.afc_events` exist in DB, but no passenger read endpoint exists |
| **6. Special Pass (Eligibility)** | Submit `STUDENT` / `ELDERLY` eligibility request, upload up to 3 evidence files (JPG/PNG/PDF ≤ 5 MiB), replace/download evidence, view own requests | **SUPPORTED** | `ProfileEndpoints.cs` |
| | Admin review queue (`GET /eligibility`), detail, download evidence, decide (`VERIFIED`/`REJECTED`/`REVOKED`/`NEEDS_INFO`), legal evidence hold | **SUPPORTED** | `ProfileEndpoints.cs` |
| | Guardian Link registration / verification UI endpoints (for `CHILD_UNDER_6`) | **NOT SUPPORTED** | `metro.guardian_links` table exists and is enforced by Booking/Ticket/Gate, but no API endpoint creates or verifies guardian links |
| **7. Admin & Staff** | Account search, Role assignment, Lock/Unlock, Purpose-gated Passenger detail & identity update | **SUPPORTED** | `AdministrationEndpoints.cs`, `AdministrationService.cs` |
| | Network (Lines, Stations, Stops, Map Geometry & Color), Calendars, Schedules, Trips, Trainsets/Cars, Load Profiles | **SUPPORTED** | `AdminNetworkEndpoints.cs`, `AdminScheduleEndpoints.cs`, `AdminTripEndpoints.cs`, `AdminTripLoadEndpoints.cs`, `MetroMapEndpoints.cs` |
| | Products, Fare Policy Versions & Matrix Entries, Eligibility Policies (maker-checker) | **SUPPORTED** | `AdminProductEndpoints.cs`, `AdminFareEndpoints.cs`, `AdminEligibilityPolicyEndpoints.cs` |
| | Service Notices (draft/approve/publish/cancel) & Service Operations (manual ETA, manual load kg, trip status, disruptions draft/publish/resolve) | **SUPPORTED** | `AdminNoticeEndpoints.cs`, `OperationsEndpoints.cs` |
| | Revenue Report, Ticket Report, Revenue CSV Export (with audit purpose) | **SUPPORTED** | `ReportEndpoints.cs`, `ReportService.cs` |
| | Gate Escalations queue (`GET /api/v1/gate/escalations`) | **SUPPORTED** | `GateEndpoints.cs` |
| | Admin Audit Log viewer, Employee/Shift/Maintenance management, Lost & Found, Accessibility Support, Customer Support Chat | **NOT SUPPORTED** | Tables exist in `infra/database/deploy.sql`, but zero API endpoints exist |
| **8. Notifications** | Outbox persistence (`metro.notifications`) on eligibility decisions, account changes, disruptions, QR replacement | **PARTIAL** | Backend writes rows to `metro.notifications` (`IN_APP`, `EMAIL_MOCK`) and sends Gate OTP emails via `GateEmailWorker`, but **NO API endpoints** exist for users to fetch, read, or mark notifications as read |

---

## 4. Business Workflows

### 4.1 Booking → Consent → Payment → Ticket Issuance → Gate Usage

```mermaid
flowchart TD
    A["1. Select Route / Product\n(GET /lines, /stations, /journeys, /fares/quote)"] --> B["2. Create Draft Order\n(POST /api/v1/orders)"]
    B --> C{"Purchase for\nanother adult?"}
    C -- Yes --> D["Beneficiary Consent\n(GET /orders/consents -> POST /orders/{id}/consent\nACCEPT / DECLINE / WITHDRAW)"]
    D -- Declined/Withdrawn --> X1["Order Cannot Confirm\n(Revise PUT /orders/{id} or Cancel)"]
    D -- Accepted --> E["3. Confirm Order\n(POST /api/v1/orders/{id}/confirm)"]
    C -- No (Self or Child<6) --> E
    E --> F{"Is Free\nCHILD_UNDER_6?"}
    F -- Yes --> G["Auto-issue Free Ticket\n(Requires active GuardianLink +\neligible guardian ticket)\nor POST /orders/{id}/issue-free"]
    F -- No (Paid) --> H["4. Initiate MoMo Payment\n(POST /api/v1/payments\nMax 3 attempts, 5m wait)"]
    H --> I["Hosted MoMo Checkout\n(checkoutUrl)"]
    I --> J["MoMo Webhook\n(POST /api/v1/webhooks/momo)"]
    J -- Failed/Expired --> K["Retry Payment\n(POST /api/v1/payments/{id}/retry)"]
    J -- Succeeded --> L["5. Async Ticket Issuance\n(TicketIssuanceWorker -> READY)"]
    G --> L
    L --> M["6. View Ticket & QR\n(GET /tickets, /tickets/{id}, /tickets/{id}/qr)"]
    M --> N["7. Station Gate Entry & Exit\n(POST /api/v1/gate/scans\nENTRY -> IN_USE -> EXIT -> USED)"]
```

### 4.2 Ticket & Order State Lifecycle

```mermaid
stateDiagram-v2
    state "Order Status" as Ord {
        [*] --> DRAFT: POST /orders
        DRAFT --> PENDING_PAYMENT: POST /orders/{id}/confirm (Paid)
        DRAFT --> ISSUED: Confirm Free CHILD_UNDER_6
        DRAFT --> CANCELLED: DELETE or POST /cancel
        PENDING_PAYMENT --> CANCELLED: Cancel before payment starts
        PENDING_PAYMENT --> PAID: MoMo Webhook SUCCEEDED
        PAID --> PENDING_ISSUE: Issuance job queued
        PENDING_ISSUE --> ISSUED: Worker completes QR
    }
    state "Ticket Status" as Tkt {
        [*] --> ISSUED: Issued (future date)
        ISSUED --> ACTIVE: EffectiveFrom reached / QR READY
        ACTIVE --> IN_USE: Gate ENTRY (Allow)
        IN_USE --> USED: Gate EXIT (SINGLE_TRIP)
        IN_USE --> ACTIVE: Gate EXIT (DAY/WEEK/MONTH)
        ACTIVE --> EXPIRED: Now >= ExpiresAt
        ACTIVE --> REVOKED: Refund approved / Revoked
    }
```

### 4.3 Concession (Special Pass) Verification Workflow (`ProfileEndpoints.cs`)

```mermaid
stateDiagram-v2
    [*] --> PENDING: POST /api/v1/me/eligibility\n(STUDENT or ELDERLY)
    PENDING --> PENDING: POST /me/eligibility/{id}/evidence\n(1-3 files: JPG/PNG/PDF <= 5 MiB)
    PENDING --> NEEDS_INFO: Admin decides NEEDS_INFO
    NEEDS_INFO --> PENDING: Passenger uploads new/replacement evidence
    PENDING --> VERIFIED: Admin decides VERIFIED\n(Not self-review; evidence required;\nvalid <= 12 months; ELDERLY birthDate match)
    PENDING --> REJECTED: Admin decides REJECTED
    VERIFIED --> REJECTED: Admin decides REVOKED or REJECTED\n(History keeps REVOKED)
    VERIFIED --> NEEDS_INFO: Admin updates passenger name/birthDate\n(AdministrationService.UpdatePassengerAsync)
    VERIFIED --> EXPIRED: Today > ValidTo (computed / lifecycle worker)
```

### 4.4 Admin Maker-Checker Publishing Workflow

Applies to **Fare Policy Versions** (`AdminFareEndpoints.cs`), **Eligibility Policies** (`AdminEligibilityPolicyEndpoints.cs`), **Schedule Versions** (`AdminScheduleEndpoints.cs`), **Load Profiles** (`AdminTripLoadEndpoints.cs`), and **Service Notices** (`AdminNoticeEndpoints.cs`, bypassed if `emergencyTemplate = true`).

```mermaid
flowchart LR
    D["DRAFT\n(Created by Admin A)"] -- "POST .../approve\n(Must be Admin B != A)" --> A["APPROVED"]
    A -- "POST .../publish\n(No overlapping effective window)" --> P["PUBLISHED"]
    P -- "Cancel/Expire (Notices)" --> E["CANCELLED / EXPIRED"]
```

---

## 5. Complete API Contracts

All JSON payloads use camelCase (`System.Text.Json` web defaults). Unless noted, `operatorCode` is an optional query parameter.

### 5.1 Authentication (`/api/v1/auth`) — `backend/src/Metro.API/Endpoints/AuthEndpoints.cs`

| Method | Path | Auth | Request Body | Response | Key Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register` | Public | `RegisterRequest`: `email`, `password`, `fullName`, `birthDate` (`YYYY-MM-DD`) | `201` `RegisterResult`: `userId`, `devVerificationCode?` (dev/test only) | `400` `EMAIL_ALREADY_EXISTS`, `WEAK_PASSWORD`, validation |
| `POST` | `/api/v1/auth/verify-email` | Public | `VerifyEmailRequest`: `email`, `code` (6 chars) | `204 No Content` | `400` `INVALID_VERIFICATION_CODE` (5 min TTL, max 5 tries), `404` `USER_NOT_FOUND`, `409` `VERIFICATION_STATE_CONFLICT` |
| `POST` | `/api/v1/auth/login` | Public | `LoginRequest`: `email`, `password` | `200` `TokenResult`: `accessToken`, `refreshToken`, `expiresAt` | `401` `INVALID_CREDENTIALS`, `403` `EMAIL_NOT_VERIFIED`, `ACCOUNT_LOCKED` |
| `POST` | `/api/v1/auth/refresh` | Public | `RefreshRequest`: `refreshToken` | `200` `TokenResult` (rotates refresh token; access 15m, refresh 7d) | `400` validation, `401` `INVALID_REFRESH_TOKEN`, `403` `ACCOUNT_LOCKED` |
| `POST` | `/api/v1/auth/logout` | Public | `LogoutRequest`: `refreshToken` | `204 No Content` (idempotent) | — |
| `GET` | `/api/v1/auth/me` | Authenticated | — | `200` `MeResult`: `userId`, `email`, `fullName`, `roles[]`, `profileStatus` | `401` `UNAUTHENTICATED`, `404` `USER_NOT_FOUND` |

### 5.2 Profile & Concession Eligibility (`/api/v1/me`, `/api/v1/eligibility`) — `backend/src/Metro.API/Endpoints/ProfileEndpoints.cs`

| Method | Path | Auth | Params / Body | Response | Key Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/me` | Authenticated | — | `200` `ProfileResponse`: `fullName`, `birthDate`, `locale`, `emailNotifications`, `citizenIdLast4?`, `bankCode?`, `bankAccountLast4?`, `bankHolderName?`, `status`, `updatedAt`, `email?`, `phoneNumber?`, `identityFieldsLocked` | `404` `PROFILE_RESOURCE_NOT_FOUND` |
| `PUT` | `/api/v1/me` | Authenticated | `ProfileUpdateRequest`: `fullName?`, `locale?`, `emailNotifications`, `birthDate?`, `phoneNumber?`, `email?` | `200` `ProfileResponse` | `400` `INVALID_PROFILE`, `EMAIL_IMMUTABLE`, `409` `IDENTITY_FIELDS_LOCKED` |
| `GET` | `/api/v1/me/eligibility` | Authenticated | — | `200` `EvidenceResponse[]` | — |
| `GET` | `/api/v1/me/eligibility/{id:guid}` | Authenticated | — | `200` `EvidenceResponse`: `id`, `category`, `status`, `validFrom?`, `validTo?`, `fileName?`, `contentType?`, `size?`, `decisionReason?`, `decidedAt?`, `createdAt`, `updatedAt`, `userId`, `attachments[]` (`id`, `fileName`, `contentType`, `size`, `uploadedAt`, `purgedAt?`, `replacedAt?`), `decisions[]` (`id`, `status`, `reason`, `actorUserId?`, `occurredAt`, `validFrom?`, `validTo?`) | `404` `PROFILE_RESOURCE_NOT_FOUND` |
| `POST` | `/api/v1/me/eligibility` | Authenticated | `EligibilityRequest`: `category` (`STUDENT`/`ELDERLY`), `validFrom?`, `validTo?` | `201` `EvidenceResponse` | `400` `INVALID_ELIGIBILITY`, `409` `ELIGIBILITY_ALREADY_PENDING` |
| `POST` | `/api/v1/me/eligibility/{id:guid}/evidence` | Authenticated | Query: `replaceEvidenceId?`; Body: `multipart/form-data` (1–3 files, JPG/PNG/PDF ≤ 5 MiB) | `200` `EvidenceResponse` (reopens `NEEDS_INFO` → `PENDING`) | `400` `MULTIPART_REQUIRED`, `INVALID_EVIDENCE_FILE`, `FILE_CONTENT_MISMATCH`, `INVALID_FILE_NAME`, `INVALID_EVIDENCE_REPLACEMENT`, `409` `EVIDENCE_REQUEST_CLOSED`, `TOO_MANY_EVIDENCE_FILES`, `413` `EVIDENCE_TOO_LARGE` |
| `GET` | `/api/v1/me/eligibility/{id:guid}/evidence` | Authenticated | Query: `evidenceId?` | `200` binary file stream | `404` `PROFILE_RESOURCE_NOT_FOUND` |
| `GET` | `/api/v1/eligibility` | `Admin` | Query: `status?`, `page?` (1), `pageSize?` (20, max 100) | `200` `{ total, page, pageSize, items: EvidenceResponse[] }` | `400` `INVALID_REVIEW_FILTER` |
| `GET` | `/api/v1/eligibility/{id:guid}` | `Admin` | — | `200` `EvidenceResponse` | `404` |
| `GET` | `/api/v1/eligibility/{id:guid}/evidence` | `Admin` | Query: `evidenceId?` | `200` binary file stream (audited) | `404` |
| `POST` | `/api/v1/eligibility/{id:guid}/decision` | `Admin` | `DecisionRequest`: `decision` (`VERIFIED`/`REJECTED`/`REVOKED`/`NEEDS_INFO`), `reason` (≤1000), `validFrom?`, `validTo?`, `documentBirthDate?` | `200` `EvidenceResponse` | `400` `INVALID_DECISION`, `INVALID_ELIGIBILITY_VALIDITY`, `BIRTH_DATE_MISMATCH`, `409` `INVALID_ELIGIBILITY_TRANSITION`, `SELF_REVIEW_NOT_ALLOWED`, `EVIDENCE_REQUIRED` |
| `PUT` | `/api/v1/eligibility/{id:guid}/hold` | `Admin` | `EvidenceHoldRequest`: `hold` (bool), `reason` (≤1000) | `200` `{ id, evidenceHold }` | `400` `REASON_REQUIRED`, `404` |

### 5.3 Public Catalog, Fare Quote & Metro Map — `CatalogEndpoints.cs`, `FareEndpoints.cs`, `MetroMapEndpoints.cs`, `OperationsEndpoints.cs`

| Method | Path | Auth | Params / Body | Response | Key Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/lines` | Public | Query: `status?`, `operatorCode?` | `200` `LineCatalogResponse`: `operatorCode`, `dataAsOf`, `lines[]` (`id`, `code`, `name`, `status`, `openedOn?`, `stationCount`, `updatedAt`, `stops[]`) | `400` `INVALID_STATUS`, `404` `OPERATOR_NOT_FOUND` |
| `GET` | `/api/v1/stations` | Public | Query: `lineId?`, `status?`, `search?`, `operatorCode?` | `200` `StationCatalogResponse`: `operatorCode`, `dataAsOf`, `stations[]` (`id`, `code`, `name`, `stationType`, `status`, `latitude?`, `longitude?`, `minTransferSeconds`, `isInterchange`, `lines[]`) | `400` `INVALID_STATUS`, `404` `LINE_NOT_FOUND` |
| `GET` | `/api/v1/journeys` | Public | Query: `originStationId`, `destinationStationId`, `operatorCode?` | `200` `JourneySearchResponse`: `operatorCode`, `origin`, `destination`, `dataAsOf`, `options[]` (`optionIndex`, `segmentCount`, `transferCount`, `estimatedDurationSeconds`, `estimatedDurationMinutes`, `totalDistanceMeters`, `legs[]`, `transfers[]`) | `400` `INVALID_JOURNEY_QUERY`, `SAME_STATION`, `404` `STATION_NOT_FOUND`, `422` `PATH_UNAVAILABLE` |
| `GET` | `/api/v1/service-status` | Public | Query: `lineId?`, `stationId?`, `operatorCode?` | `200` `ServiceStatusResponse`: `operatorCode`, `overallStatus` (`NORMAL`/`DEGRADED`/`DISRUPTED`), `dataAsOf`, `etaAvailable`, `lines[]`, `stations[]`, `activeIncidents[]`, `notices[]`, `etaUpdates[]` | `404` `LINE_NOT_FOUND`, `STATION_NOT_FOUND` |
| `GET` | `/api/v1/trips/{id:guid}/load` | Public | Query: `operatorCode` (required) | `200` `TripLoadResponse`: `plannedTripId`, `tripCode`, `serviceDate`, `boardingStatus`, `observedLoadKg?`, `observedAt?`, `maxLoadKg?`, `loadStatus` (`AVAILABLE`/`FULL`/`NO_DATA`/`NO_LIMIT`), `recordedAt?`, `source` (`MANUAL`), `entryLoadAllowed`, `holdsCapacity` (`false`) | `400`, `404` |
| `GET` | `/api/v1/fares/quote` | Public *(opt. JWT)* | Query: `ticketProductId?`, `productCode?`, `originStationId?`, `destinationStationId?`, `travelDate?`, `eligibilityGroup?`, `paymentChannel?`, `birthDate?`, `farePolicyVersionId?`, `scopeKey?`, `operatorCode?` | `200` `FareQuoteResponse`: `operatorCode`, `quotedAtUtc`, `isReferenceQuote`, `farePolicy`, `product`, `journey?`, `baseAmountMinor`, `discountAmountMinor`, `totalAmountMinor`, `currency` (`VND`), `requestedEligibilityGroup`, `appliedEligibilityGroup`, `matchedMatrixEntryId?`, `appliedEligibilityPolicyId?`, `pricingSource`, `ageReferenceDate`, `isFreeTicket`, `fallbackToOrdinary`, `verificationRequired`, `eligibilityNote?` | `400` `PRODUCT_REQUIRED`, `JOURNEY_REQUIRED_FOR_SINGLE_TRIP`, `SAME_STATION`, `INVALID_TRAVEL_DATE`, `404` `PRODUCT_NOT_FOUND`, `FARE_POLICY_NOT_FOUND`, `FARE_NOT_FOUND`, `422` `PRODUCT_NOT_ACTIVE`, `PATH_UNAVAILABLE`, `CHILD_SINGLE_TRIP_ONLY`, `FARE_NOT_SELLABLE`, `FARE_OUT_OF_PAYMENT_RANGE` |
| `GET` | `/api/v1/metro/map` | Public | Query: `operatorCode?` | `200` `MetroMapResponse`: `operatorCode`, `dataAsOf`, `stations[]`, `lines[]` (with `color`, `hasGeometry`), `geometries[]` (GeoJSON `LineString` `[lng, lat][]`), `stationsWithoutCoordinates` | `404` |
| `GET` | `/api/v1/metro/stations/search` | Public | Query: `q?` (≤80), `lineId?`, `operatorCode?` | `200` `MetroStationSearchResponse`: `query`, `total`, `items[]` (max 50) | `400` `INVALID_SEARCH_QUERY` |
| `GET` | `/api/v1/metro/stations/{stationId:guid}` | Public | Query: `operatorCode?` | `200` `MetroMapStation` | `400`, `404` `STATION_NOT_FOUND` |
| `GET` | `/api/v1/metro/lines/{lineId:guid}` | Public | Query: `operatorCode?` | `200` `MetroLineDetailResponse`: `line`, `geometries[]` | `404` `LINE_NOT_FOUND` |
| `GET` | `/api/v1/metro/lines/{lineId:guid}/stations` | Public | Query: `operatorCode?` | `200` `MetroLineStationsResponse`: `lineId`, `lineCode`, `lineName`, `stations[]` | `404` `LINE_NOT_FOUND` |

### 5.4 Booking, Consent, Payments, Refunds, Tickets & Ticket Changes

**Booking (`/api/v1/orders`)** — `backend/src/Metro.API/Endpoints/BookingEndpoints.cs` (All require Auth; mutations require `Idempotency-Key` header 8–120 ASCII chars):

| Method | Path | Params / Body | Response | Key Errors |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/orders` | Query: `operatorCode` (req); Body: `BookingSelection` (`ticketProductId`, `beneficiaryUserId?`, `serviceDate?`, `originStationId?`, `destinationStationId?`, `journeyOptionIndex?`, `eligibilityGroup="ORDINARY"`, `beneficiaryEmail?`) | `201` `BookingResponse`: `id`, `orderCode`, `orderVersion`, `status`, `ticketProductId`, `serviceDate?`, `originStationId?`, `destinationStationId?`, `purchaseForOther`, `isBuyer`, `totalMinor`, `subtotalMinor`, `discountMinor`, `currency`, `farePolicyVersionId`, `paymentStartDeadline`, `consentId?`, `consentStatus?`, `consentExpiresAt?`, `requestedEligibilityGroup`, `appliedEligibilityGroup`, `fallbackToOrdinary`, `ageReferenceDate?`, `isFreeChild`, `buyerName?`, `beneficiaryName?` | `400` `IDEMPOTENCY_KEY_REQUIRED`, `PERIOD_PASS_HAS_NO_ROUTE_OR_DATE`, `INVALID_BOOKING_ROUTE`, `403` `BOOKING_ACCOUNT_INELIGIBLE`, `404` `BOOKING_OPERATOR_NOT_FOUND`, `BOOKING_PRODUCT_NOT_FOUND`, `409` `BOOKING_EXPIRED`, `422` `TRAVEL_DATE_OUT_OF_RANGE`, `CHILD_REQUIRES_FREE_SINGLE`, `BOOKING_FARE_UNAVAILABLE` |
| `GET` | `/api/v1/orders/{id:guid}` | — | `200` `BookingResponse` | `403` `BOOKING_FORBIDDEN`, `404` |
| `PUT` | `/api/v1/orders/{id:guid}` | `ReviseBookingRequest`: `orderVersion`, `selection` (`BookingSelection`) | `200` `BookingResponse` (increments `orderVersion`, withdraws prior consent) | `403`, `404`, `409`, `422` |
| `POST` | `/api/v1/orders/{id:guid}/confirm` | `ConfirmBookingRequest`: `orderVersion`, `expectedTotalMinor` | `200` `BookingResponse` (transitions to `PENDING_PAYMENT`, or auto-issues `CHILD_UNDER_6`) | `409` `CHECKOUT_PRICE_CHANGED`, `BOOKING_GUARDIAN_TICKET_REQUIRED` |
| `GET` | `/api/v1/orders/consents` | Query: `page?` (1..1000, size 20) | `200` `Guid[]` (order IDs with pending consent for caller) | `400` `INVALID_PAGE` |
| `POST` | `/api/v1/orders/{id:guid}/consent` | `BookingConsentRequest`: `orderVersion`, `consentId`, `decision` (`ACCEPT`/`DECLINE`/`WITHDRAW`) | `200` `BookingResponse` | `400` `INVALID_CONSENT_DECISION`, `403` `CONSENT_FORBIDDEN`, `409` `CONSENT_NOT_CURRENT` |
| `DELETE` | `/api/v1/orders/{id:guid}` | Query: `orderVersion` (int) | `200` `BookingResponse` | `403`, `404`, `409` |
| `POST` | `/api/v1/orders/{id:guid}/cancel` | `CancelOrderRequest?`: `orderVersion?`, `reason?` | `200` `BookingResponse` | `400`, `403`, `404`, `409` |
| `GET` | `/api/v1/orders/{id:guid}/suggestion` | — | `200` `TripSuggestionResponse`: `orderVersion`, `status` (`SUGGESTED`/`NO_TRIP`/`PENDING`/`NOT_AVAILABLE`/`NOT_APPLICABLE`), `plannedTripId?`, `lineId?`, `direction?`, `departureAt?`, `reason?`, `source?`, `computedAt?`, `holdsCapacity` (`false`), `notice` (`"Gợi ý chuyến — không giữ chỗ"`) | `403`, `404` |

**Payments (`/api/v1/payments`, `/api/v1/webhooks/momo`)** — `backend/src/Metro.API/Endpoints/PaymentEndpoints.cs`:

| Method | Path | Auth | Params / Body | Response | Key Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/payments` | Authenticated | `CreatePaymentRequest`: `orderId`, `idempotencyKey?` (req for booking orders, ≤120), `orderVersion?` | `201` `PaymentResponse`: `id`, `orderId`, `paymentCode`, `provider` (`MOMO_TEST`), `status`, `amountMinor`, `currency`, `providerPaymentReference?`, `idempotencyKey`, `initiatedAt`, `checkoutUrl?`, `attemptNumber?`, `waitExpiresAt?` (+5 min) | `400` `PAYMENT_IDEMPOTENCY_KEY_REQUIRED`, `404` `ORDER_NOT_FOUND`, `409` `ORDER_VERSION_CONFLICT`, `FREE_ORDER_HAS_NO_PAYMENT`, `PAYMENT_ATTEMPT_LIMIT` (max 3), `503` `PAYMENT_OUTCOME_UNKNOWN` |
| `GET` | `/api/v1/payments/{id:guid}` | Authenticated | — | `200` `PaymentResponse` | `404` `PAYMENT_NOT_FOUND` |
| `POST` | `/api/v1/payments/{id:guid}/retry` | Authenticated | — | `200` `RetryPaymentResult`: `payment`, `retried` | `409` `BOOKING_RETRY_REQUIRES_RECONCILIATION`, `PAYMENT_RETRY_NOT_ALLOWED` |
| `POST` | `/api/v1/webhooks/momo` | Public (HMAC) | Header `X-MoMo-Signature` (or `?signature=`), raw JSON (`eventId`, `idempotencyKey`, `paymentId`, `amount`, `currency`) | `200` `{ resultCode: 0, message: "Success", issuedTickets }` | `400` `INVALID_WEBHOOK_PAYLOAD`, `401` `INVALID_WEBHOOK_SIGNATURE`, `404` `PAYMENT_NOT_FOUND` |

**Tickets & History** — `backend/src/Metro.API/Endpoints/TicketEndpoints.cs` (All require Auth):

| Method | Path | Params / Body | Response | Key Errors |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/tickets` | Query: `operatorCode?`, `page?` (1), `pageSize?` (20, max 100) | `200` `TicketPage<TicketView>`: `items[]` (`id`, `code`, `productType`, `status`, `issuanceStatus`, `effectiveFrom?`, `endExclusive?`, `serviceDate?`, `originStationId?`, `destinationStationId?`, `qrAvailable`, `eligibilityGroup?`), `page`, `pageSize`, `total` | `400` `INVALID_PAGINATION`, `404` `OPERATOR_NOT_FOUND` |
| `GET` | `/api/v1/tickets/{id:guid}` | Query: `operatorCode?` | `200` `TicketDetail`: `ticket` (`TicketView`), `tripSuggestions[]` (`plannedTripId?`, `departureAt?`, `status`, `updatedAt`, `isReservation=false`) | `404` `TICKET_NOT_FOUND` |
| `GET` | `/api/v1/tickets/{id:guid}/qr` | Query: `operatorCode?` | `200` `image/png` (`Cache-Control: no-store, private`) | `404` `TICKET_NOT_FOUND`, `409` `QR_NOT_AVAILABLE`, `503` `QR_INTEGRITY_ERROR` |
| `GET` | `/api/v1/orders` | Query: `operatorCode?`, `page?`, `pageSize?`, `fromDate?`, `toDate?` (default last 30 days) | `200` `TicketPage<OrderHistoryItem>`: `id`, `code`, `version`, `status`, `totalMinor`, `currency`, `createdAt`, `paidAt?`, `freeConfirmedAt?`, `issuedAt?`, `beneficiaryName?`, `productType`, `versions[]` | `400` `INVALID_HISTORY_RANGE` |
| `GET` | `/api/v1/payments` | Query: `operatorCode?`, `page?`, `pageSize?`, `fromDate?`, `toDate?` | `200` `TicketPage<PaymentHistoryItem>`: `id`, `orderId`, `orderVersion?`, `code`, `amountMinor`, `currency`, `status`, `reconciliationStatus`, `initiatedAt`, `succeededAt?`, `refunds[]` (`id`, `amountMinor`, `status`) | `400` `INVALID_HISTORY_RANGE` |
| `POST` | `/api/v1/orders/{id:guid}/issue-free` | Header `Idempotency-Key`; Query `operatorCode?`; Body: `FreeIssueRequest` (`orderVersion`) | `200` (if `ISSUED`) or `202` `FreeIssueResult`: `orderId`, `orderVersion`, `status`, `ticketIds[]` | `400` `IDEMPOTENCY_KEY_REQUIRED`, `403` `ISSUE_FORBIDDEN`, `409` `ORDER_VERSION_CONFLICT`, `IDEMPOTENCY_CONFLICT` |

**Refunds & Ticket Changes** — `RefundEndpoints.cs`, `TicketChangeEndpoints.cs` (Mutations require `Idempotency-Key` header):

| Method | Path | Auth | Body / Query | Response | Key Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/refunds` | Authenticated | Query `operatorCode?`; `CreateRefundRequest`: `paymentId`, `ticketId`, `reasonType` (`SERVICE_DISRUPTION`/`SYSTEM_ERROR`/`OVERPAYMENT`/`OTHER`), `requestedAmountMinor`, `reason?`, `incidentId?` | `201` `RefundResponse`: `id`, `operatorId`, `requestCode`, `ticketId`, `paymentId`, `reasonType`, `requestedAmountMinor`, `approvedAmountMinor?`, `status`, `submittedByUserId?`, `approvedByUserId?`, `approvedAt?`, `decisionReason?`, `createdAt`, `updatedAt`, `transactionId?`, `transactionStatus?` | `400` `INVALID_REFUND_REASON_TYPE`, `INVALID_REFUND_AMOUNT`, `TICKET_ORDER_MISMATCH`, `404`, `409` `PAYMENT_NOT_REFUNDABLE`, `REFUND_AMOUNT_EXCEEDS_REMAINING`, `ACTIVE_REFUND_EXISTS` |
| `POST` | `/api/v1/refunds/{id:guid}/approve` | `Admin` | Query `operatorCode?`; `ApproveRefundRequest`: `approvedAmountMinor?`, `decisionReason` (req) | `200` `RefundResponse` (completes refund, updates payment status, revokes unused ticket) | `400` `DECISION_REASON_REQUIRED`, `APPROVED_AMOUNT_EXCEEDS_REQUESTED`, `409` `REFUND_NOT_APPROVABLE` |
| `GET` | `/api/v1/refunds/{id:guid}` | Authenticated | Query `operatorCode?` | `200` `RefundResponse` | `404` `REFUND_REQUEST_NOT_FOUND` |
| `POST` | `/api/v1/tickets/{id:guid}/change-requests` | Authenticated | Query `operatorCode?`; `CreateTicketChangeRequest`: `requestedServiceDate`, `newOriginStationId?`, `newDestinationStationId?`, `newPlannedTripId?`, `reasonType="SERVICE_DISRUPTION"`, `incidentId?`, `decisionReason?` | `201` `TicketChangeResponse` (max 1 change/ticket; same fare required on route change; no overlapping ticket validity) | `400` `SERVICE_DATE_IN_PAST`, `SAME_STATION_NOT_ALLOWED`, `409` `TICKET_CHANGE_LIMIT_REACHED`, `TICKET_ALREADY_USED`, `ACTIVE_CHANGE_REQUEST_EXISTS`, `ROUTE_FARE_MISMATCH`, `OVERLAPPING_VALIDITY_CONFLICT` |
| `POST` | `/api/v1/ticket-change-requests/{id:guid}/approve` | `StaffOrAdmin` | Query `operatorCode?`; `ApproveTicketChangeRequest`: `decisionReason?` | `200` `TicketChangeResponse` (applies change, revokes old QR, generates new QR if serviceDate == today) | `404`, `409` `CHANGE_REQUEST_NOT_APPROVABLE`, `TICKET_CHANGE_LIMIT_REACHED` |
| `GET` | `/api/v1/ticket-change-requests/{id:guid}` | Authenticated | Query `operatorCode?` | `200` `TicketChangeResponse` | `404` `CHANGE_REQUEST_NOT_FOUND` |

### 5.5 Gate Validation & QR Support (`/api/v1/gate`) — `backend/src/Metro.API/Endpoints/GateEndpoints.cs`

Requires `StationStaff` or `Admin` (except `/escalations` which is `Admin` only). All endpoints require `operatorCode` query param. Write endpoints require `Idempotency-Key` header **equal to `requestId` GUID (format `"D"`)**.

| Method | Path | Auth | Request | Response | Key Decisions / Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/gate/scans` | `StaffOrAdmin` | `GateScanRequest`: `requestId`, `action` (`ENTRY`/`EXIT`), `stationId`, `plannedTripId?` (req for `ENTRY`), `direction?` (`0`/`1`, req for `ENTRY`), `qrTokens[]` (1–2 tokens, ≤512 chars), `deviceCode` (≤80), `pairPresentConfirmed=false` | `200` or `202` (`Pending`) `GateResult`: `requestId`, `decision` (`Allow`/`Deny`/`Pending`), `reasonCode`, `processedAt?`, `passages[]` (`ticketId`, `journeyId?`, `eventId`) | Reason codes: `PASSAGE_RECORDED`, `QR_INVALID`, `QR_REVOKED`, `GUARDIAN_PAIR_REQUIRED`, `GUARDIAN_PAIR_MISMATCH`, `GUARDIAN_LINK_INVALID`, `TICKET_NOT_VALID_FOR_ENTRY`, `PASSENGER_NOT_ACTIVE`, `WRONG_ENTRY_STATION_OR_DAY`, `TRIP_NOT_BOARDING_AT_STATION`, `TRIP_ALREADY_LEFT_STATION`, `WRONG_ENTRY_DIRECTION_OR_ROUTE`, `LOAD_NO_DATA`, `LOAD_NO_LIMIT`, `LOAD_FULL`, `JOURNEY_ALREADY_OPEN`, `MISSING_ENTRY_OR_NEEDS_SUPPORT`, `EXIT_REQUIRES_VERIFICATION`, `GATE_RESULT_UNCONFIRMED` |
| `GET` | `/api/v1/gate/scans/{requestId:guid}` | `StaffOrAdmin` | — | `200` or `202` `GateResult` (recover acknowledged result) | `400`, `403` `GATE_REQUEST_FORBIDDEN` |
| `POST` | `/api/v1/gate/resolutions` | `StaffOrAdmin` | `GateResolutionRequest`: `requestId`, `sourceRequestId`, `action` (`CLOSE_JOURNEY`/`SUPPLY_ENTRY_AND_EXIT`/`UNDO_SCAN`/`ESCALATE`/`CLOSE_SUPPORT`), `stationId`, `reason` (≤1000), `evidenceReference` (≤1000), `identityVerified`, `pairPresentConfirmed=false`, `passengerHasNotTravelled=false`, `provenEnteredAt?`, `entryStationId?`, `entryPlannedTripId?`, `entryDirection?` | `200` or `202` `GateResult` | `400` `GATE_IDENTITY_VERIFICATION_REQUIRED`, `GATE_UNDO_REQUIRES_UNUSED_PASSAGE`, `GATE_ENTRY_EVIDENCE_REQUIRED` |
| `POST` | `/api/v1/gate/lookup` | `StaffOrAdmin` | `GateLookupRequest`: `ticketCode` (XOR `phone`), `reason` (≤1000), `phone?` (9–10 national digits) | `200` `GateTicketLookup`: `ticketId`, `ticketCode`, `status`, `productType`, `effectiveFrom?`, `expiresAt?`, `originStationId?`, `destinationStationId?`, `openJourneyId?`, `pairedJourneyId?`, `passengerName?` | `400` `INVALID_GATE_LOOKUP`, `404` |
| `GET` | `/api/v1/gate/escalations` | `Admin` | Query: `operatorCode`, `page?` (1), `status?` (`OPEN`) | `200` `GateEscalationPage`: `items[]` (`requestId`, `sourceRequestId`, `actorUserId`, `createdAt`, `reason`, `evidenceReference`, `status`), `page`, `pageSize`, `total` | `400`, `403` |
| `POST` | `/api/v1/gate/tickets/{ticketId:guid}/qr-challenges` | `StaffOrAdmin` | `GateQrChallengeRequest`: `requestId`, `operationId`, `action` (`DISPLAY`/`REPLACE`), `fullName`, `birthDate`, `reason` | `202` `GateQrReceipt`: `requestId`, `operationId`, `ticketId`, `status` (`QUEUED`/`Pending`), `code`, `challengeId?`, `expiresAt?`, `deliveryStatus?` | `400` `QR_IDENTITY_MISMATCH`, `409` `QR_ACCOUNT_EMAIL_REQUIRED`, `429` `EMAIL_CODE_RATE_LIMIT` |
| `POST` | `/api/v1/gate/tickets/{ticketId:guid}/qr-support` | `StaffOrAdmin` | `GateQrAccessRequest`: `requestId`, `operationId`, `action` (`DISPLAY`/`REPLACE`), `fullName`, `birthDate`, `reason`, `verificationMethod` (`EMAIL`/`DOCUMENT`), `challengeId?`, `emailCode?` (6 digits), `noEmailAccess`, `documentMatchesProfile`, `evidenceReference?` | `200` or `202` `GateQrReceipt` (`status="READY"`, `code="QR_VERIFIED"` or `"QR_REPLACED"`) | `400` `INVALID_QR_EMAIL_PROOF`, `QR_DOCUMENT_EVIDENCE_REQUIRED`, `INVALID_QR_EMAIL_CODE`, `409` `QR_OPERATION_ALREADY_COMPLETED` |
| `GET` | `/api/v1/gate/qr-requests/{requestId:guid}` | `StaffOrAdmin` | — | `200` or `202` `GateQrReceipt` (same staff session only) | `403` `QR_SUPPORT_FORBIDDEN`, `404` |
| `GET` | `/api/v1/gate/qr-requests/{requestId:guid}/image` | `StaffOrAdmin` | — | `200` `image/png` (`Cache-Control: no-store, private`) | `403`, `404`, `409` |

### 5.6 Administration Endpoints (`Admin` Only)

All admin endpoints require `Admin` role and return `Cache-Control: no-store`. Write endpoints marked `[Idem]` support/require `Idempotency-Key`.

#### Accounts & Passengers (`/api/v1/admin`) — `AdministrationEndpoints.cs`
- `GET /api/v1/admin/accounts` — Query: `search?` (≤200), `role?`, `status?`, `page=1`, `pageSize=20` (≤100) → `AccountPage` (`items[]`: `userId`, `email`, `fullName`, `status`, `roles[]`, `total`, `page`, `pageSize`).
- `GET /api/v1/admin/roles` → `AdministrationRole[]` (`code`, `name`, `permissions[]`).
- `PUT /api/v1/admin/accounts/{userId}/roles` — `AccountRolesRequest` (`roles[]`, `reason` ≤1000) → `204` (revokes target sessions; blocks removing last active Admin `409 LAST_ACTIVE_ADMIN`; rejects unknown JSON fields).
- `PUT /api/v1/admin/accounts/{userId}/status` — `AccountStatusRequest` (`status`: `ACTIVE`/`LOCKED`, `reason`) → `204` (blocks locking last active Admin).
- `GET /api/v1/admin/passengers/{userId}` — Query: `purpose` (**required**: `SUPPORT_CASE` | `ELIGIBILITY_REVIEW` | `ACCOUNT_MAINTENANCE`) → `PassengerDetails` (masked phone/citizenId/bankAccount + `eligibility[]`).
- `PUT /api/v1/admin/passengers/{userId}` — `PassengerUpdateRequest` (`fullName`, `birthDate`, `reason`) → `204` (clears `citizenIdVerifiedAt` and demotes `VERIFIED` eligibility to `NEEDS_INFO`).

#### Products, Fares & Eligibility Policies — `AdminProductEndpoints.cs`, `AdminFareEndpoints.cs`, `AdminEligibilityPolicyEndpoints.cs`
- `GET /api/v1/admin/products` (`?status=`) → `AdminTicketProductResponse[]`
- `POST /api/v1/admin/products` `[Idem]` — `CreateTicketProductRequest` → `201 AdminTicketProductResponse`
- `PUT /api/v1/admin/products/{id:guid}` `[Idem]` — `UpdateTicketProductRequest` → `200 AdminTicketProductResponse` (no hard delete)
- `GET /api/v1/admin/fares` (`?status=&scopeKey=`) → `AdminFarePolicyVersionResponse[]`
- `GET /api/v1/admin/fares/{id:guid}` → `AdminFarePolicyVersionResponse` (with `entries[]`)
- `POST /api/v1/admin/fares` `[Idem]` — `CreateFarePolicyVersionRequest` → `201`
- `POST /api/v1/admin/fares/{id:guid}/entries` `[Idem]` — `UpsertFareMatrixEntryRequest` → `201 AdminFareMatrixEntryResponse`
- `DELETE /api/v1/admin/fares/{id:guid}/entries/{entryId:guid}` `[Idem]` (`?reason=`) → `204` (DRAFT only)
- `POST /api/v1/admin/fares/{id:guid}/approve` `[Idem]` — `FarePolicyDecisionRequest` → `200` (maker-checker, ≥1 entry)
- `POST /api/v1/admin/fares/{id:guid}/publish` `[Idem]` — `FarePolicyDecisionRequest` → `200` (`409` on overlapping window)
- `GET /api/v1/admin/eligibility-policies` (`?status=`) → `AdminEligibilityPolicyResponse[]`
- `POST /api/v1/admin/eligibility-policies` `[Idem]` — `CreateEligibilityPolicyRequest` → `201` (`STUDENT`/`ELDERLY`/`CHILD_UNDER_6`)
- `POST /api/v1/admin/eligibility-policies/{id:guid}/approve` `[Idem]` — `FarePolicyDecisionRequest` → `200` (maker-checker)
- `POST /api/v1/admin/eligibility-policies/{id:guid}/publish` `[Idem]` — `FarePolicyDecisionRequest` → `200`

#### Network, Map Geometry, Schedules, Trips, Trainsets & Notices — `AdminNetworkEndpoints.cs`, `MetroMapEndpoints.cs`, `AdminScheduleEndpoints.cs`, `AdminTripEndpoints.cs`, `AdminTripLoadEndpoints.cs`, `AdminNoticeEndpoints.cs`
- **Lines**: `GET /api/v1/admin/lines` (`?status=`), `GET /api/v1/admin/lines/{id}`, `POST /api/v1/admin/lines` `[Idem]`, `PUT /api/v1/admin/lines/{id}` `[Idem]`, `DELETE /api/v1/admin/lines/{id}` `[Idem]` (`PLANNED` & unreferenced only), `PUT /api/v1/admin/lines/{id}/stations` `[Idem]` (`direction`, `stops[]`).
- **Map Admin**: `PUT /api/v1/admin/metro/lines/{lineId}/geometry` `[Idem]` (`direction`, GeoJSON `LineString`, `source`: `VERIFIED_IMPORT`/`MANUAL_VALIDATED`, `notes?`, `reason`), `PUT /api/v1/admin/metro/lines/{lineId}/color` `[Idem]` (`color`: `#RRGGBB`, `reason`).
- **Stations**: `GET /api/v1/admin/stations` (`?status=&search=`), `GET /api/v1/admin/stations/{id}`, `POST /api/v1/admin/stations` `[Idem]`, `PUT /api/v1/admin/stations/{id}` `[Idem]`, `DELETE /api/v1/admin/stations/{id}` `[Idem]` (`PLANNED` & unreferenced only).
- **Schedules**: `GET /api/v1/admin/schedules/calendars`, `POST /api/v1/admin/schedules/calendars` `[Idem]`, `GET /api/v1/admin/schedules` (`?lineId=&status=`), `GET /api/v1/admin/schedules/{id}`, `POST /api/v1/admin/schedules` `[Idem]`, `POST /api/v1/admin/schedules/{id}/approve` `[Idem]`, `POST /api/v1/admin/schedules/{id}/publish` `[Idem]`.
- **Trips**: `GET /api/v1/admin/trips` (`?lineId=&serviceDate=&status=&scheduleVersionId=`), `GET /api/v1/admin/trips/{id}`, `POST /api/v1/admin/trips` `[Idem]`, `PUT /api/v1/admin/trips/{id}` `[Idem]`, `POST /api/v1/admin/trips/{id}/allocations` `[Idem]`.
- **Trainsets & Load**: `GET/POST /api/v1/admin/trip-load/trainsets` `[Idem]`, `PUT /api/v1/admin/trip-load/trainsets/{id}` `[Idem]`, `GET/POST /api/v1/admin/trip-load/profiles` `[Idem]`, `POST /api/v1/admin/trip-load/profiles/{id}/approve` `[Idem]`, `POST /api/v1/admin/trip-load/profiles/{id}/publish` `[Idem]`, `GET /api/v1/admin/trip-load` (`?tripId=&lineId=&serviceDate=`), `POST /api/v1/admin/trip-load/observations` `[Idem]`, `POST /api/v1/admin/trip-load/eta` `[Idem]`.
- **Service Notices**: `GET /api/v1/admin/notices` (`?status=&audience=&activeOnly=`), `GET /api/v1/admin/notices/{id}`, `POST /api/v1/admin/notices` `[Idem]`, `PUT /api/v1/admin/notices/{id}` `[Idem]`, `POST /api/v1/admin/notices/{id}/approve` `[Idem]`, `POST /api/v1/admin/notices/{id}/publish` `[Idem]`, `POST /api/v1/admin/notices/{id}/cancel` `[Idem]`.

#### Service Operations (`/api/v1/admin`) — `OperationsEndpoints.cs` (All mutations require `operatorCode` + `Idempotency-Key` header)
- `POST /api/v1/admin/trips/{id:guid}/eta` — `UpdateEtaRequest` (`stationId`, `expectedArrivalAt?`, `expectedDepartureAt?`, `reason`) → `OperationReceipt`
- `POST /api/v1/admin/trips/{id:guid}/load` — `RecordLoadRequest` (`observedLoadKg`, `observedAt`, `reason`) → `OperationReceipt`
- `PUT /api/v1/admin/trips/{id:guid}/status` — `UpdateTripStateRequest` (`status`, `reason`, `boardingStatus?`) → `OperationReceipt`
- `GET /api/v1/admin/trips/{id:guid}/operations` (`?operatorCode=&page=1`) → `TripOperationsHistory` (`etaUpdates[]`, `loadObservations[]`, 50/page)
- `POST /api/v1/admin/disruptions` — `CreateDisruptionRequest` (`title`, `description`, `effect`, `occurredAt`, exactly one of `lineId`/`stationId`/`plannedTripId`) → `OperationReceipt`
- `POST /api/v1/admin/disruptions/{id:guid}/publish` — `DisruptionDecisionRequest` (`confirmed`, `reason`) → `OperationReceipt`
- `POST /api/v1/admin/disruptions/{id:guid}/resolve` — `DisruptionDecisionRequest` (`confirmed`, `reason`) → `OperationReceipt`
- `GET /api/v1/admin/disruptions` (`?operatorCode=&page=1`) → `DisruptionResponse[]` (50/page)

#### Reports (`/api/v1/reports`) — `ReportEndpoints.cs`
- `GET /api/v1/reports/revenue` — Query `ReportQuery` (`from`, `to` max 31 inclusive UTC+7 days, `lineId?`, `ticketProductId?`, `paymentStatus?`) → `RevenueReportResponse` (`totals`, `rows[]` daily).
- `GET /api/v1/reports/tickets` — Query `ReportQuery` (`from`, `to`, `lineId?`, `ticketProductId?`, `ticketStatus?`, `issuanceStatus?`, `page=1`, `pageSize=50` max 100) → `TicketReportResponse`.
- `GET /api/v1/reports/revenue/export` — Query `ReportQuery` (**`purpose` required** for audit; max 10,000 grouped rows) → `text/csv` download (`revenue-YYYYMMDD-YYYYMMDD.csv`).

#### Health & Diagnostics — `HealthEndpoints.cs`, `DiagnosticsEndpoints.cs`
- `GET /health` (DB + Object Storage readiness), `GET /health/live` (liveness).
- Dev only: `GET /api/v1/diagnostics/db`, `POST /api/v1/diagnostics/storage/roundtrip`.

---

## 6. Status Enums (Exact Values)

### 6.1 C# Domain Enums (`backend/src/Metro.Domain/Entities/**/*.cs`, stored as `UPPER_SNAKE_CASE` in DB)

| Enum | Values |
| :--- | :--- |
| `PaymentMethod` | `SandboxGateway`, `Cash`, `BankTransfer`, `Other` (`SANDBOX_GATEWAY`, etc.) |
| `PaymentStatus` | `Pending`, `Succeeded`, `Failed`, `Expired`, `Cancelled`, `PartiallyRefunded`, `Refunded`, `ReviewRequired` |
| `PaymentReconciliationStatus` | `Unreconciled`, `Matched`, `Mismatched`, `ManualReview` |
| `RefundRequestStatus` | `Submitted`, `UnderReview`, `NeedsInfo`, `PendingApproval`, `Approved`, `Processing`, `Completed`, `Failed`, `Rejected`, `Cancelled` |
| `RefundTransactionStatus` | `Pending`, `Processing`, `Succeeded`, `Failed`, `Unknown`, `Cancelled` |
| `RefundAttemptStatus` | `Sent`, `Succeeded`, `Failed`, `Timeout`, `Unknown` |
| `PurchaseConsentStatus` | `Requested`, `Accepted`, `Declined`, `Withdrawn`, `Expired` |
| `TicketChangeReasonType` | `ServiceDisruption`, `SystemError`, `Other` |
| `TicketChangeRequestStatus` | `Requested`, `Approved`, `Rejected`, `Applied`, `Cancelled`, `Expired` |
| `AfcEventType` | `TapIn`, `TapOut`, `ManualEntry`, `ManualExit`, `SyncOffline` |
| `AfcEventDecision` | `Allow`, `Deny`, `Review` |
| `JourneyStatus` | `Open`, `Completed`, `ManualReview`, `Cancelled` |
| `TripSuggestionStatus` | `Suggested`, `NoTrip`, `Superseded`, `Failed` |
| `TripSuggestionSource` | `Schedule`, `Eta`, `Manual` |
| `GuardianRelationship` | `Parent`, `LegalGuardian`, `Other` |
| `GuardianVerificationType` | `Guardianship`, `ElderlyAge` |
| `GuardianLinkStatus` | `Pending`, `Active`, `Revoked`, `Expired` |
| *(DB-only, no API)* `FoundItemStatus` / `LostItemClaimStatus` / `LostReportStatus` | `Held`/`ClaimPending`/`Released`/`Overdue`/`Disposed`; `Submitted`/`Approved`/`Rejected`/`Withdrawn`/`Expired`; `Open`/`Matched`/`ClaimPending`/`Resolved`/`Withdrawn`/`Overdue`/`Closed` |

### 6.2 String Status & Domain Constants (Verified from Services & Rules)

| Domain Concept | Exact Allowed Values | Source File |
| :--- | :--- | :--- |
| **UserProfile.Status** | `PENDING`, `ACTIVE`, `LOCKED`, `DISABLED`, `CLOSED` | `AdministrationService.cs` |
| **Eligibility Request Category** | `STUDENT`, `ELDERLY` *(profile verification)* | `ProfileEndpoints.cs` |
| **Eligibility Request Status** | `PENDING`, `NEEDS_INFO`, `VERIFIED`, `REJECTED`, `REVOKED` *(decision history)*, `EXPIRED` *(computed)* | `ProfileEndpoints.cs` |
| **Eligibility Group (Fare/Booking)** | `ORDINARY`, `STUDENT`, `ELDERLY`, `CHILD_UNDER_6` | `FareRules.cs` |
| **Ticket Product Type** | `SINGLE_TRIP`, `DAY`, `WEEK`, `MONTH` | `FareRules.cs` |
| **Ticket Product Status** | `DRAFT`, `ACTIVE`, `SUSPENDED`, `RETIRED` | `FareRules.cs` |
| **Ticket Product ExpiryRule** | `SINGLE_JOURNEY`, `NEXT_LOCAL_MIDNIGHT`, `ELAPSED_DURATION` | `FareRules.cs` |
| **Payment Channel** | `ANY`, `NON_CASH`, `CASH` | `FareRules.cs` |
| **Ticket Status** | `ISSUED`, `ACTIVE`, `IN_USE`, `USED`, `EXPIRED`, `REFUND_PENDING`, `REFUNDED`, `REVOKED` | `ReportService.cs`, `TicketService.cs` |
| **Issuance Job Status** | `PENDING`, `READY`, `NEEDS_SUPPORT`, `CANCELLED`, `UNAVAILABLE` *(fallback)* | `ReportService.cs`, `TicketService.cs` |
| **Order Status** | `DRAFT`, `PENDING_PAYMENT`, `PAID`, `PENDING_ISSUE`, `ISSUED`, `CANCELLED`, `EXPIRED` | `BookingService.cs`, `TicketService.cs` |
| **Order Version Status** | `DRAFT`, `CONFIRMED`, `SUPERSEDED`, `CANCELLED` | `BookingService.cs` |
| **Consent Decision (Request)** | `ACCEPT`, `DECLINE`, `WITHDRAW` | `BookingService.cs` |
| **Refund ReasonType** | `SERVICE_DISRUPTION`, `SYSTEM_ERROR`, `OVERPAYMENT`, `OTHER` | `RefundRules.cs` |
| **Line & Station Status** | `PLANNED`, `ACTIVE`, `SUSPENDED`, `CLOSED` | `CatalogStatusRules.cs`, `NetworkAdminRules.cs` |
| **Station Type** | `AT_GRADE`, `ELEVATED`, `UNDERGROUND`, `INTERCHANGE` | `NetworkAdminRules.cs` |
| **Service Overall Status** | `NORMAL`, `DEGRADED`, `DISRUPTED` | `CatalogStatusRules.cs` |
| **ETA Status** | `UPDATED`, `NO_ETA_UPDATE` | `CatalogStatusRules.cs` |
| **Service Calendar DayType** | `WEEKDAY`, `WEEKEND`, `HOLIDAY`, `EVENT`, `DISRUPTION` | `NetworkAdminRules.cs` |
| **Trip Status** | `PLANNED`, `READY`, `IN_SERVICE`, `COMPLETED`, `DELAYED`, `CANCELLED`, `DISRUPTED` | `NetworkAdminRules.cs`, `OperationsRules.cs` |
| **Boarding Status** | `OPEN`, `PAUSED`, `CLOSED` | `NetworkAdminRules.cs` |
| **Trainset Status** | `AVAILABLE`, `ASSIGNED`, `IN_SERVICE`, `MAINTENANCE`, `OUT_OF_SERVICE` | `NetworkAdminRules.cs` |
| **Load Status** | `AVAILABLE`, `FULL`, `NO_DATA`, `NO_LIMIT` | `NetworkAdminRules.cs` |
| **Disruption Effect** | Station: `CLOSED`; Line/Trip: `DELAYED`, `SUSPENDED` | `OperationsRules.cs` |
| **Gate Scan Action / Decision** | Action: `ENTRY`, `EXIT`; Decision: `Allow`, `Deny`, `Pending` | `GateRules.cs`, `GateService.cs` |
| **Gate Resolution Action** | `CLOSE_JOURNEY`, `SUPPLY_ENTRY_AND_EXIT`, `UNDO_SCAN`, `ESCALATE`, `CLOSE_SUPPORT` | `GateRules.cs` |
| **Gate QR Support Action / Method** | Action: `DISPLAY`, `REPLACE`; Method: `EMAIL`, `DOCUMENT`; Receipt Status: `QUEUED`, `READY`, `DENIED`, `Pending` | `GateQrRules.cs`, `GateQrSupportService.cs` |
| **Admin Passenger View Purpose** | `SUPPORT_CASE`, `ELIGIBILITY_REVIEW`, `ACCOUNT_MAINTENANCE` | `AdministrationService.cs` |
| **Map Geometry Source** | `VERIFIED_IMPORT`, `MANUAL_VALIDATED` | `MetroMapGeometryRules.cs` |

---

## 7. Validation Rules Summary

| Area | Rules (Verified from Code) | Source |
| :--- | :--- | :--- |
| **Registration** | `email`: valid email, ≤256; `password`: 8–128 chars (+ ASP.NET Identity policy); `fullName`: non-empty, ≤200; `birthDate`: `< today (UTC)`. | `AuthValidators.cs` |
| **Email Verify** | `code`: exact 6 chars; 5-minute expiry; max 5 failed attempts before superseded. | `AuthValidators.cs`, `AuthService.cs` |
| **Profile Update** | `fullName`: 1–200; `locale`: 1–20; `birthDate`: `[today-130y, today]` (UTC+7); `phoneNumber`: regex `^\+?[0-9]{9,15}$`; `email` immutable; `fullName` & `birthDate` locked once identity/eligibility verified. | `ProfileEndpoints.cs` |
| **Eligibility Evidence** | `category`: `STUDENT` or `ELDERLY`; 1–3 current files; MIME & magic bytes must match (`application/pdf`, `image/jpeg`, `image/png`); ≤5 MiB per file; filename ≤200 no control chars; approval validity ≤12 months and ≤ document expiry. | `ProfileEndpoints.cs` |
| **Fare & Products** | Paid fare bounds: `1,000`–`50,000,000` VND; `DAY`=1 DAY, `WEEK`=7 DAY, `MONTH`=30 DAY or 1 MONTH; `CHILD_UNDER_6` (age < 6) is `SINGLE_TRIP` only & 0 VND; `STUDENT` = 10% off; `ELDERLY` (age ≥ 60) = 20% off; `capacityControlled` must be `false`. | `FareRules.cs`, `BookingPricing.cs` |
| **Booking** | `SINGLE_TRIP`: `serviceDate` in `[today, orderDate + 7 days]` (UTC+7), `originStationId != destinationStationId`; Period passes (`DAY`/`WEEK`/`MONTH`): `serviceDate`, `origin`, `destination`, `journeyOptionIndex` MUST be `null`; Payment deadline: `min(createdAt + 24h, midnight after serviceDate)`. | `BookingRules.cs` |
| **Payment** | `orderId` required; `idempotencyKey` 8–120 printable ASCII (`!`-`~`) for booking orders; max **3** payment attempts per order; 5-minute wait window per attempt. | `PaymentValidators.cs`, `PaymentService.cs` |
| **Refund & Ticket Change** | Refund amount `> 0` and `<= remainingRefundable`; `decisionReason` required on approve. Ticket change: max **1** change per ticket, unused only, `requestedServiceDate >= today (UTC+7)`, route change requires identical fare, no overlapping active ticket validity. | `RefundRules.cs`, `TicketChangeRules.cs`, `TicketChangeService.cs` |
| **Gate & QR Support** | `Idempotency-Key` header MUST equal `requestId` GUID (`D` format); `qrTokens`: 1–2 unique tokens ≤512 chars; `deviceCode` ≤80; `ENTRY` requires `plannedTripId` + `direction` (`0`/`1`); `reason` & `evidenceReference` ≤1000; Lookup requires **XOR** `ticketCode` (≤60) or `phone` (9–10 national digits). | `GateRules.cs`, `GateQrRules.cs`, `GateLookupRules.cs` |
| **Operations & Network** | Load kg: `>= 0` (`maxLoadKg > 0`), at most **1 decimal place**; `observedAt` not in future and on trip's `serviceDate` (UTC+7); Disruption targets **exactly one** of `lineId`/`stationId`/`plannedTripId`, `title` ≤200, `description` ≤4000; Map color `^#[0-9A-Fa-f]{6}$`; GeoJSON `LineString` 2–5,000 `[lng, lat]` pairs. | `NetworkAdminRules.cs`, `OperationsRules.cs`, `MetroMapGeometryRules.cs` |
| **Reports** | `from`..`to` max **31 inclusive days** (`Asia/Ho_Chi_Minh`); `pageSize` ≤100; CSV export requires non-sensitive `purpose` and ≤10,000 grouped rows. | `ReportService.cs` |

---

## 8. Error Response Shape

Standardized by `GlobalExceptionHandler` (`backend/src/Metro.API/Middleware/GlobalExceptionHandler.cs`) to **RFC 9457 `ProblemDetails`**:

```json
{
  "type": "https://tools.ietf.org/html/rfc9110#section-15.5.10",
  "title": "Booking request failed",
  "status": 409,
  "detail": "CHECKOUT_PRICE_CHANGED",
  "code": "CHECKOUT_PRICE_CHANGED"
}
```

- **Validation errors (`400`)**: Standard ASP.NET Core `ValidationProblemDetails` with `errors: { "<field>": ["<message>"] }`.
- **PostgreSQL constraint mappings**:
  - `23505` (Unique) → `409` `DATABASE_UNIQUE_CONFLICT`
  - `23P01` (Exclusion / overlapping window) → `409` `DATABASE_EXCLUSION_CONFLICT`
  - `23514` (Check) → `400` `DATABASE_CHECK_VIOLATION`
  - `23503` (Foreign Key) → `409` `DATABASE_REFERENCE_CONFLICT`
  - `P0001` (`EMAIL_CODE_RATE_LIMIT`) → `429` `EMAIL_CODE_RATE_LIMIT`
- **PII Redaction**: All `detail` strings and logs pass through `PiiRedactor.Redact(...)`.

---

## 9. Database Mapping & ER Diagram

Schema: `metro` (plus `public."AspNetUsers"`, `"AspNetRoles"`, `"AspNetUserRoles"`, etc.) in `infra/database/deploy.sql`.

### Core Entities & Relationships

```mermaid
erDiagram
    AspNetUsers ||--|| user_profiles : "has profile"
    AspNetUsers ||--o{ auth_sessions : "has sessions"
    AspNetUsers ||--o{ profile_eligibility_requests : "submits"
    profile_eligibility_requests ||--o{ profile_eligibility_attachments : "has 1..3 files"
    profile_eligibility_requests ||--o{ profile_eligibility_decisions : "decision history"
    AspNetUsers ||--o{ guardian_links : "guardian/child"

    operators ||--o{ lines : "operates"
    operators ||--o{ stations : "operates"
    lines ||--o{ line_stations : "ordered stops"
    stations ||--o{ line_stations : "belongs to"
    lines ||--o{ line_geometries : "GeoJSON LineString"
    lines ||--o{ schedule_versions : "has schedules"
    service_calendars ||--o{ schedule_versions : "applies to"
    schedule_versions ||--o{ planned_trips : "generates"
    planned_trips ||--o{ planned_stop_times : "stops"
    planned_trips ||--o| actual_trips : "actual run"
    planned_trips ||--o{ trip_allocations : "assigned trainset"
    trainsets ||--o{ cars : "consists of"
    trainsets ||--o{ trip_allocations : "allocated"
    planned_trips ||--o{ load_observations : "manual kg"
    planned_trips ||--o{ trip_eta_updates : "manual ETA"

    operators ||--o{ ticket_products : "offers"
    operators ||--o{ fare_policy_versions : "versions"
    fare_policy_versions ||--o{ fare_matrix_entries : "matrix rows"
    ticket_products ||--o{ fare_matrix_entries : "priced in"
    operators ||--o{ eligibility_policies : "discount rules"

    orders ||--o{ order_versions : "immutable versions"
    orders ||--o{ order_items : "line items"
    orders ||--o| purchase_consents : "buy-for-other consent"
    orders ||--o{ trip_suggestions : "non-reserved hints"
    orders ||--o{ payments : "1..3 attempts"
    payments ||--o{ payment_events : "webhook logs"
    orders ||--o{ tickets : "issues"
    tickets ||--o{ ticket_credentials : "QR versions"
    tickets ||--o{ journeys : "tap-in/out trips"
    journeys ||--o{ afc_events : "gate events"
    tickets ||--o{ ticket_change_requests : "max 1 change"
    payments ||--o{ refund_requests : "refunds"
    refund_requests ||--o| refund_transactions : "payout"
```

### Key Database Views
- `metro.v_trip_load_status` — Latest manual `observed_load_kg` vs active `capacity_profiles.max_load_kg`, computing `AVAILABLE` / `FULL` / `NO_DATA` / `NO_LIMIT`.
- `metro.v_current_trip_suggestion` — Active non-superseded trip suggestion per order version.

---

## 10. Key Business Constraints Relevant to UI Design

1. **No Seat Reservation**: Trip suggestions (`GET /orders/{id}/suggestion`, `GET /tickets/{id}`) explicitly state `"Gợi ý chuyến — không giữ chỗ"` (`holdsCapacity: false`). Never design seat-picker or guaranteed-boarding UI.
2. **Load-Based Entry Gating (kg)**: Boarding depends on manual `observedLoadKg < maxLoadKg` (1 decimal place) and `boardingStatus == OPEN`. Missing load data (`NO_DATA`) or missing limit (`NO_LIMIT`) **denies gate entry**.
3. **Online-Only Gate Validation**: Gate scans have no offline mode. Transient DB/network errors return HTTP `202` with `decision: "Pending"` (`GATE_RESULT_UNCONFIRMED`); staff must recover via `GET /api/v1/gate/scans/{requestId}` before scanning again.
4. **Guardian + Child Under 6 Atomic Pairing**: Free `CHILD_UNDER_6` tickets (`SINGLE_TRIP` only) require an active `guardian_link` and an eligible guardian ticket; at the gate, **both** guardian and child QRs must be scanned together (`qrTokens.length == 2`, `pairPresentConfirmed: true`).
5. **Buy-for-Other Consent**: Buying a ticket for another adult creates a version-bound `PurchaseConsent`; the beneficiary must `ACCEPT` via `/api/v1/orders/{id}/consent` before the buyer can confirm/pay. Revising the order withdraws prior consent.
6. **Strict Idempotency**: Booking, Payment, Refund, Ticket Change, Gate, and Admin write endpoints require `Idempotency-Key` headers (and Gate requires `Idempotency-Key == requestId`).
7. **VietMap Architecture Boundary**: VietMap GL JS renders base map tiles only. Station search, markers, line colors (`#RRGGBB`), and rail polylines come **exclusively** from `/api/v1/metro/*`. Lines with `hasGeometry: false` must NOT draw fake straight lines between stations.
8. **Sensitive Data & Purpose-Gated Admin Views**: Admin viewing passenger details (`GET /api/v1/admin/passengers/{userId}`) MUST select an enum `purpose` (`SUPPORT_CASE`, `ELIGIBILITY_REVIEW`, `ACCOUNT_MAINTENANCE`); free text is rejected. Revenue CSV export requires an audit `purpose`.

---

## 11. Missing / Unsupported Functionality & Backend Limitations

| # | Limitation / Gap | Impact on UI / Figma Design |
| :--- | :--- | :--- |
| 1 | **No Public Ticket Products List Endpoint** (`GET /api/v1/products` missing; only `GET /api/v1/admin/products` exists) | Customer Fare Quote & Booking screens need `ticketProductId` or `productCode` (`SINGLE_TRIP`, `DAY`, `WEEK`, `MONTH`), which currently must be configured/known by code or exposed via a future public endpoint. Mark product cards as using known product codes (`SINGLE_TRIP`, `DAY`, `WEEK`, `MONTH`) and flag as a backend integration dependency. |
| 2 | **No Forgot / Reset / Change Password or Resend Verification Email** | Do NOT design Forgot Password, Reset Password, or Change Password flows (or explicitly exclude them). |
| 3 | **No Notification Inbox Endpoints** | `metro.notifications` is write-only outbox in DB. Do NOT design a notification bell/inbox drawer backed by live APIs. |
| 4 | **No Guardian Link Management Endpoints** | Do NOT design a "Link Child / Upload Birth Certificate for Child" screen; guardian links are currently pre-seeded/DB-managed. |
| 5 | **No Passenger Journey / Gate Usage History Endpoint** | Passengers can see their Tickets (`GET /tickets`), Orders (`GET /orders`), and Payments (`GET /payments`), but NOT a list of past tap-in/tap-out journeys. |
| 6 | **No List/Queue Endpoints for Refunds or Ticket Change Requests** | Neither Admin nor Passenger has `GET /api/v1/refunds` or `GET /api/v1/ticket-change-requests` (only `GET .../{id}` by GUID and refund transactions nested inside `GET /api/v1/payments`). Admin approval screens must note lookup-by-ID or a pending list endpoint. No explicit **Reject** endpoint exists for refunds or ticket changes either. |
| 7 | **Eligibility Table Discrepancy (`FareQuoteService` vs `BookingPricing`)** | `ProfileEndpoints` approves requests in `metro.profile_eligibility_requests` (`VERIFIED`), which `BookingPricing` reads. However, `FareQuoteService` (`GET /api/v1/fares/quote`) reads `metro.eligibility_applications` (`APPROVED`). UI should treat `/fares/quote` as reference quote (`isReferenceQuote: true`) and rely on `POST /orders` for authoritative checkout pricing. |
| 8 | **DB-Only Unexposed Modules** | Lost & Found (`lost_reports`, `found_items`, `lost_item_claims`), Accessibility Support (`accessibility_requests`), Support Chat (`support_requests`), Employees/Shifts/Maintenance, and Audit Log Viewer have DB tables but **zero API endpoints**. Must NOT be designed. |

---

## 12. Appendix: Existing Frontend Design Context

Inspected from `frontend/` in `origin/dev` (`e629d26`):

- **Current State**: Uncustomized Vite + React 19 starter template (`frontend/src/App.tsx` renders default Vite counter + docs links; only `frontend/src/features/neon-status/NeonStatus.tsx` exists as a health probe). There are **no existing routes, pages, or custom brand screens** yet — this Figma redesign establishes the entire visual system from scratch.
- **Installed Tech Stack** (`frontend/package.json`):
  - **UI & Styling**: `antd` `^6.7.0`, `@ant-design/icons` `^6.3.4`, `tailwindcss` `^4.3.4` (`@tailwindcss/vite`)
  - **Routing & State**: `react-router-dom` `^7.18.5`, `@tanstack/react-query` `^5.105.3`, `zustand` `^5.0.16`, `axios` `^1.21.0`
  - **Forms & Validation**: `react-hook-form` `^7.91.0`, `zod` `^4.6.7`, `@hookform/resolvers` `^7.0.2`
  - **QR & Charts**: `html5-qrcode` `^2.3.8` (for Staff Gate QR scanning), `recharts` `^3.10.1` (for Admin Revenue/Ticket reports)
  - **Planned Map SDK**: VietMap GL JS (per `MetroMapEndpoints.cs` contract)
- **Existing CSS / Tokens** (`frontend/src/index.css`):
  - Only `@import "tailwindcss";`, `color-scheme: light dark`, and `font-family: system-ui, 'Segoe UI', Roboto, sans-serif;`. No custom color palette or design tokens defined yet — Figma design tokens will become the single source of truth for Tailwind v4 `@theme` and Ant Design `ConfigProvider`.
