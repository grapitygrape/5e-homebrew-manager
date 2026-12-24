import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isProxiedBackendPath } from '../backend';
import { buildOpenApiSpec } from '../openapi';

const ROUTES_DIR = fileURLToPath(new URL('../../../routes/api', import.meta.url));

/**
 * Routes left out of the spec on purpose. Each is a file the app's own pages
 * load by URL (a font, a stylesheet), not something a script would call.
 */
const UNDOCUMENTED_ROUTES = new Set([
  'GET /api/data-font/{name}',
  'GET /api/site-icons/{file}',
]);

/**
 * In the spec with no +server.ts: hooks.server.ts hands these to hm-backend,
 * which serves them.
 */
const BACKEND_ROUTES = new Set([
  'GET /api/foundry/status',
  'GET /api/foundry/stream',
]);

/** "GET /api/shops/{file}" for every method each +server.ts exports. */
function routeOperations(): string[] {
  const ops: string[] = [];
  for (const entry of readdirSync(ROUTES_DIR, { recursive: true })) {
    const rel = String(entry).replace(/\\/g, '/');
    if (!rel.endsWith('+server.ts')) continue;
    const path = `/api/${rel.slice(0, -'/+server.ts'.length)}`.replace(
      /\[([^\]]+)\]/g,
      '{$1}',
    );
    const source = readFileSync(join(ROUTES_DIR, rel), 'utf8');
    for (const m of source.matchAll(
      /^export const (GET|POST|PUT|PATCH|DELETE)\b/gm,
    ))
      ops.push(`${m[1]} ${path}`);
  }
  return ops;
}

describe('buildOpenApiSpec', () => {
  it('produces an OpenAPI 3.1.0 document covering core namespaces and ops routes', () => {
    const spec = buildOpenApiSpec('http://localhost:5052') as {
      openapi: string;
      info: { title: string; version: string };
      servers: { url: string }[];
      paths: Record<
        string,
        Record<string, { responses: Record<string, unknown> }>
      >;
    };
    expect(spec.openapi).toBe('3.1.0');
    expect(spec.info.title).toContain('5e Homebrew Manager');
    expect(spec.servers).toEqual([{ url: 'http://localhost:5052' }]);

    for (const route of [
      '/api/health',
      '/api/capabilities',
      '/api/openapi.json',
      '/api/homebrew',
      '/api/homebrew/files/{file}',
      '/api/validate',
      '/api/schema/raw',
      '/api/schema/map',
      '/api/schema/guides/{guide}',
      '/api/schema/types',
      '/api/schema/types/{type}',
      '/api/blocklist',
      '/api/blocklist/sources/{source}/items',
      '/api/blocklist/types/{type}/items',
      '/api/replacement',
      '/api/item-prices',
    ]) {
      expect(spec.paths).toHaveProperty(route);
    }

    expect(
      spec.paths['/api/schema/guides/{guide}']?.get?.responses,
    ).toHaveProperty('404');
    expect(
      spec.paths['/api/schema/types/{type}']?.get?.responses,
    ).toHaveProperty('404');
  });

  // Fix the spec to match the routes, never the other way round.
  it('documents every API route and method, and nothing that is not served', () => {
    const spec = buildOpenApiSpec() as {
      paths: Record<string, Record<string, unknown>>;
    };
    const documented = Object.entries(spec.paths).flatMap(([path, ops]) =>
      Object.keys(ops).map((method) => `${method.toUpperCase()} ${path}`),
    );
    const served = routeOperations();
    expect(served.length).toBeGreaterThan(0);

    const missing = served.filter(
      (op) => !documented.includes(op) && !UNDOCUMENTED_ROUTES.has(op),
    );
    const stale = documented.filter(
      (op) => !served.includes(op) && !BACKEND_ROUTES.has(op),
    );
    expect({ missing, stale }).toEqual({ missing: [], stale: [] });

    // The two lists must stay true too, or they hide drift of their own.
    for (const op of UNDOCUMENTED_ROUTES) {
      expect(served).toContain(op);
      expect(documented).not.toContain(op);
    }
    for (const op of BACKEND_ROUTES) {
      expect(documented).toContain(op);
      expect(isProxiedBackendPath(op.split(' ')[1])).toBe(true);
    }
  });
});
