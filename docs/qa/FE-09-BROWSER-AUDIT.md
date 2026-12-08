# FE-09 authenticated browser audit

This scenario audits the three guarded workspaces through the real login form. It does not inject tokens, change `AccessGate`, or persist credentials in the browser.

## Preconditions

- Start the local FE at `http://localhost:5173` and the local BE at the configured development URL.
- Configure `VITE_API_BASE_URL` to the running local BE before starting Vite. The browser origin used by `FE09_BASE_URL` must also be listed in BE `Frontend:AllowedOrigins` (the local default is `http://localhost:5173`). Keep these addresses aligned; a CORS-blocked login is not an authentication failure.
- Prepare three non-production, email-verified QA accounts:
  - Passenger: role `Passenger` for `/app/tickets`.
  - Station staff: role `StationStaff` for `/staff/gate`.
  - Admin: role `Admin` for `/admin/reports`.
- Staff and admin accounts must have an active membership in `metro.operator_accounts`; otherwise `AccessGate` intentionally shows the operator membership error.
- Use an isolated QA database. Do not use real passenger data or production credentials. The browser test never prints the supplied email/password.

The public registration flow can create a Passenger in Development and displays the development email verification code. It does not grant staff/admin roles. Create those QA identities through the approved local seed/admin process; do not change roles by editing browser state.

## Run

In PowerShell, enter each QA account through the secure credential prompt. The values are scoped to this shell process and are removed after the run:

```powershell
function Set-Fe09Credential([string]$Role) {
  $credential = Get-Credential -Message "FE-09 QA account: $Role"
  [Environment]::SetEnvironmentVariable("FE09_${Role}_EMAIL", $credential.UserName, "Process")
  [Environment]::SetEnvironmentVariable("FE09_${Role}_PASSWORD", $credential.GetNetworkCredential().Password, "Process")
}

Set-Fe09Credential PASSENGER
Set-Fe09Credential STAFF
Set-Fe09Credential ADMIN
$env:FE09_REQUIRE_AUTH = '1'
npm run test:fe09:a11y

@('FE09_PASSENGER_EMAIL','FE09_PASSENGER_PASSWORD','FE09_STAFF_EMAIL','FE09_STAFF_PASSWORD','FE09_ADMIN_EMAIL','FE09_ADMIN_PASSWORD','FE09_REQUIRE_AUTH') |
  ForEach-Object { Remove-Item "Env:$_" -ErrorAction SilentlyContinue }
Remove-Item Function:Set-Fe09Credential -ErrorAction SilentlyContinue
```

Run the command from `frontend/`. `FE09_REQUIRE_AUTH=1` makes missing credentials or a redirect back to `/login` fail the audit instead of silently skipping the protected screen.

## Expected result

- All 14 target routes reach their intended screen; `authRequired`, `notReady`, `overflows`, and serious/critical `violations` are empty.
- Each route fits 375, 768, and 1440 px without horizontal overflow.
- Keyboard focus is visible after pressing Tab.
- axe reports no serious or critical WCAG 2.1 A/AA violations.
- `frontend/tests/resource-state.test.tsx` verifies loading, empty, error/retry, and success announcement roles. Run the full `npm test` suite for the surrounding feature-flow checks.

If authentication fails, first check the account's role, email verification, and (for staff/admin) active operator membership. Do not copy credentials, tokens, or personal data into test output or issue comments.
