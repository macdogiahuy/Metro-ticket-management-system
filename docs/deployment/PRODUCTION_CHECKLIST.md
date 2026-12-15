# Production Checklist — AWS

Mark each item only after observing evidence. Do not claim deployment success without verification.

## Pre-deploy

- [ ] `main` contains only reviewed changes; all required GitHub checks pass.
- [ ] AWS account, region and approvals confirmed.
- [ ] Secrets created in Secrets Manager / SSM; no plaintext in Git.
- [ ] Existing Neon database reachable; `DATABASE_URL` uses pooled endpoint with `sslmode=require`.
- [ ] No destructive migration executed. Migrations `001`–`023` already present.
- [ ] VNPay sandbox IPN/return URLs registered for the production domains.
- [ ] Domain owner/DNS access confirmed; email DNS records left untouched.

## Deploy

- [ ] Amplify app connected to `main`, root `amplify.yml`, output `frontend/dist`.
- [ ] Amplify environment variables set (see `ENVIRONMENT_VARIABLES.md`).
- [ ] ECR image built with git SHA tag; App Runner service updated to that tag.
- [ ] App Runner container port `8080`, health check `/health/live`.
- [ ] CloudWatch logs enabled and readable.

## Post-deploy verification

### Availability / network

- [ ] `https://yourdomain.com` → React app loads.
- [ ] `https://www.yourdomain.com` → same app, no redirect loop.
- [ ] React Router deep link refresh returns the app (via `frontend/public/_redirects`).
- [ ] `https://api.yourdomain.com/health/live` → 200 JSON `{"status":"healthy"}`.
- [ ] Browser devtools show no CORS errors from `Frontend__AllowedOrigins`.

### Database / API / auth

- [ ] `GET /api/v1/lines` and `/api/v1/stations` return catalog data.
- [ ] Login works; protected endpoints return 401 without a token and 200/403 with the right role.
- [ ] Admin endpoints reject passenger tokens.

### Business flows (sandbox only)

- [ ] Create booking → confirm price → payment creates a VNPay sandbox checkout URL.
- [ ] VNPay sandbox payment → IPN received → order `PAID` → ticket issued → `ISSUED`.
- [ ] QR endpoint returns `image/png`; gate lookup validates the QR once and rejects replay.
- [ ] Duplicate IPN callback issues no duplicate ticket.
- [ ] No real financial transaction performed.

### HTTPS / DNS

- [ ] Browsers show valid certificates on all three domains.
- [ ] `dig`/`nslookup` confirms root, `www`, `api` records match AWS-provided values.
- [ ] App Runner custom domain status `Active`.

## Final report template

| Component | Status | URL |
|---|---|---|
| Frontend | Pending / Success / Failed | https://yourdomain.com |
| Backend | Pending / Success / Failed | https://api.yourdomain.com |
| Neon Database | Pending / Connected / Failed | — |
| Custom Domain | Pending / Active / Failed | — |
| HTTPS | Pending / Active / Failed | — |
| CI/CD | Pending / Active / Failed | — |
