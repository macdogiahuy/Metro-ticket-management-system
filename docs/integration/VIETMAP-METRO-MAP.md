
---

## Stage 4 — Implementation summary

### Files added
| File | Purpose |
| --- | --- |
| `infra/database/migrations/018_metro_map_geometry.sql` | `lines.color`, `line_geometries`, revision trigger |
| `backend/src/Metro.Application/Abstractions/Metro/MetroMapContracts.cs` | Metro-owned DTOs + service interfaces |
| `backend/src/Metro.Application/Metro/MetroMapGeometryRules.cs` | GeoJSON LineString / colour / query validation |
| `backend/src/Metro.Infrastructure/Metro/MetroMapService.cs` | Read model (overview/search/detail), cached by existing catalog revision |
| `backend/src/Metro.Infrastructure/Metro/MetroMapAdminService.cs` | Audited geometry/colour writes |
| `backend/src/Metro.API/Endpoints/MetroMapEndpoints.cs` | Public read endpoints + Admin write endpoints |
| `backend/tests/Metro.UnitTests/Metro/MetroMapGeometryRulesTests.cs` | Rule unit tests |
| `backend/tests/Metro.IntegrationTests/Endpoints/MetroMapEndpointsTests.cs` | Endpoint + PostgreSQL integration tests |

### Files modified
- `Line.cs` / `NetworkConfigurations.cs`: nullable `Color`.
- `GlobalExceptionHandler.cs`: `MetroMapException` → RFC 9457 ProblemDetails with `code`.
- `Program.cs`, `DependencyInjection.cs`: register/map new endpoints and services.
- `backend/.env.example`, `.env.example`: VietMap key placeholders only.
- `infra/database/deploy.sql`: regenerated via `build_deploy.py`.
- `SwaggerContractTests.cs`: OpenAPI paths + Admin security/Idempotency-Key assertions.

### Endpoints
| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/metro/map?operatorCode=` | anonymous | One-request map init: active stations, lines, verified geometry, interchange flags, count of unlocated stations |
| GET | `/api/v1/metro/stations/search?q=&lineId=&operatorCode=` | anonymous | Name/code partial, case-insensitive; empty query → `total:0`; max 50 results |
| GET | `/api/v1/metro/stations/{stationId}?operatorCode=` | anonymous | Station detail; `400` for empty GUID, `404` for unknown |
| GET | `/api/v1/metro/lines/{lineId}?operatorCode=` | anonymous | Line detail + geometry list (`hasGeometry`) |
| GET | `/api/v1/metro/lines/{lineId}/stations?operatorCode=` | anonymous | Ordered stations (direction, sequence) with interchange flags |
| PUT | `/api/v1/admin/metro/lines/{lineId}/geometry` | `Admin` | Upsert verified GeoJSON LineString; audited; idempotency key |
| PUT | `/api/v1/admin/metro/lines/{lineId}/color` | `Admin` | `#RRGGBB` colour; audited; idempotency key |

Trip/journey search is **not duplicated**: the frontend must call `GET /api/v1/journeys?originStationId=&destinationStationId=&operatorCode=`.

### Example — `GET /api/v1/metro/map` (abridged)
```json
{
  "operatorCode": "DEMO-METRO",
  "dataAsOf": "2026-11-30T10:00:00Z",
  "stations": [{
    "id": "...", "code": "DEMO-L1-S01", "name": "Cát Linh",
    "latitude": 21.0, "longitude": 105.8,
    "stationType": "ELEVATED", "status": "ACTIVE", "isInterchange": false,
    "lines": [{ "lineId": "...", "lineCode": "DEMO-L1", "lineName": "Cát Linh - Hà Đông", "direction": 0, "sequenceNo": 1 }]
  }],
  "lines": [{ "id": "...", "code": "DEMO-L1", "name": "Cát Linh - Hà Đông", "color": "#112233",
              "status": "ACTIVE", "hasGeometry": true, "stops": [ ... ] }],
  "geometries": [{ "lineId": "...", "direction": 0, "type": "LineString",
                   "coordinates": [[105.8, 21.0], [106.0, 21.1]],
                   "source": "VERIFIED_IMPORT", "updatedAt": "..." }],
  "stationsWithoutCoordinates": 0
}
```
Coordinates are **GeoJSON order `[lng, lat]`**; station `latitude`/`longitude` are separate numeric fields — flip when passing to VietMap GL JS.

