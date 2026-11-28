# Infrastructure

Terraform-managed EC2 deployment for the TIE Fighter server, plus GitHub
Actions workflows that deploy on every push to `master`.

- `bootstrap/` — one-time setup: the Terraform state backend (S3 +
  DynamoDB) and the IAM roles GitHub Actions assumes via OIDC. Its own
  Terraform root, its own (local) state. You run this once, by hand.
- everything else in `infra/` — the actual game server: EC2 instance,
  Elastic IP, security group, instance IAM role, Route53 record, plus
  CloudWatch RUM visitor analytics (`analytics.tf`, see below). Uses
  the S3 backend `bootstrap/` created.

No SSH keypair anywhere: shell access is via SSM Session Manager, and
deploys are triggered by GitHub Actions via `aws ssm send-command`
(see `.github/workflows/deploy.yml`).

## Visitor analytics

CloudWatch RUM counts visits (`analytics.tf`): **CloudWatch console → Application Signals → RUM →
tiefighter** shows visits and page views over time, countries, browsers, devices and JavaScript
errors. The script in `webGL/index.html` loads only on tie-fighter.mattsanders.org, so local testing
and e2e runs aren't counted.

- No cookies, so no consent banner, but each visit counts as a new visitor.
- Only page views and errors are sent (no performance telemetry, no X-Ray, no CloudWatch Logs copy),
  so a visit is a few events. RUM costs $1 per 100,000 events: cents a month at this traffic.
- A visitor's browser gets anonymous, short-lived credentials from the Cognito identity pool, for a
  role that can only send events to this app monitor. The app monitor and identity pool IDs in
  `index.html` are public by design. If the app monitor is ever recreated, copy the new IDs from
  `terraform output`.

## First-time setup

Requires the AWS CLI configured locally with credentials that can create
S3/DynamoDB/IAM resources.

### 1. Bootstrap the state backend + OIDC roles

```
cd infra/bootstrap
terraform init
terraform apply
```

Note the outputs — you'll need `gh_actions_deploy_role_arn` and
`gh_actions_terraform_plan_role_arn` in step 3.

If `state_bucket_name` (default `tiefighter-tfstate`) is already taken
globally on S3, override it: `terraform apply -var state_bucket_name=<something-unique>`
— and update the bucket name in `../backend.tf` to match.

### 2. Apply the main infrastructure

```
cd infra
terraform init
terraform apply
```

This creates the EC2 instance, EIP, and Route53 record, and boots the
app via `user_data.sh.tpl` (installs Node/nginx/pm2, clones the repo,
starts the server with pm2, configures nginx as a WebSocket-aware
reverse proxy on port 80 — no TLS yet).

Note the `instance_id` and `domain_name` outputs.

### 3. Configure GitHub repo variables

In the repo's Settings → Secrets and variables → Actions → Variables,
add:

| Variable | Value |
|---|---|
| `AWS_REGION` | e.g. `us-east-1` |
| `AWS_DEPLOY_ROLE_ARN` | `gh_actions_deploy_role_arn` output from bootstrap |
| `AWS_TERRAFORM_PLAN_ROLE_ARN` | `gh_actions_terraform_plan_role_arn` output from bootstrap |
| `EC2_INSTANCE_ID` | `instance_id` output from step 2 |

No AWS access keys are stored anywhere — both roles are assumed via
GitHub's OIDC token.

### 4. Enable TLS

Wait for DNS to propagate, then confirm:

```
dig +short tie-fighter.mattsanders.org
```

...matches the `public_ip` output. Then issue the certificate over SSM
(no SSH needed):

```
aws ssm send-command \
  --instance-ids <instance_id> \
  --document-name AWS-RunShellScript \
  --parameters '{"commands":["certbot --nginx -d tie-fighter.mattsanders.org --non-interactive --agree-tos -m msanders45@gmail.com --redirect"]}'
```

certbot's nginx plugin edits the site config in place to add the 443
server block and HTTP→HTTPS redirect. Renewal is handled by the
`certbot-renew.timer` systemd unit that `user_data.sh.tpl` installs
(the pip-installed certbot doesn't ship one of its own) — check it with
`systemctl list-timers certbot-renew.timer` on the instance.

## Day to day

- Pushing to `master` (app code, not `infra/`) triggers
  `.github/workflows/deploy.yml`: it runs `git reset --hard
  origin/master && npm run build && pm2 reload tiefighter` on the
  instance over SSM.
- `.github/workflows/visits-badge.yml` runs daily (06:23 UTC, or by hand
  from the Actions tab): it adds up the last 30 days of RUM sessions and
  writes `webGL/badges/visits.json` on the instance over SSM, which the
  README's visits badge reads. `webGL/badges/` is git-ignored, so deploys
  leave it alone; a fresh instance has no badge until the next run.
- Opening a PR that touches `infra/**` triggers
  `.github/workflows/terraform.yml`, which runs `plan` only (read-only
  AWS role) so you can review the diff before applying by hand.
- Infra changes themselves (`terraform apply` in `infra/`) are always
  run manually — never automated — since they can be hard to reverse.
- `bootstrap/` should rarely change; if it does, apply it by hand the
  same way as step 1.

## Rebuilding the instance

A replacement isn't routine (no TLS cert, new instance ID), so `aws_instance.tiefighter` is
guarded:

- `ignore_changes = [ami, user_data]`: newer AL2023 images and edits to `user_data.sh.tpl`
  don't show up in the plan. The instance keeps the image it was built from and updates its
  packages with `dnf`. Both still apply in full whenever the instance is created from scratch.
- `prevent_destroy = true`: any other plan that would destroy or replace it (a subnet change,
  `terraform destroy`) fails with an error instead.

- When you edit `user_data.sh.tpl`, make the same change on the live instance over SSM too
  (as was done for the certbot renewal timer); Terraform won't push it.
- To rebuild on purpose: remove `prevent_destroy` (and add `-replace=aws_instance.tiefighter`
  to pick up the newest AMI), apply, then redo step 4 (TLS) and update the `EC2_INSTANCE_ID`
  repo variable to the new `instance_id` output. Put the line back afterwards.

## Troubleshooting

- Shell into the instance without SSH: `aws ssm start-session
  --target <instance_id>` (requires the Session Manager plugin for the
  AWS CLI, installed once locally).
- App logs: `pm2 logs tiefighter` on the instance.
- nginx config: `/etc/nginx/conf.d/tiefighter.conf`.
