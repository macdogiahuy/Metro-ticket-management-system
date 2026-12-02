# Implementation report

## What was audited first
- Backend: 136 endpoints extracted from `Metro.API/Endpoints/*.cs`; DTOs/entities/migrations inspected; Figma Make source read via official MCP resources (no Figma write access).
- API-to-UI Traceability Matrix created **before** code: `docs/frontend/api-ui-traceability-matrix.md`.

## Screens added / changed (on top of PR #108 FE shell)
| Screen | Change | Data source |
|---|---|---|
| Home | Added live network summary (lines/stations/interchanges) | `/api/v1/lines`, `/api/v1/stations` |
| Network map (`/network`) | Replaced placeholder with real station/line/geometry view + station search/detail; no hardcoded arrays | `/api/v1/metro/map`, `/api/v1/metro/stations/search` |
| Lines (`/journeys` nav + `/fare`) | Journey planner with real stations, journeys and conditional fare quote | `/api/v1/stations`, `/api/v1/journeys`, `/api/v1/fares/quote` |
| Stations | Search/filter by name/code/line | `/api/v1/stations` |
| Service status | Incidents/notices/overall status | `/api/v1/service-status` |
| Login | Register/login/verify with in-memory session + role redirect | `/api/v1/auth/*` |
| My tickets | Ticket list + QR image from backend | `/api/v1/tickets`, `/api/v1/tickets/{id}/qr` |

## Components reused
`AppShell`, `PublicLayout`, `ResourceState` (loading/empty/error/success), existing design tokens and button/nav classes, `useSessionStore` (tokens in memory only), `apiClient` interceptor, `queryClient`.

## New code files
`src/api/types.ts`, `src/api/endpoints.ts`, `src/hooks/useMetroResource.ts`, `src/features/metro/PublicScreens.tsx`, `src/metro-screens.css`.
Modified: `src/app/App.tsx`, `src/pages/Pages.tsx`, `src/main.tsx`, `src/layouts/AppShell.tsx` (antd v6 `size` prop), `src/shared/ui/ResourceState.tsx` (antd v6 `title` prop).

## APIs integrated
Listed in `api-mapping.md` with status `ready`. Not integrated here: booking/payment (PR #109), admin (PR #111), concession/gate (APIs exist, separate FE tasks).

## Backend issues found
- `GET /api/v1/fares/quote` requires `ticketProductId` or `productCode`; no public product-catalog endpoint exists. Frontend now only calls quote when `VITE_PRODUCT_CODE_SINGLE` is configured, otherwise shows a clear empty state — it never guesses a code or computes a price. **Suggestion:** expose a public published-products endpoint so the fare screen can render real products.
- Demo seed stations initially have no coordinates and most lines have no geometry; map must mark them as "chưa có tọa độ / chưa có geometry". Import verified data via `/api/v1/admin/metro/lines/{id}/geometry` and admin station update.
- Figma Make prototype has fake support ticket number and localStorage tokens; not reproduced.

## Functions not implemented (no backend API or out of scope)
- Support/feedback form (no API) — not rendered.
- Admin demo charts (no API for fabricated data) — not rendered; use `/api/v1/reports/*` in admin task.
- Concession detail upload/review and gate staff console — APIs exist but belong to separate FE tasks.
- Actual VietMap GL JS map rendering — requires frontend tilemap key and SDK; this work delivers the API contract and data-driven station/line view only.

## Remaining
- Configure `VITE_OPERATOR_CODE`, `VITE_PRODUCT_CODE_SINGLE` (and `VITE_VIETMAP_TILEMAP_KEY` when the map view is added).
- Coordinate with PR #109/#111 before merging to avoid App.tsx conflicts; those PRs are untouched.
