# CI/CD Guide — AWS Deployment

## Existing validation (already active)

| Workflow | Trigger | Checks |
|---|---|---|
| `.github/workflows/backend-ci.yml` | backend/infra changes | Release build, SQL deploy check, unit + PostgreSQL integration tests |
| `.github/workflows/frontend-ci.yml` | frontend changes | typecheck, lint, unit/component tests, production build |
| `.github/workflows/qa-newman-ci.yml` | API QA changes | 6-scenario Newman regression against seeded PostgreSQL |

All three are required checks and pass on `main`. Deployment must never bypass them.

## Frontend delivery (AWS Amplify)

- Amplify GitHub integration is the deployment mechanism; no custom GitHub Actions deploy job is required.
- Connect the repository with branch `main`, app root = repository root, build spec `amplify.yml`.
- Automatic deployments on push to `main` are enabled in Amplify settings.
- Build-time variables are listed in `ENVIRONMENT_VARIABLES.md`. Changing them rebuilds the frontend.

## Backend delivery (AWS App Runner)

App Runner deploys an ECR image. A GitHub Actions job should run only after validation passes and only on `main`, using OIDC (no static AWS keys). Enable it after the user provides the IAM role ARN and explicitly approves deployments.

Skeleton (not enabled in this repository yet):

```yaml
name: aws-app-runner-deploy
on:
  push:
    branches: [main]
    paths: ['backend/**', 'infra/database/**', '.github/workflows/aws-app-runner-deploy.yml']
permissions:
  id-token: write
  contents: read
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: aws-actions/configure-aws-credentials@v4
        with:
          role-to-assume: ${{ vars.AWS_DEPLOY_ROLE_ARN }}
          aws-region: ${{ vars.AWS_REGION }}
      - uses: aws-actions/amazon-ecr-login@v2
      # build, tag with ${GITHUB_SHA}, push, then call UpdateService
```

Required IAM permissions for that role: `ecr:GetAuthorizationToken`, `ecr:BatchCheckLayerAvailability`, `ecr:PutImage`, `ecr:InitiateLayerUpload`, `ecr:UploadLayerPart`, `ecr:CompleteLayerUpload`, `apprunner:UpdateService`, `iam:PassRole` (scoped to the App Runner instance role), and read access to the named secrets.

## Order of operations

1. Push approved change to `main`.
2. Wait for all required GitHub checks.
3. Amplify rebuilds frontend automatically from `main`.
4. Backend image is built/tagged with git SHA and pushed to ECR.
5. App Runner service is updated to that image tag.
6. Run `PRODUCTION_CHECKLIST.md`.

## Guardrails

- No deployment from feature branches to production.
- No plaintext secrets in workflows, `amplify.yml`, Docker image, or repository.
- Database migrations are a separate, explicitly authorized release step; CI never applies migrations to production.
- If a required check fails, do not deploy; investigate and re-run.
