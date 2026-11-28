data "aws_ami" "al2023" {
  most_recent = true
  owners      = ["amazon"]

  filter {
    name   = "name"
    values = ["al2023-ami-*-x86_64"]
  }

  filter {
    name   = "architecture"
    values = ["x86_64"]
  }
}

locals {
  domain_name = "${var.subdomain}.${var.route53_zone_name}"
}

resource "aws_instance" "tiefighter" {
  ami                    = data.aws_ami.al2023.id
  instance_type          = var.instance_type
  subnet_id              = data.aws_subnets.default.ids[0]
  vpc_security_group_ids = [aws_security_group.tiefighter.id]
  iam_instance_profile   = aws_iam_instance_profile.instance.name

  user_data = templatefile("${path.module}/user_data.sh.tpl", {
    repo_url    = var.repo_url
    app_port    = var.app_port
    domain_name = local.domain_name
  })

  # user_data only runs on a fresh instance, so a changed script would mean a replacement.
  # The lifecycle block below ignores user_data changes, so this only matters on a deliberate
  # rebuild (see "Rebuilding the instance" in infra/README.md).
  user_data_replace_on_change = true

  # A replacement isn't routine: the new instance boots without the TLS cert (issued by hand, see
  # README step 4) and with a new instance ID (the EC2_INSTANCE_ID repo variable the workflows use).
  # - ignore_changes, ami: the AMI lookup above picks the newest AL2023 image, and AWS publishes one
  #   every few weeks; each would show up in the plan as a replacement. Packages are updated on the
  #   box with dnf.
  # - ignore_changes, user_data: an edit to user_data.sh.tpl would replace the instance (see
  #   user_data_replace_on_change). Apply the same change to the live instance over SSM instead, as
  #   was done for the certbot renewal timer. This also keeps CI's plan (LF checkout) and a local
  #   Windows plan (CRLF) from disagreeing about the script's hash.
  #   Both still apply in full whenever the instance is created from scratch.
  # - prevent_destroy: any other plan that would destroy or replace the instance (a subnet change,
  #   terraform destroy) fails instead. To rebuild on purpose, remove this line first; see
  #   "Rebuilding the instance" in infra/README.md.
  lifecycle {
    ignore_changes  = [ami, user_data]
    prevent_destroy = true
  }

  tags = {
    Name = var.instance_name_tag
  }
}

resource "aws_eip" "tiefighter" {
  instance = aws_instance.tiefighter.id
  domain   = "vpc"

  tags = {
    Name = var.instance_name_tag
  }
}
