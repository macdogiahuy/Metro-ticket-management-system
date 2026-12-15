# Environment Variables — AWS Deployment

## Rule

No secret value is committed. This file lists **names and where they are set**. Values come from the user/secret store.

## Frontend (AWS Amplify build-time variables)

Set in Amplify → App settings → Environment variables. Vite inlines `VITE_*` at build time, so changing them requires a rebuild.

| Name | Example / source | Required | Secret? |
|---|---|---|---|
| `VITE_API_BASE_URL` | `https://api.yourdomain.com` | Yes | No |
| `VITE_OPERATOR_CODE` | operator code used by public endpoints | No | No |
| `VITE_PRODUCT_CODE_SINGLE` | e.g. `SINGLE_TRIP` | Yes for booking | No |
| `VITE_PRODUCT_CODE_DAY` | e.g. `DAY` | No | No |
| `VITE_PRODUCT_CODE_WEEK` | e.g. `WEEK` | No | No |
| `VITE_PRODUCT_CODE_MONTHLY` | e.g. `MONTH` | No | No |
| `VITE_VIETMAP_TILEMAP_KEY` | public tile key, domain restricted | No (map falls back to schematic) | Public client key; restrict by domain |

**Never** put `DATABASE_URL`, JWT keys, VNPay secret, VietMap services key, SMTP credentials or `AWS_SECRET_ACCESS_KEY` in a `VITE_*` variable.

## Backend (AWS App Runner)

Set in App Runner → Configuration → Environment variables. For secret values, create the secret in AWS Secrets Manager or SSM Parameter Store and paste the **ARN** as the value; App Runner resolves it at runtime.

| Name | Example / source | Required | Secret store |
|---|---|---|---|
| `ASPNETCORE_ENVIRONMENT` | `Production` | Yes | Plain |
| `ASPNETCORE_URLS` | `http://+:8080` | Yes (image default already sets it) | Plain |
| `DATABASE_URL` | Neon pooled libpq URI with `sslmode=require` | Yes | Secrets Manager / SSM |
| `DATABASE_URL_UNPOOLED` | Neon direct URI (migrations/tooling) | No in app | Secrets Manager / SSM |
| `Redis__ConnectionString` | Upstash/ElastiCache Redis URL | No (Redis non-authoritative) | Secrets Manager / SSM |
| `Jwt__Issuer` | `metro-api` | Yes | Plain |
| `Jwt__Audience` | `metro-web` | Yes | Plain |
| `Jwt__SigningKey` | stable base64 key, >=32 bytes | Yes in Production | Secrets Manager / SSM |
| `Frontend__AllowedOrigins` | `https://yourdomain.com,https://www.yourdomain.com` | Yes | Plain |
| `Payment__Provider` | `VNPAY_SANDBOX` | Yes | Plain |
| `Payment__BaseUrl` | `https://sandbox.vnpayment.vn/paymentv2/vpcpay.html` | Yes | Plain |
| `Payment__TmnCode` | from VNPay sandbox | Yes | Secrets Manager / SSM |
| `Payment__HashSecret` | from VNPay sandbox | Yes | Secrets Manager / SSM |
| `Payment__ReturnUrl` | `https://yourdomain.com/payment/result` | Yes | Plain |
| `Payment__IpnUrl` | `https://api.yourdomain.com/api/v1/webhooks/vnpay` | Yes | Plain |
| `TicketQr__ActiveKeyId` | `v1` | Yes | Plain |
| `TicketQr__Keys__v1` | stable base64 key, >=32 bytes | Yes | Secrets Manager / SSM |
| `TicketQr__WorkerEnabled` | `true` | Yes | Plain |
| `GateEmail__WorkerEnabled` | `false` initially | No | Plain |
| `GateEmail__Host`, `__Port`, `__EnableSsl`, `__From`, `__UserName`, `__Password`, `__KeyRingPath` | SMTP settings | Only if email worker enabled | Secrets Manager / SSM for password |
| `ObjectStorage__Bucket` | `assets` (Neon bucket) | No | Plain |
| `AWS_ENDPOINT_URL_S3` | Neon S3 endpoint | Only if QR images enabled | Secrets Manager / SSM |
| `AWS_REGION` | e.g. `ap-southeast-1` | Only if storage enabled | Plain |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Neon object-storage credentials | Only if storage enabled | Secrets Manager / SSM |
| `VietMap__ServicesKey` | services key for search/routes | Only if backend proxy used | Secrets Manager / SSM |

## Naming convention for secrets

Suggested secret names in us-east-1/ap-southeast-1 (create only after approval):

- `/metro/prod/DATABASE_URL`
- `/metro/prod/JWT_SIGNING_KEY`
- `/metro/prod/VNPAY_TMN_CODE`, `/metro/prod/VNPAY_HASH_SECRET`
- `/metro/prod/TICKET_QR_KEY_V1`
- `/metro/prod/NEON_AWS_ACCESS_KEY_ID`, `/metro/prod/NEON_AWS_SECRET_ACCESS_KEY`
- `/metro/prod/VIETMAP_SERVICES_KEY`

Grant the App Runner instance role `ssm:GetParameter` / `secretsmanager:GetSecretValue` only for these paths. Use an OIDC role for CI, never long-lived AWS access keys in GitHub.
