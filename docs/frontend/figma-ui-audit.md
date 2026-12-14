# Figma UI audit (Phase 2)

## Source and access method
- URL: `https://www.figma.com/make/ykpFBtZLjoJJJnFV62AB9A/Vietnam-Metro-Platform` (Figma **Make** file).
- Figma MCP does not support `create_session`/`get_design_context`/`get_screenshot` for Make files. The official Make→MCP resource interface was used instead: `file://figma/make/source/{fileKey}/{path}`. Files read: `package.json`, `index.html`, `src/main.tsx`, `src/index.css`, `src/api.ts`, `src/App.tsx`.
- **No direct Figma edit performed.** No write access was attempted; all adjustments are implemented in frontend code.

## Design system (preserved)
- Fonts: `Be Vietnam Pro` (body), `Manrope` (headings/accents).
- Tokens from `src/index.css`: `--red:#a83232`, `--red-dark:#812626`, `--ivory:#f8f6f0`, `--gold:#c6a15b`, `--green:#246b62`, `--navy:#182d3b`, `--gray:#f0f1ee`, `--muted:#6f7779`, `--line:#dedfd9`, `--white:#fff`.
- Layout: sticky 76px header, `.container` max 1180px, hero, section headings with eyebrow, card grids, footer grid, responsive nav toggle.
- Reusable visual pieces: custom `Icon` set (~26 inline SVG paths), `Logo` (lotus mark), `PageHero`, `ApiState` (loading/error/empty), `SectionHead`, `JourneyForm`, route/ticket/station cards.
- The existing production FE shell already reuses similar tokens in `index.css` (`--color-brand`, `--color-success`, …) and components (`ResourceState`, `AppShell`, `Brand`). Those are kept.

## Screen inventory (from `App.tsx`)
| Figma page | Backend support | Audit decision |
|---|---|---|
| Home | lines/stations/quote | keep layout; replace static counts with live API data (already partly live in prototype) |
| Map | `/api/v1/metro/map`, `/api/v1/stations` | **adjust**: prototype hardcodes `line2`/`line3` station arrays → use backend stations/geometry; keep visual language |
| Routes | `/api/v1/lines` | keep; show live line code/name/status/stops |
| Planner | `/api/v1/journeys`, `/api/v1/fares/quote` | keep; remove guessed "giá dự kiến" when quote unavailable; show real quote only |
| Tickets (booking wizard) | orders/payments/tickets APIs | keep flow; ensure price/status from backend only; QR from API |
| Stations | `/api/v1/stations` | keep; render live list with filters |
| News | `/api/v1/service-status` notices | adjust: only notices from API; static editorial copy must be labelled as content, not data |
| Guide | none (static content) | keep as static informational page; no fake data |
| Support | none | **remove fake ticket ID/#VM240618**; show "form chưa được kết nối" state, do not simulate submission success |
| Login | auth APIs | keep; but prototype stores tokens in `localStorage`/`sessionStorage` → replace with in-memory store |

## States
Prototype provides `ApiState` (loading/error/empty) and inline errors; production shell has `ResourceState` with 4 kinds. Missing in prototype: disabled states on submit while busy (partly present), success state in support fake form (must be removed), explicit 401/403 handling.

## Preservation decisions
- No redesign: existing production `AppShell`, `PublicLayout`, header/footer, `ResourceState`, and CSS tokens stay.
- No direct Figma writes; if the design team wants the prototype corrected, propose: remove hardcoded map arrays, remove fake support case, change token storage note, and label editorial content.
