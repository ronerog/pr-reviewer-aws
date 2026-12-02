/** A single line inside a hunk, with the line number it has in the new file. */
export interface DiffLine {
  /** Line number in the file after the change. Null for removed lines. */
  newLine: number | null;
  type: 'added' | 'removed' | 'context';
  content: string;
}

export interface DiffFile {
  path: string;
  /** True when the file was deleted by this pull request. */
  deleted: boolean;
  lines: DiffLine[];
}

const FILE_HEADER = /^diff --git a\/(.+?) b\/(.+)$/;
const HUNK_HEADER = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

/**
 * Parses a unified diff into files and lines.
 *
 * Only what the reviewer needs: the path, whether the file is gone, and for
 * every line the number it has in the new file. That number is what the GitHub
 * review API wants when anchoring an inline comment, and it is the thing that
 * is easy to get wrong by one.
 */
export function parseUnifiedDiff(diff: string): DiffFile[] {
  const files: DiffFile[] = [];
  let current: DiffFile | null = null;
  let newLine = 0;

  for (const raw of diff.split('\n')) {
    const header = FILE_HEADER.exec(raw);
    if (header) {
      current = { path: header[2] as string, deleted: false, lines: [] };
      files.push(current);
      newLine = 0;
      continue;
    }
    if (!current) continue;

    if (raw.startsWith('deleted file mode')) {
      current.deleted = true;
      continue;
    }
    // A rename or mode change restates the paths; keep the "b/" side.
    if (raw.startsWith('rename to ')) {
      current.path = raw.slice('rename to '.length);
      continue;
    }

    const hunk = HUNK_HEADER.exec(raw);
    if (hunk) {
      newLine = Number(hunk[1]);
      continue;
    }

    if (raw.startsWith('+++') || raw.startsWith('---') || raw.startsWith('index ')) continue;
    if (raw.startsWith('\\')) continue; // "\ No newline at end of file"

    if (raw.startsWith('+')) {
      current.lines.push({ newLine, type: 'added', content: raw.slice(1) });
      newLine += 1;
    } else if (raw.startsWith('-')) {
      current.lines.push({ newLine: null, type: 'removed', content: raw.slice(1) });
    } else if (raw.startsWith(' ')) {
      current.lines.push({ newLine, type: 'context', content: raw.slice(1) });
      newLine += 1;
    }
  }

  return files;
}

/**
 * The set of (path, line) pairs a review comment may be anchored to.
 *
 * GitHub rejects a review outright when any comment points at a line outside
 * the diff, so every finding is checked against this before it is sent.
 */
export function commentableLines(files: DiffFile[]): Set<string> {
  const keys = new Set<string>();
  for (const file of files) {
    if (file.deleted) continue;
    for (const line of file.lines) {
      if (line.type === 'added' && line.newLine !== null) {
        keys.add(`${file.path}:${line.newLine}`);
      }
    }
  }
  return keys;
}

/** Renders the diff with new-file line numbers, which is what the model reads. */
export function renderForPrompt(files: DiffFile[], maxBytes: number): string {
  const parts: string[] = [];
  let budget = maxBytes;

  for (const file of files) {
    if (budget <= 0) break;
    if (file.deleted) {
      parts.push(`--- ${file.path} (deleted)\n`);
      continue;
    }
    const body = file.lines
      .map((l) => {
        const n = l.newLine === null ? '    -' : String(l.newLine).padStart(5);
        const sign = l.type === 'added' ? '+' : l.type === 'removed' ? '-' : ' ';
        return `${n} ${sign}${l.content}`;
      })
      .join('\n');
    const block = `--- ${file.path}\n${body}\n`;
    budget -= block.length;
    parts.push(budget < 0 ? block.slice(0, Math.max(0, block.length + budget)) + '\n[truncated]\n' : block);
  }

  return parts.join('\n');
}
