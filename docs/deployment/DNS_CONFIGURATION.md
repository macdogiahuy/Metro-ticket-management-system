# DNS Configuration — Custom Domain

> Do not proceed until the real domain name and DNS access are provided. The strings `yourdomain.com` below are placeholders from the brief. Use **exactly** the record values AWS displays; never copy values from another deployment.

## Target mapping

| Record | Type | Target |
|---|---|---|
| `yourdomain.com` | Amplify-provided root record (A/ALIAS or CNAME as shown by Amplify) | Amplify app |
| `www.yourdomain.com` | CNAME | Amplify-provided `*.amplifyapp.com` value |
| `api.yourdomain.com` | CNAME | App Runner-provided `*.awsapprunner.com` value |
| `_<token>.yourdomain.com` | TXT | App Runner domain verification value (AWS-generated) |

## Steps

### 1. Amplify frontend domain

1. Amplify console → the app → **Domain management** → **Add domain**.
2. Enter `yourdomain.com`.
3. Configure subdomains: root and `www`.
4. Amplify shows the exact DNS records and provisions HTTPS certificates.
5. Add those records in the domain's DNS host. Do **not** change MX/TXT records used for email.
6. Wait for verification and SSL provisioning; confirm both `https://yourdomain.com` and `https://www.yourdomain.com` load the React app.

### 2. App Runner custom domain

1. App Runner console → the service → **Custom domains** → **Add custom domain**.
2. Enter `api.yourdomain.com`.
3. AWS supplies a CNAME target and a TXT verification record.
4. Add both records exactly as shown in DNS.
5. Wait for certificate provisioning and status `Active`.
6. Confirm `https://api.yourdomain.com/health/live` returns HTTP 200.

### 3. Application wiring after DNS is active

- Amplify environment variable `VITE_API_BASE_URL=https://api.yourdomain.com`, then rebuild.
- App Runner `Frontend__AllowedOrigins=https://yourdomain.com,https://www.yourdomain.com`.
- `Payment__ReturnUrl=https://yourdomain.com/payment/result`.
- `Payment__IpnUrl=https://api.yourdomain.com/api/v1/webhooks/vnpay`.

## Required user input before this phase

1. Real registered domain.
2. DNS hosting provider/account access (or someone to add the records).
3. Confirmation that existing email DNS records must remain untouched.
4. Explicit approval to change production DNS.
