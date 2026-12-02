import { loadConfig } from './config.js';
import { GitHubClient } from './github/client.js';
import { createAnthropicClient } from './review/anthropic-client.js';
import { buildServer } from './server.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const app = await buildServer({
    config,
    github: new GitHubClient(config.GITHUB_TOKEN),
    completion: createAnthropicClient(config.ANTHROPIC_API_KEY, config.ANTHROPIC_MODEL),
  });

  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.on(signal, () => {
      app.log.info({ signal }, 'shutting down');
      void app.close().then(() => process.exit(0));
    });
  }

  await app.listen({ port: config.PORT, host: config.HOST });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
