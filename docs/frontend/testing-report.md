# Testing report

## Static checks
- `npm ci` on a clean checkout: success (3 moderate audit notices from existing deps, unchanged).
- `npm run build` (`tsc -b && vite build`): **passed**, no TypeScript errors.
- `npm run lint` (oxlint): **no warnings/errors** after replacing deprecated antd `message`/`width` props.
- `npm test` (vitest): **1 file / 1 test passed**.

## End-to-end (real ASP.NET Core backend, dedicated `metro_test_fe_*` PostgreSQL)
Backend started with `deploy.sql` (migrations 001–018), `09_verify.sql`, `demo_seed.sql`. Synthetic coordinates/geometry were inserted **only in the test DB** to exercise the map; clearly marked as synthetic.

| Flow | Playwright result | Evidence |
|---|---|---|
| Load `/network` | 200; 2 lines, 12 stations rendered from API; geometry flag shown | `GET /api/v1/metro/map → 200` |
| Search "Cát Linh" | suggestion rendered; detail panel shows code/type/status/coords/lines | `GET /api/v1/metro/stations/search?q=... → 200` |
| Load `/journeys` | 12 station options from API | `GET /api/v1/stations?status=ACTIVE → 200` |
| Click "Tìm hành trình" | 1 option, 3 phút, 1 chặng, correct leg; price empty state because product code not configured | `GET /api/v1/journeys → 200`; no fare request sent without configured product |
| Load `/login`, submit demo passenger | login 200, `/auth/me` 200, redirect to `/app/tickets` | network 225–226 |
| `/app/tickets` | tickets 200, empty state shown (no fake tickets) | network 230–231 |
| Console | **0 errors / 0 warnings** on final screens (after antd prop fixes) | Playwright console |
| Responsive | CSS media query at 720px for toolbar/station detail | code review |

## Error/edge cases verified
- Wrong origin/destination or empty selection: inline error, disabled submit.
- Missing coordinates: counted and explicitly messaged, never plotted at `[0,0]`.
- Missing geometry: line shows "chưa có geometry" instead of fabricated path.
- 401 on `/auth/me` before fix: detected and corrected by passing token explicitly; final flow 200.
- Fare quote 400 (product required) from earlier run: removed unconditional call; no more console error.

## Not executed
- Booking/payment wizard E2E (PR #109, not part of this branch).
- Admin/staff flows (PR #111 / separate tasks).
- VietMap GL JS rendering (needs tilemap key; not implemented here).
- Production data mutation: none. Only dedicated test databases were used.
