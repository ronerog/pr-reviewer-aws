output "cluster_name" {
  description = "EKS cluster name, for `aws eks update-kubeconfig`."
  value       = module.eks.cluster_name
}

output "ecr_repository_url" {
  description = "Image repository the CI pipeline pushes to."
  value       = aws_ecr_repository.app.repository_url
}

output "irsa_role_arn" {
  description = "Put this in the eks.amazonaws.com/role-arn annotation on the service account."
  value       = aws_iam_role.irsa.arn
}

output "github_deploy_role_arn" {
  description = "Set this as the AWS_DEPLOY_ROLE_ARN repository variable in GitHub."
  value       = aws_iam_role.deploy.arn
}

output "app_secret_name" {
  description = "Secrets Manager secret holding the runtime credentials."
  value       = aws_secretsmanager_secret.app.name
}

output "account_id" {
  value = data.aws_caller_identity.current.account_id
}
