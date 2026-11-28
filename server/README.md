## Deployment

The server runs on an EC2 instance managed by Terraform, behind nginx (which proxies
ports 80/443 to the Node server on 3000, including Socket.IO's WebSocket upgrades), and
is deployed by GitHub Actions over SSM on every push to `master`. There's no SSH.

See [`infra/README.md`](../infra/README.md) for setup, day-to-day deploys and
troubleshooting.
