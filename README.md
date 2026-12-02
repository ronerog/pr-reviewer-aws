# pr-reviewer-aws

A GitHub pull request reviewer: it receives the webhook, reads the diff, asks a
language model for defects, and posts them as inline review comments. The point
of the repository is as much the path to production as the service itself, so it
ships with the Terraform for an EKS cluster, the Kubernetes manifests, and a CI
pipeline that deploys without a long-lived AWS key.

```mermaid
flowchart LR
    GH[GitHub<br/>pull_request webhook] -->|HTTPS| ALB[ALB Ingress]
    ALB --> SVC[Service]
    SVC --> POD[Fastify pod<br/>EKS]
    POD -->|verify HMAC| POD
    POD -->|GET .diff| API[GitHub API]
    POD -->|review request| LLM[Anthropic API]
    POD -->|POST review| API
    POD -->|GetSecretValue via IRSA| SM[(Secrets Manager)]
```

## How the review works

The interesting part is not the model call, it is everything around it.

1. **Verify before trusting.** The `X-Hub-Signature-256` header is checked with
   `timingSafeEqual` against the raw request bytes. The body is kept as a
   `Buffer` by a custom content type parser, because re-serialising the parsed
   JSON changes the bytes and the HMAC no longer matches.
2. **Answer fast, work later.** The handler replies `202` immediately and does
   the slow work in the background. GitHub gives a webhook about ten seconds
   before it gives up and redelivers; a model call does not fit in that.
3. **Parse the diff, keep the line numbers.** `parseUnifiedDiff` walks the
   patch and records, for every line, the number it has in the *new* file. That
   number is what the review API wants, and it is the easiest thing in this
   whole project to get wrong by one.
4. **Never trust the model's line numbers.** GitHub rejects an entire review if
   a single comment points outside the diff. Every finding is checked against
   the set of added lines; anything else is dropped and counted in the summary.
5. **Comment, never block.** The review is posted as `COMMENT`, not
   `REQUEST_CHANGES`. A bot that blocks merges gets muted within a week.

## Running it locally

```bash
cp .env.example .env     # fill in the three secrets
npm install
npm run dev
```

Point a webhook at the running process with any tunnel, or replay a saved
payload:

```bash
BODY=$(cat test/fixtures/pull_request.json)
SIG="sha256=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$GITHUB_WEBHOOK_SECRET" | cut -d' ' -f2)"
curl -X POST localhost:3000/webhooks/github \
  -H "Content-Type: application/json" \
  -H "X-GitHub-Event: pull_request" \
  -H "X-Hub-Signature-256: $SIG" \
  --data "$BODY"
```

```bash
npm test        # 22 tests, no network
npm run typecheck
```

## Deploying

```bash
cd infra
terraform init          # configure the S3 backend in versions.tf first
terraform apply
```

Then, once:

```bash
# Terraform creates the secret, never its contents.
aws secretsmanager put-secret-value --secret-id pr-reviewer-prod/app \
  --secret-string '{"GITHUB_WEBHOOK_SECRET":"...","GITHUB_TOKEN":"...","ANTHROPIC_API_KEY":"..."}'

# Wire the outputs into the manifests and into GitHub.
terraform output -raw irsa_role_arn          # k8s/base/serviceaccount.yaml
terraform output -raw ecr_repository_url     # k8s/overlays/prod/kustomization.yaml
terraform output -raw github_deploy_role_arn # repository variable AWS_DEPLOY_ROLE_ARN
```

After that every push to `main` builds the image, pushes it to ECR and rolls the
deployment, authenticating through GitHub's OIDC provider. There is no AWS
access key anywhere in the repository.

## Decisions, and what they cost

| Decision | Why | What it costs |
|---|---|---|
| EKS rather than ECS Fargate or Lambda | The workload is a long-lived HTTP service and the goal was to exercise Kubernetes end to end | A control plane runs about US$73/month before a single pod. Lambda behind API Gateway would be close to free at this volume |
| One NAT gateway, not one per AZ | Saves roughly US$32/month | Egress has a single point of failure. Acceptable here, not acceptable for anything that takes payments |
| Reply `202`, review in the background | Keeps GitHub inside its delivery timeout | A crash between the ack and the post loses that review. A queue would fix it; see below |
| Secrets Manager with IRSA, not a Kubernetes Secret | Rotation does not need a redeploy, and the role is bound to one service account in one namespace | One more AWS dependency on the startup path |
| Immutable ECR tags, image tagged by commit SHA | A rollback can name an exact image | No `latest` to pull by hand |
| Memory limit but no CPU limit | CPU throttling hurts tail latency more than a noisy neighbour does here | A runaway pod can starve its node |

## What is not done

Being straight about the state of this repository, because a portfolio that
overstates itself is worse than a small one that does not.

- **The Terraform has never been applied.** It is written against the current
  module and provider versions and parses cleanly, but no `plan` has run against
  a real account. Expect to fix something on the first apply.
- **No queue.** If the pod dies between the `202` and the posted review, that
  review is lost. SQS between the webhook and the worker is the obvious next
  step, and the handler is already shaped for it.
- **No deduplication.** Pushing three times to a pull request produces three
  reviews. A short lock keyed by `(repo, pr, head_sha)` would collapse them.
- **No cost ceiling per repository.** Nothing stops a thousand-file pull request
  from burning tokens beyond `MAX_DIFF_BYTES`.
- **Tests cover the parsing and the guard rails, not the HTTP layer.** The
  signature check, the diff parser and the finding filter are tested. The route
  itself is not.

## Layout

```
src/
  config.ts            environment validation, fails at boot
  github/signature.ts  webhook HMAC check
  github/client.ts     fetch the diff, post the review
  review/diff.ts       unified diff parser and line anchoring
  review/reviewer.ts   prompt, model call, finding validation
  routes/              health and webhook
infra/                 Terraform: VPC, EKS, ECR, Secrets Manager, IRSA, OIDC
k8s/                   Kustomize base and prod overlay
.github/workflows/     CI and OIDC deploy
```

## License

MIT. See [LICENSE](LICENSE).
