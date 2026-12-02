import { describe, expect, it } from 'vitest';
import { parseUnifiedDiff } from '../src/review/diff.js';
import { extractJson, reviewDiff, type CompletionClient } from '../src/review/reviewer.js';

const diff = `diff --git a/src/sum.ts b/src/sum.ts
--- a/src/sum.ts
+++ b/src/sum.ts
@@ -1,3 +1,4 @@
 export function sum(xs: number[]) {
+  let total = 1;
   for (const x of xs) total += x;
   return total;
 }
`;

const files = parseUnifiedDiff(diff);
const opts = { title: 'Fix sum', body: '', maxDiffBytes: 10_000, maxFindings: 15 };

function fake(reply: string): CompletionClient {
  return { complete: async () => reply };
}

describe('extractJson', () => {
  it('reads a bare object', () => {
    expect(extractJson('{"summary":"a","findings":[]}')).toEqual({ summary: 'a', findings: [] });
  });

  it('reads an object inside a fenced block', () => {
    expect(extractJson('```json\n{"summary":"b","findings":[]}\n```')).toEqual({
      summary: 'b',
      findings: [],
    });
  });

  it('reads an object wrapped in prose', () => {
    expect(extractJson('Here you go:\n{"summary":"c","findings":[]}\nHope that helps.')).toEqual({
      summary: 'c',
      findings: [],
    });
  });

  it('throws when there is no object at all', () => {
    expect(() => extractJson('no json here')).toThrow(/no JSON object/);
  });
});

describe('reviewDiff', () => {
  it('keeps a finding anchored to an added line', async () => {
    const review = await reviewDiff(
      files,
      fake('{"summary":"ok","findings":[{"path":"src/sum.ts","line":2,"severity":"blocker","comment":"total starts at 1, so every sum is off by one"}]}'),
      opts,
    );
    expect(review.findings).toHaveLength(1);
    expect(review.dropped).toHaveLength(0);
  });

  it('drops a finding on a line outside the diff', async () => {
    const review = await reviewDiff(
      files,
      fake('{"summary":"ok","findings":[{"path":"src/sum.ts","line":99,"severity":"nit","comment":"imagined"}]}'),
      opts,
    );
    expect(review.findings).toHaveLength(0);
    expect(review.dropped).toHaveLength(1);
  });

  it('drops a finding on a file the diff does not touch', async () => {
    const review = await reviewDiff(
      files,
      fake('{"summary":"ok","findings":[{"path":"src/other.ts","line":2,"severity":"nit","comment":"imagined"}]}'),
      opts,
    );
    expect(review.findings).toHaveLength(0);
    expect(review.dropped).toHaveLength(1);
  });

  it('sorts blockers above nits', async () => {
    const review = await reviewDiff(
      files,
      fake('{"summary":"ok","findings":[{"path":"src/sum.ts","line":2,"severity":"nit","comment":"n"},{"path":"src/sum.ts","line":2,"severity":"blocker","comment":"b"}]}'),
      opts,
    );
    expect(review.findings.map((f) => f.severity)).toEqual(['blocker', 'nit']);
  });

  it('caps the number of inline comments', async () => {
    const many = Array.from({ length: 10 }, () => ({
      path: 'src/sum.ts', line: 2, severity: 'nit', comment: 'x',
    }));
    const review = await reviewDiff(files, fake(JSON.stringify({ summary: 's', findings: many })), {
      ...opts,
      maxFindings: 3,
    });
    expect(review.findings).toHaveLength(3);
  });

  it('accepts a clean review', async () => {
    const review = await reviewDiff(files, fake('{"summary":"looks fine","findings":[]}'), opts);
    expect(review.findings).toEqual([]);
    expect(review.summary).toBe('looks fine');
  });
});
