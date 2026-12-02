/**
 * Local URL overrides for .hagicode/monospecs.yaml.
 *
 * The committed `url` values are public GitHub URLs. A git-ignored
 * .hagicode/monospecs.local.yaml may redirect them per machine: a per-path `url`,
 * or a `urlPrefixRewrite` from/to pair. Precedence: per-path override, then
 * prefix rewrite, then the committed URL. Overrides are read-only input and are
 * never written back to monospecs.yaml.
 */

import { promises as fs } from 'fs';
import path from 'path';
import yaml from 'js-yaml';

export const LOCAL_CONFIG_RELATIVE_PATH = path.join('.hagicode', 'monospecs.local.yaml');

const URL_SOURCE_COMMITTED = 'committed';
const URL_SOURCE_LOCAL_PATH = 'local-path';
const URL_SOURCE_LOCAL_PREFIX = 'local-prefix';

/**
 * Empty override set: every repository keeps its committed URL.
 */
function createEmptyOverrides() {
  return { prefixRewrite: null, byPath: new Map(), warnings: [] };
}

/**
 * Load URL overrides from .hagicode/monospecs.local.yaml.
 * A missing file means no overrides. An unreadable or invalid file means no
 * overrides plus a warning. Invalid entries are skipped with a warning.
 */
export async function loadLocalOverrides(monoRoot, { fsModule = fs } = {}) {
  const overrides = createEmptyOverrides();
  const localPath = path.join(monoRoot, LOCAL_CONFIG_RELATIVE_PATH);

  let content;
  try {
    content = await fsModule.readFile(localPath, 'utf-8');
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      overrides.warnings.push(`Cannot read ${LOCAL_CONFIG_RELATIVE_PATH} (${error.message}); using committed URLs.`);
    }
    return overrides;
  }

  let parsed;
  try {
    parsed = yaml.load(content);
  } catch (error) {
    overrides.warnings.push(`Invalid YAML in ${LOCAL_CONFIG_RELATIVE_PATH} (${error.message}); using committed URLs.`);
    return overrides;
  }

  if (parsed === undefined || parsed === null) {
    return overrides;
  }

  if (typeof parsed !== 'object' || Array.isArray(parsed)) {
    overrides.warnings.push(`${LOCAL_CONFIG_RELATIVE_PATH} must be a YAML mapping; using committed URLs.`);
    return overrides;
  }

  const rewrite = parsed.urlPrefixRewrite;
  if (rewrite !== undefined && rewrite !== null) {
    if (typeof rewrite === 'object' && typeof rewrite.from === 'string' && rewrite.from !== '' && typeof rewrite.to === 'string') {
      overrides.prefixRewrite = { from: rewrite.from, to: rewrite.to };
    } else {
      overrides.warnings.push('urlPrefixRewrite needs non-empty string "from" and string "to"; ignored.');
    }
  }

  const entries = parsed.repositories;
  if (entries !== undefined && entries !== null) {
    if (!Array.isArray(entries)) {
      overrides.warnings.push(`repositories must be a list in ${LOCAL_CONFIG_RELATIVE_PATH}; ignored.`);
    } else {
      entries.forEach((entry, index) => {
        const entryPath = typeof entry?.path === 'string' ? entry.path.trim() : '';
        const entryUrl = typeof entry?.url === 'string' ? entry.url.trim() : '';

        if (!entryPath || !entryUrl) {
          overrides.warnings.push(`repositories[${index}] needs a non-empty path and url; ignored.`);
          return;
        }

        if (overrides.byPath.has(entryPath)) {
          overrides.warnings.push(`Duplicate override for "${entryPath}"; the first entry is kept.`);
          return;
        }

        overrides.byPath.set(entryPath, entryUrl);
      });
    }
  }

  return overrides;
}

/**
 * Warn about per-path overrides that match no committed repository. They have no effect.
 */
export function findUnmatchedOverrideWarnings(overrides, repositories) {
  const committedPaths = new Set(repositories.map((repo) => repo?.path));

  return [...overrides.byPath.keys()]
    .filter((repoPath) => !committedPaths.has(repoPath))
    .map((repoPath) => `Override for "${repoPath}" matches no committed repository; ignored.`);
}

/**
 * Resolve the URL to clone from. Precedence: per-path override, then prefix
 * rewrite (when the committed URL starts with `from`), then the committed URL.
 */
export function resolveEffectiveUrl(repo, overrides = createEmptyOverrides()) {
  const committedUrl = repo?.url;

  const perPathUrl = overrides.byPath?.get(repo?.path);
  if (perPathUrl) {
    return { url: perPathUrl, source: URL_SOURCE_LOCAL_PATH };
  }

  const rewrite = overrides.prefixRewrite;
  if (rewrite && typeof committedUrl === 'string' && committedUrl.startsWith(rewrite.from)) {
    return { url: rewrite.to + committedUrl.slice(rewrite.from.length), source: URL_SOURCE_LOCAL_PREFIX };
  }

  return { url: committedUrl, source: URL_SOURCE_COMMITTED };
}
