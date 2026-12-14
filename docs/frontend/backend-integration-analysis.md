# Backend integration analysis (Phase 1)

> Date: 2026-12-02 · Source: code/schema on `origin/dev` (`e629d26`), not README assumptions.
> Scope: React frontend integration for the Metro intra-city ticketing system.

## 1. Architecture overview
- Backend: ASP.NET Core 9 minimal APIs (`backend/src/Metro.API/Endpoints/*.cs`), services in `Metro.Application`/`Metro.Infrastructure`, EF Core + Npgsql, PostgreSQL 17+ with plain SQL migrations 001–018 (`infra/database/migrations`).
- Auth: JWT access + refresh tokens; roles `Passenger`, `StationStaff`, `Admin`; operator scoping via EF global query filters and `operatorCode` query parameter on public endpoints.
- Errors: RFC 9457 `ProblemDetails` with machine-readable `code` extension; `GlobalExceptionHandler` maps domain exceptions to 400/401/403/404/409/422/429/500.
- Caching: `ICatalogCache` (Redis optional) with `metro.operation_revisions` versioning; map overview uses same revision.
- Map provider: backend owns station/line/geometry data; `/api/v1/metro/*` returns Metro DTOs, not VietMap responses. VietMap GL JS only renders base map with a domain-restricted tilemap key.
- Frontend currently on branch `feature/FE01-app-shell` (PR #108, not merged): shell/routing/design tokens exist; all business pages are placeholders (`ResourceState status="empty"`).

## 2. API inventory (verified from source)
136 route registrations were extracted; the main groups are:

| Group | Auth | Notes |
| --- | --- | --- |
| `/api/v1/auth/{register,verify-email,login,refresh,logout,me,_role-probe}` | public except `me` | login returns `{accessToken, refreshToken, expiresAt}`; register may expose `devVerificationCode` in non-production |
| `/api/v1/lines`, `/stations`, `/journeys`, `/service-status`, `/fares/quote` | anonymous | `operatorCode` optional; station search is `GET /api/v1/stations?search=`; journeys need both station IDs |
| `/api/v1/metro/map`, `/metro/stations/search`, `/metro/stations/{id}`, `/metro/lines/{id}`, `/metro/lines/{id}/stations` | anonymous | Metro-owned map contract; coordinates are GeoJSON `[lng,lat]` in geometry, station lat/lng separate |
| `/api/v1/orders*` | authenticated | create/confirm/cancel/consent/issue-free/suggestion; uses `Idempotency-Key`, `orderVersion` optimistic concurrency |
| `/api/v1/payments*` | public for start/status/retry (ownership enforced in service) | MoMo TEST; never mark succeeded from frontend |
| `/api/v1/tickets*`, `/ticket-change-requests*` | authenticated | ticket list/detail/QR PNG, change requests |
| `/api/v1/me*`, `/api/v1/eligibility*` | authenticated / Admin | concession evidence upload + review lifecycle |
| `/api/v1/gate/*` | StationStaff/Admin | scans, resolutions, lookup, QR support |
| `/api/v1/admin/*` | Admin | accounts, roles, passengers, lines/stations/schedules/trips/trip-load/notices, eligibility policies, fares/products, reports, refunds, metro geometry |
| `/health`, `/health/live` | anonymous | probes |

Full per-endpoint table: `docs/frontend/api-mapping.md`.

## 3. Database mapping (verified entities/migrations)
- `metro.stations`: `id`, `operator_id`, `code`, `name`, `station_type`, `latitude`/`longitude` (`numeric(9,6)`, nullable ±90/±180), `min_transfer_seconds`, `status` (`ACTIVE` etc.).
- `metro.lines`: `id`, `operator_id`, `code`, `name`, `status`, `opened_on`, `color` (migration 018, nullable `#RRGGBB`).
- `metro.line_stations`: `line_id`, `station_id`, `direction` (0/1), `sequence_no`, `travel_time_seconds`, `distance_from_origin_m` — defines ordered stops and interchange membership.
- `metro.line_geometries` (018): `(operator_id, line_id, direction)` → validated GeoJSON `LineString`, `source`, `notes`, `updated_at`; trigger bumps `operation_revisions`.
- `metro.planned_trips`/`planned_stop_times`/`actual_trips`/`actual_stop_times`: schedules and trip operations; no frontend-generated trips.
- Fares/products/concessions, orders/order_versions, payments/payment_events, tickets/credentials, refunds, eligibility evidence — all server-owned.
- **Data gap**: demo seed inserts stations without coordinates and no geometry; real coordinates/alignment must be imported. Do not invent data.

## 4. Authentication & authorization
- Tokens in memory in FE shell (`session-store.ts`), no browser storage — correct per local DoD. The Figma Make prototype uses `localStorage`/`sessionStorage` for tokens — **must not be copied**.
- `AccessGate` checks token → `/auth/me` profile → role; roles map to three shells: passenger `['Passenger']`, staff `['StationStaff','Admin']`, admin `['Admin']`.
- Backend validates JWT on every protected endpoint; frontend guards are UX only, never security.
- 401 handling must clear session; 403 show "không có quyền".

## 5. Business rules that constrain UI
- Booking: price comes from `GET /api/v1/fares/quote` and order totals from backend; UI must never compute price. Order creation/confirm uses idempotency key and `orderVersion`.
- Payment: status from `GET /api/v1/payments/{id}`; poll backend, never set success locally. QR comes only from `GET /api/v1/tickets/{id}/qr` (PNG).
- Ticket validation: decisions only from `/api/v1/gate/*`; frontend must not decide validity.
- Concession: statuses from `/api/v1/me/eligibility` + admin decision endpoints; no simulated approvals.
- Admin charts: use `/api/v1/reports/*`; no demo numbers.
- Map: stations/lines/coordinates/geometry from `/api/v1/metro/map` or catalog endpoints; no hardcoded arrays.

## 6. Frontend ↔ backend inconsistencies found
1. Figma Make `MapPage` hardcodes `line2`/`line3` station arrays and CSS-positioned schematic — violates "no hardcoded stations"; replace with backend data (VietMap when available, otherwise coordinate-driven list).
2. Figma Make `SupportPage` fakes a ticket number `#VM240618` — no backend API; remove fake success.
3. Figma Make stores tokens in browser storage — conflicts with project FE-01 DoD; keep in-memory store.
4. Figma Make hardcodes product codes with guessed defaults; use backend `quote.product.id` / configured env codes only.
5. Figma Make footer says "Dữ liệu ... minh hoạ" while calling live APIs — remove misleading note.
6. FE shell pages are placeholders; no API integration yet.
7. Open PRs #108/#109/#111 overlap; this work builds on #108 shell and does not merge/alter their branches.
