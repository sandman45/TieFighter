output "instance_id" {
  description = "EC2 instance ID — set this as the EC2_INSTANCE_ID GitHub repo variable."
  value       = aws_instance.tiefighter.id
}

output "public_ip" {
  value = aws_eip.tiefighter.public_ip
}

output "domain_name" {
  value = local.domain_name
}

# For the RUM snippet in webGL/index.html. Neither is a secret: every visitor's browser sees them.
output "rum_app_monitor_id" {
  value = aws_rum_app_monitor.site.app_monitor_id
}

output "rum_identity_pool_id" {
  value = aws_cognito_identity_pool.rum.id
}
