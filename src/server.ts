import Fastify, { type FastifyInstance } from 'fastify';
import { healthRoutes } from './routes/health.js';
import { webhookRoutes, type WebhookDeps } from './routes/webhook.js';

declare module 'fastify' {
  interface FastifyRequest {
    rawBody?: Buffer;
  }
}

export async function buildServer(deps: WebhookDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger: { level: deps.config.LOG_LEVEL },
    // GitHub signs the exact bytes it sent. Re-serialising the parsed JSON
    // changes them, so keep the original buffer for the HMAC.
    bodyLimit: 10 * 1024 * 1024,
  });

  app.addContentTypeParser('application/json', { parseAs: 'buffer' }, (request, body, done) => {
    request.rawBody = body as Buffer;
    try {
      done(null, JSON.parse((body as Buffer).toString('utf8')));
    } catch {
      done(new Error('invalid JSON'), undefined);
    }
  });

  await app.register(healthRoutes);
  await app.register(async (instance) => webhookRoutes(instance, deps));

  return app;
}
