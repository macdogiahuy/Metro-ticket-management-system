# Deployment Audit — Metro Ticket Management System

Date: 2026-12-15. Audited commit: `04d21c3` (`origin/main`).

## 1. Architecture found

| Area | Finding |
|---|---|
| Monorepo root | npm workspace-style root; only a convenience `build`/`dev` script that delegates to `frontend`. |
| Frontend | `frontend/`, React 19 + TypeScript + Vite 8 + Vitest 5, npm with `package-lock.json`. |
| Backend | `backend/`, ASP.NET Core 9 (`net9.0`), `backend/Metro.sln`, SDK pinned in `backend/global.json` to `9.0.320` with `latestMajor` roll-forward. |
| Database | Neon PostgreSQL; libpq URI read from `DATABASE_URL`, translated to Npgsql by `NeonConnectionString.Resolve`; fallback `ConnectionStrings:DefaultConnection`. |
| Containerization | `backend/Dockerfile` (multi-stage .NET 9, non-root, port 8080). No frontend Dockerfile. No `.dockerignore` before this work. |
| Existing deploy config | `render.yaml` and `docs/deployment/DEPLOYMENT.md` target Render + Cloudflare Pages. They are preserved; AWS config is additive. |
| CI | GitHub Actions: `backend-ci.yml`, `frontend-ci.yml`, `qa-newman-ci.yml`. All required checks pass on `main`. |

## 2. Runtime / build commands verified locally

Environment used: Node `v24.14.1`, npm `11.6.0`, .NET `9.0.320`, Docker `29.6.2`.

- `dotnet build backend/Metro.sln -c Release --warnaserror` — PASS (0 warnings, 0 errors).
- `dotnet test backend/tests/Metro.UnitTests/Metro.UnitTests.csproj -c Release --no-build` — PASS (244 tests).
- `cd frontend && npm ci` — PASS (npm reports audit findings; see issues).
- `npm run typecheck` — PASS.
- `npm run lint` — PASS.
- `npm test -- --run` — PASS (141 tests, 11 files).
- `npm run build` — PASS, output `frontend/dist`.

Integration tests require a dedicated PostgreSQL database (`METRO_TEST_POSTGRES_*`) and are covered by CI; they were not re-run in this audit.

## 3. API / auth / CORS facts relevant to deployment

- Health: `GET /health/live` returns 200 without DB dependency; `GET /health` probes DB and object storage and can return 503. App Runner health check should use `/health/live`.
- API prefix: `/api/v1/**`. Public groups include auth, catalog, fares, metro map, payments webhook; protected groups use policies `Passenger`, `StationStaff`, `Admin`, `StaffOrAdmin`.
- JWT: issuer `metro-api`, audience `metro-web`, signing key required in Production (`Jwt__SigningKey`); Development generates an ephemeral key.
- CORS: `Frontend__AllowedOrigins` is a comma-separated list; default is `http://localhost:5173`. Must include exact frontend origins (`https://yourdomain.com`, `https://www.yourdomain.com`).
- VNPay webhook: `GET|POST /api/v1/webhooks/vnpay`; IPN URL must be public HTTPS.
- Migrations through `023_gate_devices.sql` are embedded in `infra/database/deploy.sql`. Do not re-run destructive migrations.

## 4. Deployment mapping (target)

| Component | Target | Notes |
|---|---|---|
| Frontend | AWS Amplify Hosting | App root = repository root, build spec `amplify.yml`, output `frontend/dist`. Env `VITE_API_BASE_URL` must be set at build time to `https://api.yourdomain.com`. |
| Backend | AWS App Runner | Docker source, container port 8080, health check `/health/live`, env/secrets from Secrets Manager or SSM Parameter Store. |
| Database | Existing Neon PostgreSQL | Use pooled `DATABASE_URL`; `sslmode=require`. No schema changes from deploy. |
| DNS | Existing purchased domain | Root + `www` → Amplify; `api` → App Runner. Exact DNS values must come from AWS. |
| HTTPS | AWS-managed certificates | Amplify and App Runner custom domains provision certificates. |

## 5. Missing configuration / blockers before real deployment

1. **AWS access**: account ID, region, IAM permissions (or an OIDC role for CI), and explicit approval to create billable resources.
2. **Domain**: actual registered domain name and DNS hosting/access. The brief says `yourdomain.com` as a placeholder; no real value is present in the repo.
3. **Secrets**: production values for `DATABASE_URL`, `Jwt__SigningKey`, `Payment__TmnCode`, `Payment__HashSecret`, `TicketQr__Keys__v1`, SMTP (if enabled), `AWS_*` object storage, and `VietMap__ServicesKey`. None may be committed.
4. **VNPay**: register `https://api.yourdomain.com/api/v1/webhooks/vnpay` as IPN and `https://yourdomain.com/payment/result` as return URL in the VNPay sandbox console.
5. **Frontend product codes**: `VITE_PRODUCT_CODE_*` must match published products in the production database.
6. **npm audit**: `npm ci` reported advisories; review and patch in a separate change before production if severity is material.

## 6. Risks / decisions

- Use the existing multi-stage Dockerfile rather than App Runner's Node/.NET buildpack: it is reproducible and already runs as a non-root user. Its restore step was narrowed to `src/Metro.API/Metro.API.csproj` because `dotnet restore Metro.sln` failed in-container: test projects are excluded by `.dockerignore` and were not copied.
- Keep App Runner port 8080 to match `ASPNETCORE_URLS` in the image; do not rely on App Runner's `PORT` remapping.
- Added `UseForwardedHeaders()` for `X-Forwarded-For` / `X-Forwarded-Proto`. Without it, App Runner's TLS-terminating proxy makes the app see `http`, which can cause HTTPS-redirect loops and wrong client IPs for rate limiting.
- Keep `/health/live` as the health check so an object-storage or DB outage does not cause App Runner to replace healthy instances.
- Do not add AWS credentials to GitHub secrets without user-provided values; workflows must use OIDC role assumption once the role exists.
- Existing `render.yaml` is left in place for backward compatibility and is not used by AWS.

## 7. Safe work completed in this phase

- Added `amplify.yml`, `backend/.dockerignore`, and fixed the Dockerfile restore step.
- Added `UseForwardedHeaders()` in `Program.cs` for App Runner TLS termination.
- Added AWS deployment documentation set under `docs/deployment/`.
- Verified local builds/tests, Docker image build, and container `/health/live` (see `AWS_DEPLOYMENT_GUIDE.md`).
- No AWS resource, DNS record, secret value, or production data was created or modified.
