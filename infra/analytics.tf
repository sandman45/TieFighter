# Visitor analytics with CloudWatch RUM (Real User Monitoring): a small AWS script on the page
# reports each visit, and the CloudWatch console shows visits, page views, countries, browsers and
# devices, plus JavaScript errors.
#
#   browser ──► Cognito identity pool (anonymous, temporary credentials)
#           ──► RUM app monitor (PutRumEvents only, through the guest role)
#
# It costs $1 per 100,000 events, and a visit sends only a few: no performance telemetry, no
# X-Ray, and no copy of the events in CloudWatch Logs (which is billed separately). No cookies,
# so there's no consent banner, but every visit counts as a new visitor: "visitors" means visits.
# webGL/index.html loads the script only on the live domain, so local testing isn't counted.

resource "aws_rum_app_monitor" "site" {
  name           = var.instance_name_tag
  domain         = local.domain_name
  cw_log_enabled = false

  app_monitor_configuration {
    allow_cookies       = false
    enable_xray         = false
    session_sample_rate = 1 # every visit
    telemetries         = ["errors"]
    identity_pool_id    = aws_cognito_identity_pool.rum.id
  }
}

# Anonymous ("unauthenticated") identities: any visitor's browser can get short-lived credentials
# for the guest role below, and nothing more.
resource "aws_cognito_identity_pool" "rum" {
  identity_pool_name               = "${var.instance_name_tag}-rum"
  allow_unauthenticated_identities = true
  allow_classic_flow               = false
}

data "aws_iam_policy_document" "rum_guest_trust" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = ["cognito-identity.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "cognito-identity.amazonaws.com:aud"
      values   = [aws_cognito_identity_pool.rum.id]
    }
    condition {
      test     = "ForAnyValue:StringLike"
      variable = "cognito-identity.amazonaws.com:amr"
      values   = ["unauthenticated"]
    }
  }
}

resource "aws_iam_role" "rum_guest" {
  name               = "${var.instance_name_tag}-rum-guest"
  assume_role_policy = data.aws_iam_policy_document.rum_guest_trust.json
}

# The only thing a visitor's credentials can do: send events to this one app monitor.
resource "aws_iam_role_policy" "rum_guest" {
  name = "put-rum-events"
  role = aws_iam_role.rum_guest.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "rum:PutRumEvents"
      Resource = aws_rum_app_monitor.site.arn
    }]
  })
}

resource "aws_cognito_identity_pool_roles_attachment" "rum" {
  identity_pool_id = aws_cognito_identity_pool.rum.id
  roles = {
    unauthenticated = aws_iam_role.rum_guest.arn
  }
}
