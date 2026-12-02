# The three values the application needs at runtime. Terraform creates the
# secret but never its contents: putting a token in a tfvars file puts it in
# state, and state outlives the token.
#
# Fill it once, out of band:
#   aws secretsmanager put-secret-value \
#     --secret-id pr-reviewer-prod/app \
#     --secret-string '{"GITHUB_WEBHOOK_SECRET":"...","GITHUB_TOKEN":"...","ANTHROPIC_API_KEY":"..."}'
resource "aws_secretsmanager_secret" "app" {
  name                    = "${local.name}/app"
  description             = "Runtime secrets for the pull request reviewer"
  recovery_window_in_days = 7
}

data "aws_iam_policy_document" "read_app_secret" {
  statement {
    effect    = "Allow"
    actions   = ["secretsmanager:GetSecretValue", "secretsmanager:DescribeSecret"]
    resources = [aws_secretsmanager_secret.app.arn]
  }
}

resource "aws_iam_policy" "read_app_secret" {
  name   = "${local.name}-read-app-secret"
  policy = data.aws_iam_policy_document.read_app_secret.json
}
