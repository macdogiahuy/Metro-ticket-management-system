# Rollback Guide — AWS Deployment

## Principles

- The database is **forward-only**. Do not restore or reverse applied migrations automatically. Use a reviewed compensating migration if a schema change must be undone.
- Roll back application code, not data.
- Always keep the previous known-good image tag (git SHA) in ECR and the previous Amplify deployment ID.

## Frontend rollback (Amplify)

1. Amplify console → app → **Deployments**.
2. Find the last successful deployment before the bad release.
3. Choose **Redeploy this version**.
4. Verify `https://yourdomain.com` and `https://www.yourdomain.com` serve the expected UI.
5. If the bad release came from a `main` commit, revert that commit in Git so automatic deployment does not reintroduce it.

## Backend rollback (App Runner)

1. App Runner console → service → **Deployment** history; identify the previous active image tag.
2. Trigger a new deployment using the previous ECR image tag, or run the CI job with the previous SHA.
3. Wait until service status is `Running` and `/health/live` returns 200.
4. Re-run the API smoke checks from `PRODUCTION_CHECKLIST.md`.

## Secret-related rollback

- If a secret rotation breaks the service, re-point the App Runner env var to the previous secret version/ARN and redeploy the service.
- Rotate `Jwt__SigningKey` only with a planned session invalidation; changing it logs out all users.
- Changing `TicketQr__Keys__v1` invalidates previously issued QR tokens; coordinate with ticket holders.

## Database incident

1. Stop new writes at the application layer if data corruption is suspected.
2. Take a snapshot/backup through Neon tooling before any repair.
3. Apply a reviewed compensating migration; never delete financial/ticket history.
4. Record the incident and the exact migration checksums applied.

## Verification after rollback

- `/health/live` 200 on the API domain.
- Frontend root/www load and can call the API (no CORS errors).
- Login, fare quote, sandbox payment, ticket issuance and QR validation still pass smoke checks.
