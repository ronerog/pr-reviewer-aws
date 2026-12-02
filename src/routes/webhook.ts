import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { verifySignature } from '../github/signature.js';
import { parseUnifiedDiff } from '../review/diff.js';
import { reviewDiff, type CompletionClient } from '../review/reviewer.js';
import type { GitHubClient } from '../github/client.js';
import type { Config } from '../config.js';

const REVIEWABLE_ACTIONS = new Set(['opened', 'reopened', 'synchronize', 'ready_for_review']);

const payloadSchema = z.object({
  action: z.string(),
  number: z.number().int().positive(),
  pull_request: z.object({
    title: z.string().default(''),
    body: z.string().nullable().default(''),
    draft: z.boolean().default(false),
    user: z.object({ login: z.string(), type: z.string().default('User') }),
  }),
  repository: z.object({
    name: z.string(),
    owner: z.object({ login: z.string() }),
  }),
});

export interface WebhookDeps {
  config: Config;
  github: GitHubClient;
  completion: CompletionClient;
}

export async function webhookRoutes(app: FastifyInstance, deps: WebhookDeps): Promise<void> {
  const { config, github, completion } = deps;

  app.post('/webhooks/github', async (request, reply) => {
    const raw = request.rawBody;
    if (!raw) return reply.code(400).send({ error: 'missing body' });

    const signature = request.headers['x-hub-signature-256'];
    if (!verifySignature(raw, typeof signature === 'string' ? signature : undefined, config.GITHUB_WEBHOOK_SECRET)) {
      request.log.warn('rejected webhook with bad signature');
      return reply.code(401).send({ error: 'invalid signature' });
    }

    const event = request.headers['x-github-event'];
    if (event === 'ping') return reply.code(200).send({ ok: true });
    if (event !== 'pull_request') return reply.code(202).send({ skipped: `event ${String(event)}` });

    const parsed = payloadSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'unexpected payload' });
    const payload = parsed.data;

    if (!REVIEWABLE_ACTIONS.has(payload.action)) {
      return reply.code(202).send({ skipped: `action ${payload.action}` });
    }
    if (payload.pull_request.draft) return reply.code(202).send({ skipped: 'draft' });
    // Reviewing another bot's pull request is how you get two bots talking.
    if (payload.pull_request.user.type === 'Bot') return reply.code(202).send({ skipped: 'bot author' });

    const ref = {
      owner: payload.repository.owner.login,
      repo: payload.repository.name,
      pullNumber: payload.number,
    };

    // Answer GitHub inside its 10 second budget, then do the slow part.
    // A retry is cheap here; a redelivery storm is not.
    reply.code(202).send({ accepted: true });

    void (async () => {
      const log = request.log.child({ ...ref, action: payload.action });
      try {
        const diff = await github.fetchDiff(ref);
        const files = parseUnifiedDiff(diff);
        if (files.length === 0) {
          log.info('no reviewable files');
          return;
        }

        const review = await reviewDiff(files, completion, {
          title: payload.pull_request.title,
          body: payload.pull_request.body ?? '',
          maxDiffBytes: config.MAX_DIFF_BYTES,
          maxFindings: config.MAX_FINDINGS,
        });

        await github.postReview(ref, review.summary, review.findings, review.dropped.length);
        log.info({ findings: review.findings.length, dropped: review.dropped.length }, 'review posted');
      } catch (err) {
        log.error({ err }, 'review failed');
      }
    })();

    return reply;
  });
}
