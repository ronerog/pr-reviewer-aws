import type { FastifyInstance } from 'fastify';

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  // Liveness: the process is up. Never touches a dependency, so a flaky
  // downstream cannot get the pod killed.
  app.get('/healthz', async () => ({ status: 'ok' }));

  // Readiness: safe to send traffic.
  app.get('/readyz', async () => ({ status: 'ready' }));
}
