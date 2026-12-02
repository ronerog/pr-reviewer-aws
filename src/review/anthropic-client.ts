import Anthropic from '@anthropic-ai/sdk';
import type { CompletionClient } from './reviewer.js';

export function createAnthropicClient(apiKey: string, model: string): CompletionClient {
  const anthropic = new Anthropic({ apiKey });
  return {
    async complete({ system, user }) {
      const message = await anthropic.messages.create({
        model,
        max_tokens: 4096,
        system,
        messages: [{ role: 'user', content: user }],
      });
      return message.content
        .filter((block): block is Anthropic.TextBlock => block.type === 'text')
        .map((block) => block.text)
        .join('\n');
    },
  };
}
