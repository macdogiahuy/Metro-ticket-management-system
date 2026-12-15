# Deployment (original README topology)

Frontend: Cloudflare Pages. Backend: Render (Docker). Database: Neon PostgreSQL.
Redis: Upstash (optional). Secrets live in provider settings, never in Git.

## 1. Database (one controlled release step)

```bash
DATABASE_URL_UNPOOLED='postgresql://...' psql -v ON_ERROR_STOP=1 \
  -d "$DATABASE_URL_UNPOOLED" -f infra/database/deploy.sql
psql -v ON_ERROR_STOP=1 -d "$DATABASE_URL_UNPOOLED" -f infra/database/scripts/09_verify.sql
```

See `infra/database/documentation/DEPLOYMENT_GUIDE.md` before applying production
migrations. Schema changes are forward-only.

## 2. Backend on Render

Blueprint: `render.yaml` at the repository root. It builds `backend/Dockerfile`
with context `./backend` and serves on port `8080` with health check
`GET /health/live`.

Fill every `sync: false` variable in the Render dashboard from
`backend/.env.example`. At minimum:

- `DATABASE_URL` (Neon pooled URI)
- `Jwt__SigningKey` (stable 32+ byte base64)
- `Payment__TmnCode`, `Payment__HashSecret` (VNPay sandbox)
- `Payment__ReturnUrl` (frontend result page origin)
- `Payment__IpnUrl` = `https://<render-service>.onrender.com/api/v1/webhooks/vnpay`
- `TicketQr__ActiveKeyId` = `v1` and `TicketQr__Keys__v1` (stable 32+ byte base64)
- `Frontend__AllowedOrigins` = exact Cloudflare Pages origin
- `AWS_*` from `neon deploy` if QR/breach images are used
- `VietMap__ServicesKey` (backend-only; search/routes)

## 3. Frontend on Cloudflare Pages

Build settings:

- Root directory: `frontend`
- Build command: `npm ci && npm run build`
- Output directory: `dist`
- Node version: from `frontend/package.json` (Node 20+)

Build-time variables from `frontend/.env.example`:

- `VITE_API_BASE_URL` = the public Render backend URL (no trailing slash)
- `VITE_OPERATOR_CODE`, `VITE_PRODUCT_CODE_SINGLE`, `VITE_PRODUCT_CODE_DAY`,
  `VITE_PRODUCT_CODE_MONTHLY` as needed
- `VITE_VIETMAP_TILEMAP_KEY` = public tile key, domain-restricted

`frontend/public/_redirects` keeps client-side routes working after refresh.
Never put the VietMap services key, JWT key, DB URL or VNPay secret into a
`VITE_*` variable.

## 4. VNPay sandbox registration

- IPN URL: `https://<render-service>.onrender.com/api/v1/webhooks/vnpay`
- Return URL: `https://<pages-project>.pages.dev/payment/result`

The IPN must be publicly reachable; `localhost` will not work.

## 5. Post-deploy smoke check

1. `GET https://<render-service>.onrender.com/health/live` → 200.
2. Sign in, create a booking, confirm the price, start payment, open the
   VNPay sandbox checkout URL.
3. Pay in sandbox; confirm the order becomes `PAID`, then `ISSUED`, and
   `GET /api/v1/tickets/{id}/qr` returns `image/png`.
4. Confirm duplicate IPN callbacks do not issue duplicate tickets.
