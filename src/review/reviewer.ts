import { z } from 'zod';
import { commentableLines, renderForPrompt, type DiffFile } from './diff.js';

export const findingSchema = z.object({
  path: z.string().min(1),
  line: z.number().int().positive(),
  severity: z.enum(['blocker', 'important', 'nit']),
  comment: z.string().min(1).max(1200),
});
export type Finding = z.infer<typeof findingSchema>;

export interface Review {
  summary: string;
  findings: Finding[];
  /** Findings the model anchored to a line that is not in the diff. */
  dropped: Finding[];
}

/** The one thing this module needs from an LLM, so tests can pass a fake. */
export interface CompletionClient {
  complete(input: { system: string; user: string }): Promise<string>;
}

const SYSTEM = `You review pull requests the way a careful senior engineer does.

Report only defects you can point at: a bug the change introduces, a crash, a
security hole, a race, a resource leak, a missing error path, a test that
cannot fail. Style, naming and formatting are not findings unless they hide a
real problem.

Every finding must sit on a line the diff ADDS. Lines are shown with their
number in the new file. Never invent a line number, and never comment on a
line the diff only shows for context.

Answer with JSON only, no prose around it, in this exact shape:

{"summary": "<two sentences on what the change does and whether it looks safe>",
 "findings": [{"path": "...", "line": 12, "severity": "blocker|important|nit",
               "comment": "<what breaks, and the input or state that breaks it>"}]}

An empty findings array is the right answer for a clean change. Prefer saying
nothing to inventing a problem.`;

const responseSchema = z.object({
  summary: z.string().default(''),
  findings: z.array(findingSchema).default([]),
});

/** Pulls the JSON object out of a reply that may be fenced or padded with prose. */
export function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const candidate = fenced?.[1] ?? text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('model reply contained no JSON object');
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

export async function reviewDiff(
  files: DiffFile[],
  client: CompletionClient,
  opts: { title: string; body: string; maxDiffBytes: number; maxFindings: number },
): Promise<Review> {
  const rendered = renderForPrompt(files, opts.maxDiffBytes);
  const user = [
    `Pull request: ${opts.title}`,
    opts.body.trim() ? `Description:\n${opts.body.trim()}` : 'Description: (empty)',
    '',
    'Diff:',
    rendered,
  ].join('\n');

  const raw = await client.complete({ system: SYSTEM, user });
  const parsed = responseSchema.parse(extractJson(raw));

  // Trust nothing about the line numbers: GitHub rejects the whole review if a
  // single comment lands outside the diff.
  const allowed = commentableLines(files);
  const findings: Finding[] = [];
  const dropped: Finding[] = [];
  for (const f of parsed.findings) {
    if (allowed.has(`${f.path}:${f.line}`)) findings.push(f);
    else dropped.push(f);
  }

  const order = { blocker: 0, important: 1, nit: 2 } as const;
  findings.sort((a, b) => order[a.severity] - order[b.severity]);

  return { summary: parsed.summary, findings: findings.slice(0, opts.maxFindings), dropped };
}
