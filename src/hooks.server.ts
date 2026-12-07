/**
 * hooks.server.ts — registers the Node filesystem adapter and config provider,
 * enforces optional HTTP Basic Auth (`HBM_AUTH_USER` / `HBM_AUTH_PASS`), and
 * proxies `/api/{rpc,repos,modules,pipeline,setup,server,events}` plus
 * `/api/foundry/{stream,result,state,status}` to `hm-backend` (`127.0.0.1:5059`,
 * which enforces CORS against Settings → Foundry installs in
 * `crates/hm-core/src/foundry.rs`).
 */
import type { Handle } from '@sveltejs/kit/hooks';
import { setFs } from '#lib/fs/index.ts';
import { nodeFsAdapter } from '#lib/server/node-fs.ts';
import { setConfigProvider } from '#lib/services/config.ts';
import { nodeConfigProvider } from '#lib/server/config-store.ts';
import { isProxiedBackendPath, proxyToBackend } from '#lib/server/backend.ts';
import { setBundledBridgeDir } from '#lib/services/bridge-deploy.ts';
import { join } from '#lib/fs/path.ts';

setFs(nodeFsAdapter);
setConfigProvider(nodeConfigProvider);
// The Node server runs from the project root, where the module lives.
setBundledBridgeDir(join(process.cwd(), 'foundry-homebrew-bridge'));

/**
 * Endpoints exempt from Manager HTTP Basic Auth (`HBM_AUTH_USER` / `HBM_AUTH_PASS`):
 * - `/api/health`: Docker container healthcheck probe
 * - `/api/foundry/{stream,result,state,status}`: Foundry bridge (protected by
 *   origin allowlist + optional `HBM_BRIDGE_TOKEN`)
 * - `/api/bridge/{module.json,foundry-homebrew-bridge.zip}`: Foundry manifest installer
 */
export function isBasicAuthExempt(pathname: string): boolean {
  return (
    pathname === '/api/health' ||
    pathname === '/api/foundry/stream' ||
    pathname === '/api/foundry/result' ||
    pathname === '/api/foundry/state' ||
    pathname === '/api/foundry/status' ||
    pathname === '/api/bridge/module.json' ||
    pathname === '/api/bridge/foundry-homebrew-bridge.zip'
  );
}

export function checkBasicAuth(
  request: Request,
  pathname: string,
  env: NodeJS.ProcessEnv = process.env,
): Response | null {
  const user = env.HBM_AUTH_USER?.trim() ?? '';
  const pass = env.HBM_AUTH_PASS?.trim() ?? '';
  if (!user || !pass || isBasicAuthExempt(pathname)) return null;

  const expected = `Basic ${Buffer.from(`${user}:${pass}`, 'utf8').toString('base64')}`;
  const provided = request.headers.get('authorization')?.trim() ?? '';
  if (provided === expected) return null;

  return new Response('Authentication required', {
    status: 401,
    headers: {
      'WWW-Authenticate': 'Basic realm="5e Homebrew Manager", charset="UTF-8"',
    },
  });
}

export const handle: Handle = async ({ event, resolve }) => {
  const { url, request } = event;

  const authChallenge = checkBasicAuth(request, url.pathname);
  if (authChallenge) return authChallenge;

  if (isProxiedBackendPath(url.pathname)) {
    return proxyToBackend(request, url);
  }

  return resolve(event);
};
