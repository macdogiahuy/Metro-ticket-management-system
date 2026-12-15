# AWS Deployment Guide — Amplify + App Runner

This guide records the safe preparation and the exact manual steps that remain. It does **not** claim any AWS deployment has happened.

## Current state

| Stage | Status |
|---|---|
| Repository analysis | Done (`DEPLOYMENT_AUDIT.md`) |
| `amplify.yml` | Added (root build spec, output `frontend/dist`) |
| SPA fallback | Present at `frontend/public/_redirects` (`/*  /index.html  200`) |
| Backend Dockerfile | Present; `.dockerignore` added |
| Local frontend build | PASS (`frontend/dist`) |
| Local backend build + unit tests | PASS |
| Local Docker build + container `/health/live` | PASS after Dockerfile restore fix |
| AWS resources | Not created (awaiting credentials + approval) |
| DNS / HTTPS | Not configured (awaiting real domain + DNS access) |

## Local validation performed

```bash
# Backend
dotnet build backend/Metro.sln -c Release --warnaserror
dotnet test backend/tests/Metro.UnitTests/Metro.UnitTests.csproj -c Release --no-build

# Frontend
cd frontend
npm ci
npm run typecheck
npm run lint
npm test -- --run
npm run build          # produces dist/

# Container
docker build -f backend/Dockerfile -t metro-api:local backend
docker run -d --name metro-api-local -p 5080:8080 \
  -e ASPNETCORE_ENVIRONMENT=Development \
  -e 'ConnectionStrings__DefaultConnection=Host=localhost;Port=5432;Database=metro;Username=smoke;Password=smoke' \
  metro-api:local
curl -fsS -H 'X-Forwarded-Proto: https' http://127.0.0.1:5080/health/live
docker rm -f metro-api-local
```

Result observed: HTTP 200 `{"status":"healthy"}` with no `Location` header when `X-Forwarded-Proto: https` is sent. A connection string is required at startup even though `/health/live` does not open a DB connection; the value above is a smoke-test placeholder only.

`GET /health/live` is the App Runner health check target. `GET /health` additionally probes Neon and object storage and may return 503; do not use it as the App Runner health check.

## Phase 5 — Frontend on AWS Amplify (manual, requires access)

1. Sign in to AWS console → **Amplify** → **New app** → **Host a web app** → connect GitHub repository `macdogiahuy/Metro-ticket-management-system`.
2. Select branch `main`.
3. Set app root directory to the **repository root**. Amplify will use the root `amplify.yml`.
4. Build settings are already in `amplify.yml`:
   - `npm ci --prefix frontend`
   - `npm run build --prefix frontend`
   - artifact base directory `frontend/dist`.
5. Add build-time environment variables (no secret values in Git):
   - `VITE_API_BASE_URL=https://api.yourdomain.com`
   - `VITE_OPERATOR_CODE` (if the deployment serves one operator)
   - `VITE_PRODUCT_CODE_SINGLE`, `VITE_PRODUCT_CODE_DAY`, `VITE_PRODUCT_CODE_WEEK`, `VITE_PRODUCT_CODE_MONTHLY`
   - `VITE_VIETMAP_TILEMAP_KEY` (public tile key, domain restricted)
6. Enable automatic deployments on push to `main`.
7. Verify the generated `amplifyapp.com` URL before mapping the custom domain.

## Phase 5 — Backend on AWS App Runner (manual, requires access)

1. Push the backend image to ECR (tag with the git SHA for immutable rollback):
   ```bash
   aws ecr get-login-password --region <REGION> | docker login --username AWS --password-stdin <ACCOUNT>.dkr.ecr.<REGION>.amazonaws.com
   docker build -f backend/Dockerfile -t <ACCOUNT>.dkr.ecr.<REGION>.amazonaws.com/metro-api:<SHA> backend
   docker push <ACCOUNT>.dkr.ecr.<REGION>.amazonaws.com/metro-api:<SHA>
   ```
2. Create an App Runner service from that ECR image:
   - Port: `8080` (matches `ASPNETCORE_URLS` in the Dockerfile).
   - Health check path: `/health/live`, interval 10s, timeout 5s, healthy threshold 1, unhealthy threshold 5.
   - CPU/memory: start with the smallest supported tier; scale only with evidence.
3. Configure environment variables and secrets (see `ENVIRONMENT_VARIABLES.md`). For secrets, put the **ARN** from Secrets Manager / SSM Parameter Store directly in the App Runner env var value; do not paste plaintext values.
4. Set `Frontend__AllowedOrigins=https://yourdomain.com,https://www.yourdomain.com`.
5. Enable CloudWatch logs for the service.
6. Verify the default `*.awsapprunner.com` URL: `GET /health/live` → 200.

## Phase 4 — Database and security

- Keep the existing Neon PostgreSQL database. Use the pooled `DATABASE_URL` value with `sslmode=require`; `NeonConnectionString.Resolve` translates the libpq URI for Npgsql.
- Set `ASPNETCORE_ENVIRONMENT=Production`. Production requires `Jwt__SigningKey` (the app refuses to start without it).
- Do not run migrations automatically from App Runner. migrations `001`–`023` are already embedded in `infra/database/deploy.sql`; apply only through the controlled release described in `infra/database/documentation/DEPLOYMENT_GUIDE.md`, with explicit authorization.
- Store `DATABASE_URL`, `Payment__HashSecret`, `Jwt__SigningKey`, `TicketQr__Keys__v1`, SMTP password and `VietMap__ServicesKey` in AWS Secrets Manager or SSM Parameter Store.

## Phase 6 — Custom domain

Follow `DNS_CONFIGURATION.md`. Amplify supplies the root/www CNAME values; App Runner supplies the `api` CNAME and a TXT verification record. Use exactly the values AWS shows. Do not modify any existing email DNS records.

## Phase 7 — Post-deploy verification

See `PRODUCTION_CHECKLIST.md`. Do not perform real financial transactions; use VNPay sandbox only.
