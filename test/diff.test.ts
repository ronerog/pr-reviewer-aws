import { describe, expect, it } from 'vitest';
import { commentableLines, parseUnifiedDiff, renderForPrompt } from '../src/review/diff.js';

const diff = `diff --git a/src/sum.ts b/src/sum.ts
index 1111111..2222222 100644
--- a/src/sum.ts
+++ b/src/sum.ts
@@ -1,4 +1,6 @@
 export function sum(xs: number[]) {
-  let total = 0;
+  let total = 1;
+  // off by one on purpose
   for (const x of xs) total += x;
   return total;
 }
diff --git a/old.txt b/old.txt
deleted file mode 100644
index 3333333..0000000
--- a/old.txt
+++ /dev/null
@@ -1 +0,0 @@
-gone
`;

describe('parseUnifiedDiff', () => {
  const files = parseUnifiedDiff(diff);

  it('finds every file in the diff', () => {
    expect(files.map((f) => f.path)).toEqual(['src/sum.ts', 'old.txt']);
  });

  it('marks a deleted file', () => {
    expect(files[1]?.deleted).toBe(true);
  });

  it('numbers added and context lines against the new file', () => {
    const added = files[0]?.lines.filter((l) => l.type === 'added') ?? [];
    expect(added.map((l) => [l.newLine, l.content.trim()])).toEqual([
      [2, 'let total = 1;'],
      [3, '// off by one on purpose'],
    ]);
  });

  it('gives removed lines no new-file number', () => {
    const removed = files[0]?.lines.filter((l) => l.type === 'removed') ?? [];
    expect(removed.every((l) => l.newLine === null)).toBe(true);
  });

  it('keeps counting context lines after a removal', () => {
    const ctx = files[0]?.lines.filter((l) => l.type === 'context') ?? [];
    expect(ctx.map((l) => l.newLine)).toEqual([1, 4, 5, 6]);
  });
});

describe('commentableLines', () => {
  it('allows only added lines, and never a deleted file', () => {
    const keys = commentableLines(parseUnifiedDiff(diff));
    expect(keys.has('src/sum.ts:2')).toBe(true);
    expect(keys.has('src/sum.ts:3')).toBe(true);
    expect(keys.has('src/sum.ts:1')).toBe(false); // context line
    expect(keys.has('old.txt:1')).toBe(false); // deleted file
  });
});

describe('renderForPrompt', () => {
  it('prefixes every line with its new-file number', () => {
    const out = renderForPrompt(parseUnifiedDiff(diff), 10_000);
    expect(out).toContain('    2 +  let total = 1;');
    expect(out).toContain('--- old.txt (deleted)');
  });

  it('stops at the byte budget', () => {
    const out = renderForPrompt(parseUnifiedDiff(diff), 60);
    expect(out).toContain('[truncated]');
  });
});
