import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * BUG-01 (Phase 29): a server component imported commentLocation / COMMENT_ROLE_LABELS /
 * ACTION_TYPE_LABELS from 'use client' modules. On the server those exports are client
 * references, so calling or reading them throws at render time. Unit tests render the
 * modules directly and never see the boundary, so this static check guards it instead:
 * server files under app/ may import only components (PascalCase names) and types from a
 * 'use client' module.
 */

const ROOT = path.resolve(__dirname, '../..');
const SCAN_DIRS = ['app'];

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

function isClientModule(source: string): boolean {
  return /^\s*['"]use client['"]/.test(source);
}

function resolveAlias(spec: string): string | null {
  if (!spec.startsWith('@/')) return null;
  const base = path.join(ROOT, spec.slice(2));
  for (const candidate of [`${base}.tsx`, `${base}.ts`, path.join(base, 'index.tsx'), path.join(base, 'index.ts')]) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

const IMPORT_RE = /import\s+(type\s+)?\{([^}]*)\}\s+from\s+['"]([^'"]+)['"]/g;
const isComponentName = (name: string) => /^[A-Z][a-z0-9]/.test(name);

export function serverImportsOfClientValues(file: string): string[] {
  const source = fs.readFileSync(file, 'utf8');
  if (isClientModule(source)) return [];
  const problems: string[] = [];
  for (const match of source.matchAll(IMPORT_RE)) {
    if (match[1]) continue; // import type { ... }
    const target = resolveAlias(match[3]);
    if (!target || !isClientModule(fs.readFileSync(target, 'utf8'))) continue;
    for (const raw of match[2].split(',')) {
      const part = raw.trim();
      if (!part || part.startsWith('type ')) continue;
      const name = part.split(/\s+as\s+/)[0].trim();
      if (!isComponentName(name)) problems.push(`${path.relative(ROOT, file)}: ${name} from ${match[3]}`);
    }
  }
  return problems;
}

describe('server/client import boundary (BUG-01)', () => {
  it('server files under app/ import only components and types from client modules', () => {
    const files = SCAN_DIRS.flatMap((dir) => walk(path.join(ROOT, dir)));
    expect(files.length).toBeGreaterThan(0);
    expect(files.flatMap(serverImportsOfClientValues)).toEqual([]);
  });

  it('the comment report detail page takes its labels from the shared non-client module', () => {
    const page = fs.readFileSync(path.join(ROOT, 'app/admin/comments/[reportId]/page.tsx'), 'utf8');
    expect(page).toContain("from '@/lib/admin/display-labels'");
    expect(isClientModule(fs.readFileSync(path.join(ROOT, 'lib/admin/display-labels.ts'), 'utf8'))).toBe(false);
  });
});
