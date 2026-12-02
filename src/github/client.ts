import { Octokit } from '@octokit/rest';
import type { Finding } from '../review/reviewer.js';

export interface PullRequestRef {
  owner: string;
  repo: string;
  pullNumber: number;
}

export class GitHubClient {
  private readonly octokit: Octokit;

  constructor(token: string) {
    this.octokit = new Octokit({ auth: token, userAgent: 'pr-reviewer-aws' });
  }

  /** Fetches the pull request as a unified diff. */
  async fetchDiff(ref: PullRequestRef): Promise<string> {
    const res = await this.octokit.pulls.get({
      owner: ref.owner,
      repo: ref.repo,
      pull_number: ref.pullNumber,
      mediaType: { format: 'diff' },
    });
    // With the diff media type the body is the raw patch, not the JSON object
    // the generated types describe.
    return res.data as unknown as string;
  }

  /**
   * Posts the review as a single COMMENT review.
   *
   * Deliberately never REQUEST_CHANGES: a bot that blocks merges gets muted,
   * and a human still owns the approval.
   */
  async postReview(
    ref: PullRequestRef,
    summary: string,
    findings: Finding[],
    droppedCount: number,
  ): Promise<void> {
    const header = findings.length
      ? `**${findings.length} point${findings.length === 1 ? '' : 's'} to look at.**`
      : '**Nothing blocking found.**';
    const footnote = droppedCount
      ? `\n\n_${droppedCount} further remark${droppedCount === 1 ? '' : 's'} pointed at lines outside this diff and ${droppedCount === 1 ? 'was' : 'were'} dropped._`
      : '';

    await this.octokit.pulls.createReview({
      owner: ref.owner,
      repo: ref.repo,
      pull_number: ref.pullNumber,
      event: 'COMMENT',
      body: `${header}\n\n${summary}${footnote}\n\n<sub>Automated review. Treat it as a second pair of eyes, not a gate.</sub>`,
      comments: findings.map((f) => ({
        path: f.path,
        line: f.line,
        side: 'RIGHT' as const,
        body: `**${f.severity}** — ${f.comment}`,
      })),
    });
  }
}
