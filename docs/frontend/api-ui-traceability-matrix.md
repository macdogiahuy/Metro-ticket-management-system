# API-to-UI Traceability Matrix (Phase 3 — created before code)

> Every UI element implemented in this work must have a backend API and DTO source here.
> `—` means no backend support; such UI must not render fake data.

| UI element / screen | Data shown | Backend endpoint | Request DTO / params | Response DTO (source) | Frontend type/contract | Implementation status |
|---|---|---|---|---|---|---|
| Header nav / Home hero | active line count | `GET /api/v1/lines` | `operatorCode?` | `LineCatalogResponse` | `LineCatalogResponse` | to implement |
| Home quick stats | station count | `GET /api/v1/stations` | `operatorCode?` | `StationCatalogResponse` | `StationCatalogResponse` | to implement |
| Map canvas | stations, lines, geometry | `GET /api/v1/metro/map` | `operatorCode?` | `MetroMapResponse` | `MetroMapResponse` | to implement |
| Map search | station name/code | `GET /api/v1/metro/stations/search` | `q`, `lineId?`, `operatorCode?` | `MetroStationSearchResponse` | `MetroStationSearchResponse` | to implement |
| Map detail panel | station status/type/interchange/lines | `GET /api/v1/metro/stations/{id}` | `stationId`, `operatorCode?` | `MetroMapStation` | `MetroMapStation` | to implement |
| Routes list | code/name/status/stops/openedOn | `GET /api/v1/lines` | `operatorCode?` | `LineCatalogResponse` | `LineCatalogResponse` | to implement |
| Journey planner | origin/destination options | `GET /api/v1/stations` | `status=ACTIVE`, `operatorCode?` | `StationCatalogResponse` | `StationCatalogResponse` | to implement |
| Journey planner result | options/duration/transfers | `GET /api/v1/journeys` | `originStationId`, `destinationStationId`, `operatorCode?` | `JourneySearchResponse` | `JourneySearchResponse` | to implement |
| Journey planner price | amount, currency, eligibility | `GET /api/v1/fares/quote` | product/origin/destination/date/eligibility | `FareQuoteResponse` | `FareQuoteResponse` | to implement |
| Service status page | status, incidents, notices, ETA | `GET /api/v1/service-status` | `lineId?`, `stationId?`, `operatorCode?` | `ServiceStatusResponse` | `ServiceStatusResponse` | to implement |
| Login form | access/refresh tokens | `POST /api/v1/auth/login` | `{email,password}` | `TokenResult` | `TokenPair` | to implement |
| Register form | user + dev code | `POST /api/v1/auth/register` | `{email,password,fullName,birthDate}` | `RegisterResult` | `RegisterResult` | to implement |
| Verify email | confirmation | `POST /api/v1/auth/verify-email` | `{email,code}` | 204 | `void` | to implement |
| Profile | fullName, roles, status | `GET /api/v1/auth/me` | Bearer | `MeResult` | `SessionUser` | to implement |
| Logout | revoke refresh | `POST /api/v1/auth/logout` | `{refreshToken}` | 204 | `void` | to implement |
| My tickets | ticket list/status | `GET /api/v1/tickets` | `page`,`pageSize`,`operatorCode?`, Bearer | paged ticket list | `TicketPage` | to implement |
| My ticket QR | QR image | `GET /api/v1/tickets/{id}/qr` | Bearer | `image/png` | blob URL | to implement |
| Booking wizard | create/confirm/cancel order | `/api/v1/orders`, `/{id}/confirm`, DELETE `/{id}` | `CreateOrderRequest`, `{orderVersion,expectedTotalMinor}` | `BookingResponse` | `BookingResponse` | PR #109 (not altered) |
| Payment wizard | create/status/retry | `/api/v1/payments`, `/{id}`, `/{id}/retry` | order id, version | `PaymentResponse` | `PaymentResponse` | PR #109 (not altered) |
| Concession form | evidence upload/review | `/api/v1/me/eligibility*`, `/api/v1/eligibility*` | multipart + decision DTOs | eligibility DTOs | to define | not implemented (API available) |
| Gate staff console | scan/lookup/resolution | `/api/v1/gate/scans`, `/lookup`, `/resolutions` | gate DTOs + Idempotency-Key | `GateResult`, `GateTicketLookup` | to define | not implemented (API available) |
| Admin accounts | users/roles/status | `/api/v1/admin/accounts*` | admin DTOs | admin DTOs | to define | PR #111 (not altered) |
| Admin reports / charts | real revenue/ticket stats | `/api/v1/reports/revenue`, `/reports/tickets` | date filters | report DTOs | to define | not implemented (API available) |
| Support feedback | fake case number | — | — | — | — | **remove from UI** |
| Admin demo chart numbers | fabricated stats | — | — | — | — | **remove from UI** |

Rules applied:
- No UI input writes to DB directly; all changes go through listed endpoints.
- No price/validity/payment-status calculation in frontend.
- No station list or coordinates hardcoded on map.