### Frontend integration contract (React developer guide)
1. `npm install @vietmap/vietmap-gl-js` and put the **domain-restricted Tilemap key** in `VITE_VIETMAP_TILEMAP_KEY` (never a Services key). Initialise:
   `new vietmapgl.Map({ container, style: \`https://maps.vietmap.vn/maps/styles/tm/style.json?apikey=${key}\`, center:[lng,lat], zoom:13 })`.
2. Fetch `/api/v1/metro/map` once; add stations as a `geojson` source of `Point`s and lines/`geometries` as `LineString` sources **inside `map.on('load')`**; style with `addLayer({type:'line', paint:{'line-color': line.color}})`. Use `getSource(id).setData()` on refresh; never mutate source data in place.
3. Selected station: highlight via a separate layer filter or marker. Use `Popup.setText()` for any Metro text (VietMap docs warn `setHTML` is unsanitized).
4. Autocomplete/search: call **our** `/api/v1/metro/stations/search`, not VietMap autocomplete — station identity must stay in Metro's dataset. Only use VietMap autocomplete/reverse/routing in a future “navigate to station” feature, through a backend proxy if a Services key is required.
5. Trips: call existing `/api/v1/journeys`; highlight returned legs/stations using the map overview IDs.
6. Missing coordinates: skip stations with `latitude === null || longitude === null` rather than plotting `[0,0]`.

### Adding/updating data (no code change)
- **Station**: use existing `POST /api/v1/admin/stations` and set latitude/longitude; run `GET /api/v1/metro/stations/{id}` to verify.
- **Line**: `POST /api/v1/admin/lines`; set colour via `PUT /api/v1/admin/metro/lines/{id}/color`.
- **Ordered stops**: existing `/api/v1/admin/lines/{id}/stations` endpoints.
- **Railway geometry**: import a *verified* GeoJSON LineString (no station-to-station interpolation):
  ```
  PUT /api/v1/admin/metro/lines/{lineId}/geometry
  Idempotency-Key: <uuid>
  { "direction":0, "source":"VERIFIED_IMPORT", "notes":"dataset v1", "reason":"Import verified alignment",
    "geometry":{"type":"LineString","coordinates":[[105.8,21.0],[106.0,21.1]]} }
  ```
  Validation rejects wrong `type`, <2 or >5000 points, malformed pairs and out-of-range values with `400 INVALID_GEOMETRY`. Writes are audited and invalidate the cache through `metro.operation_revisions`.

## Stage 5 — Validation performed
- `python infra/database/build_deploy.py` + `--check`: deploy.sql matches migration sources (018 included).
- Fresh local PostgreSQL: `deploy.sql` + `09_verify.sql` → rc=0 (only expected `NOTICE` for idempotent `DROP CONSTRAINT`/`DROP TRIGGER`).
- `dotnet build backend/Metro.sln -c Release --warnaserror`: **0 warning / 0 error**.
- Unit: **239 passed** · Integration: **183 passed, 0 failed, 0 skipped** on a dedicated `metro_test_*` PostgreSQL.
- New tests cover: active/inactive stations, missing coordinates, interchange across 2 lines, ordered stops, valid/missing geometry, malformed geometry, partial/case-insensitive search, empty search, invalid/unknown IDs, 401/403, idempotency replay, audit records, no credentials in logs.

## Stage 6 — Known limitations & remaining work
- **No real station coordinates or rail geometry are shipped.** `demo_seed.sql` stations have NULL coordinates; this change does **not** invent them. The map will show an empty/partial overlay until verified data is imported with the endpoints above.
- `Station` has no address, description or entrance/exit fields; not fabricated. Adding them needs a separate, justified migration.
- No PostGIS/spatial index: current dataset size does not justify the dependency; geometry is validated GeoJSON. Re-evaluate for large datasets (VietMap's own docs recommend MVT tiles for 10k+ points).
- No VietMap service call or backend proxy yet: no current requirement; Services key remains backend-only and unused. Tilemap key is for the future React map with domain restriction.
- Frontend map component (VietMap GL JS) is **not** implemented here — this task is backend integration + contract. FE-01/UI work remains separate.
- Production migration 018 still needs the team's normal backup + authorisation procedure; only dedicated test databases were used in this work.
