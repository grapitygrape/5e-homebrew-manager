/**
 * OpenAPI 3.1 specification for the Homebrew Manager HTTP API.
 * Served at `GET /api/openapi.json` so scripts, Foundry macros, and external
 * tools can discover and validate against every endpoint.
 */
import pkg from '../../../package.json';

interface OpSpec {
  summary: string;
  tags: string[];
  parameters?: Record<string, unknown>[];
  requestBody?: Record<string, unknown>;
  responses: Record<string, unknown>;
}

const jsonBody = (schema: Record<string, unknown>, required = true) => ({
  required,
  content: { 'application/json': { schema } },
});

const jsonResponse = (
  description: string,
  schema: Record<string, unknown> = { type: 'object' },
) => ({
  description,
  content: { 'application/json': { schema } },
});

const errorResponses = {
  '400': { $ref: '#/components/responses/ErrorResponse' },
  '500': { $ref: '#/components/responses/ErrorResponse' },
};

const queryParam = (
  name: string,
  description: string,
  required = false,
  schema: Record<string, unknown> = { type: 'string' },
) => ({ name, in: 'query', required, description, schema });

const pathParam = (name: string, description: string) => ({
  name,
  in: 'path',
  required: true,
  description,
  schema: { type: 'string' },
});

export function buildOpenApiSpec(serverUrl?: string): Record<string, unknown> {
  const paths: Record<string, Record<string, OpSpec>> = {
    '/api/health': {
      get: {
        summary: 'Server health, version, and uptime',
        tags: ['Ops'],
        responses: {
          '200': jsonResponse('Healthy server status', {
            type: 'object',
            properties: {
              ok: { type: 'boolean' },
              name: { type: 'string' },
              version: { type: 'string' },
              runtime: { type: 'string', enum: ['node', 'container'] },
              uptimeMs: { type: 'number' },
            },
          }),
        },
      },
    },
    '/api/capabilities': {
      get: {
        summary: 'Runtime feature flags (desktop, Node web, or container)',
        tags: ['Ops'],
        responses: { '200': jsonResponse('Capabilities flags') },
      },
    },
    '/api/openapi.json': {
      get: {
        summary: 'OpenAPI 3.1 schema for this server',
        tags: ['Ops'],
        responses: { '200': jsonResponse('OpenAPI document') },
      },
    },
    '/api/dashboard': {
      get: {
        summary:
          'Dashboard overview (homebrew listing, links, setup flags, optional audit)',
        tags: ['Dashboard'],
        parameters: [
          queryParam(
            'deferAudit',
            'Set to 1 to skip running a cold guide audit',
          ),
        ],
        responses: { '200': jsonResponse('DashboardView') },
      },
    },
    '/api/dashboard/content': {
      get: {
        summary: 'Counts of active core, homebrew, and dependency sources',
        tags: ['Dashboard'],
        responses: {
          '200': jsonResponse('DashboardContent'),
          ...errorResponses,
        },
      },
    },
    '/api/homebrew': {
      get: {
        summary: 'List working homebrew files and index.json mismatch info',
        tags: ['Homebrew'],
        responses: { '200': jsonResponse('HomebrewFiles'), ...errorResponses },
      },
    },
    '/api/homebrew/files/{file}': {
      get: {
        summary: 'Read a working homebrew file as parsed JSON or raw text',
        tags: ['Homebrew'],
        parameters: [
          pathParam('file', 'Bare .json filename in the homebrew folder'),
          queryParam('format', 'Pass "raw" for exact on-disk text'),
        ],
        responses: {
          '200': jsonResponse('Homebrew JSON or raw text'),
          ...errorResponses,
        },
      },
      put: {
        summary:
          'Overwrite a working homebrew file with validated raw JSON text',
        tags: ['Homebrew'],
        parameters: [pathParam('file', 'Bare .json filename')],
        requestBody: jsonBody({
          type: 'object',
          required: ['text'],
          properties: { text: { type: 'string' } },
        }),
        responses: { '200': jsonResponse('Saved path'), ...errorResponses },
      },
      post: {
        summary: 'Create a homebrew file; refuses a name already taken',
        tags: ['Homebrew'],
        parameters: [pathParam('file', 'Bare .json filename')],
        requestBody: jsonBody({
          type: 'object',
          required: ['text'],
          properties: { text: { type: 'string' } },
        }),
        responses: { '200': jsonResponse('Saved path'), ...errorResponses },
      },
      delete: {
        summary:
          'Retire a homebrew file into each live folder unused/ and drop from index.json',
        tags: ['Homebrew'],
        parameters: [pathParam('file', 'Bare .json filename')],
        responses: { '200': jsonResponse('LibraryResult'), ...errorResponses },
      },
    },
    '/api/homebrew/files/{file}/validate': {
      post: {
        summary:
          'Validate a working homebrew file on disk against brew schemas and links',
        tags: ['Homebrew', 'Validation'],
        parameters: [
          pathParam('file', 'Bare .json filename'),
          queryParam('detail', 'Set to 1 to include per-entity issues'),
        ],
        responses: {
          '200': jsonResponse('Validation summary or full report'),
          ...errorResponses,
        },
      },
    },
    '/api/homebrew/files/{file}/conversions': {
      get: {
        summary: 'List the conversion wizard runs kept for a file, newest first',
        tags: ['Homebrew'],
        parameters: [pathParam('file', 'Bare .json filename')],
        responses: { '200': jsonResponse('{ runs }'), ...errorResponses },
      },
      put: {
        summary: 'Write one conversion run, over its earlier copy',
        tags: ['Homebrew'],
        parameters: [pathParam('file', 'Bare .json filename')],
        requestBody: jsonBody({
          type: 'object',
          required: ['run'],
          properties: { run: { type: 'object' } },
        }),
        responses: { '200': jsonResponse('{ ok }'), ...errorResponses },
      },
    },
    '/api/homebrew/files/{file}/drafts': {
      get: {
        summary: 'List the prose drafts kept for a file, newest first',
        tags: ['Homebrew'],
        parameters: [pathParam('file', 'Bare .json filename')],
        responses: { '200': jsonResponse('{ drafts }'), ...errorResponses },
      },
      post: {
        summary: 'Keep a prose draft for some of a file\'s records',
        tags: ['Homebrew'],
        parameters: [pathParam('file', 'Bare .json filename')],
        requestBody: jsonBody({
          type: 'object',
          required: ['records', 'prose'],
          properties: {
            records: { type: 'array', items: { type: 'object' } },
            prose: { type: 'string' },
          },
        }),
        responses: { '200': jsonResponse('{ file }'), ...errorResponses },
      },
      put: {
        summary: 'Rename records in the drafts kept for a file',
        tags: ['Homebrew'],
        parameters: [pathParam('file', 'Bare .json filename')],
        requestBody: jsonBody({
          type: 'object',
          required: ['renames'],
          properties: {
            renames: { type: 'array', items: { type: 'object' } },
          },
        }),
        responses: { '200': jsonResponse('{ rewritten }'), ...errorResponses },
      },
    },
    '/api/homebrew/files/{file}/foundry-snapshot': {
      post: {
        summary: 'Replace the saved Foundry version of a built source',
        tags: ['Homebrew', 'Foundry'],
        parameters: [pathParam('file', 'Bare .json filename')],
        requestBody: jsonBody({
          type: 'object',
          required: ['files'],
          properties: {
            files: {
              type: 'array',
              items: {
                type: 'object',
                required: ['name', 'text'],
                properties: {
                  name: { type: 'string' },
                  text: { type: 'string' },
                },
              },
            },
          },
        }),
        responses: { '200': jsonResponse('{ dir }'), ...errorResponses },
      },
    },
    '/api/homebrew/files/{file}/intake': {
      get: {
        summary:
          'Read the intake pass kept for a file: the accepted overlay, or what one of the flags asks for',
        tags: ['Homebrew'],
        parameters: [
          pathParam('file', 'Bare .json filename'),
          queryParam('run', 'Set to 1 for the run state and its calls'),
          queryParam('files', 'Set to 1 for everything the Prepare page reads'),
          queryParam('sends', 'Set to 1 for what Send to Foundry has ticked and sent'),
          queryParam('prompt', 'A call id, for that call\'s prompt text'),
          queryParam('source', 'Set to 1 for a build\'s kept input'),
        ],
        responses: {
          '200': jsonResponse(
            '{ overlay }, { state, calls }, IntakeFiles, { log }, { text } or { source }',
          ),
          ...errorResponses,
        },
      },
      put: {
        summary: 'Keep a pasted reply for one intake call',
        tags: ['Homebrew'],
        parameters: [pathParam('file', 'Bare .json filename')],
        requestBody: jsonBody({
          type: 'object',
          required: ['call', 'text'],
          properties: { call: { type: 'string' }, text: { type: 'string' } },
        }),
        responses: { '200': jsonResponse('{ path }'), ...errorResponses },
      },
      post: {
        summary:
          'Run one intake step, named by "op"; the route file lists each op and its fields',
        tags: ['Homebrew'],
        parameters: [pathParam('file', 'Bare .json filename')],
        requestBody: jsonBody({
          type: 'object',
          required: ['op'],
          properties: { op: { type: 'string' } },
        }),
        responses: {
          '200': jsonResponse('The step\'s result'),
          ...errorResponses,
        },
      },
    },
    '/api/homebrew/files/{file}/repo': {
      get: {
        summary: 'The homebrew repo folder a file came from, or null',
        tags: ['Homebrew'],
        parameters: [pathParam('file', 'Bare .json filename')],
        responses: { '200': jsonResponse('{ folder }'), ...errorResponses },
      },
    },
    '/api/homebrew/files/{file}/update': {
      post: {
        summary:
          'Update a file from its repo copy: save or undo a merged text, or replace the file',
        tags: ['Homebrew'],
        parameters: [pathParam('file', 'Bare .json filename')],
        requestBody: jsonBody({
          type: 'object',
          required: ['action'],
          properties: {
            action: { type: 'string', enum: ['save', 'undo', 'replace'] },
            expected: { type: 'string' },
            text: { type: 'string' },
            folder: { type: 'string' },
            repoFile: { type: 'string' },
          },
        }),
        responses: {
          '200': jsonResponse('{ ok } or LibraryResult'),
          '502': { $ref: '#/components/responses/ErrorResponse' },
          ...errorResponses,
        },
      },
    },
    '/api/homebrew/builds': {
      get: {
        summary: 'List Build New Source runs, unfinished ones first',
        tags: ['Homebrew'],
        responses: { '200': jsonResponse('{ builds }'), ...errorResponses },
      },
    },
    '/api/homebrew/deploy': {
      post: {
        summary:
          'Copy one or all working homebrew files to configured deploy destinations',
        tags: ['Homebrew'],
        requestBody: jsonBody({
          type: 'object',
          properties: { file: { type: 'string' }, all: { type: 'boolean' } },
        }),
        responses: {
          '200': jsonResponse('DeployResult or DeployAllResult'),
          ...errorResponses,
        },
      },
    },
    '/api/homebrew/index': {
      get: {
        summary: 'Check disagreements between homebrew/ files and index.json',
        tags: ['Homebrew'],
        responses: { '200': jsonResponse('IndexMismatch'), ...errorResponses },
      },
      post: {
        summary:
          'Resolve one index.json mismatch (keep, park, restore, or drop)',
        tags: ['Homebrew'],
        requestBody: jsonBody({
          type: 'object',
          required: ['action', 'file'],
          properties: { action: { type: 'string' }, file: { type: 'string' } },
        }),
        responses: {
          '200': jsonResponse('Updated mismatch state'),
          ...errorResponses,
        },
      },
    },
    '/api/homebrew/library': {
      get: {
        summary:
          'List all brews in the configured homebrew-repo checkout, or read one',
        tags: ['Homebrew'],
        parameters: [
          queryParam('folder', 'Repo subfolder when reading a single brew'),
          queryParam('file', 'Filename when reading a single brew'),
        ],
        responses: {
          '200': jsonResponse('LibraryListing or brew JSON'),
          ...errorResponses,
        },
      },
      post: {
        summary:
          'Install a repo brew into live folders (`action: "add"`) or retire one (`action: "remove"`)',
        tags: ['Homebrew'],
        requestBody: jsonBody({
          type: 'object',
          required: ['action', 'file'],
          properties: {
            action: { type: 'string', enum: ['add', 'remove'] },
            folder: { type: 'string' },
            file: { type: 'string' },
          },
        }),
        responses: { '200': jsonResponse('LibraryResult'), ...errorResponses },
      },
    },
    '/api/validate': {
      post: {
        summary:
          'Validate an arbitrary homebrew JSON document against brew schemas and content links',
        tags: ['Validation'],
        requestBody: jsonBody({ type: 'object' }),
        responses: {
          '200': jsonResponse('DocumentValidation'),
          ...errorResponses,
        },
      },
    },
    '/api/lint': {
      get: {
        summary:
          'Run site submission lint and collision checks for a file on disk',
        tags: ['Validation'],
        parameters: [queryParam('file', 'Bare .json filename', true)],
        responses: { '200': jsonResponse('FileCheck'), ...errorResponses },
      },
      post: {
        summary:
          'Run site submission lint and collision checks for an unsaved document',
        tags: ['Validation'],
        requestBody: jsonBody({
          type: 'object',
          required: ['file', 'doc'],
          properties: {
            file: { type: 'string' },
            doc: { type: 'object' },
            raw: { type: 'string' },
          },
        }),
        responses: { '200': jsonResponse('FileCheck'), ...errorResponses },
      },
    },
    '/api/resolve': {
      post: {
        summary:
          'Resolve `_copy`, `_mod`, `_templates`, and `_versions` for a single entity',
        tags: ['Validation'],
        requestBody: jsonBody({ type: 'object' }),
        responses: {
          '200': jsonResponse('ResolvedPreview'),
          ...errorResponses,
        },
      },
    },
    '/api/preview-data': {
      get: {
        summary:
          'Site tables entity previews read (item properties, types and masteries; the site index files)',
        tags: ['Validation'],
        responses: {
          '200': jsonResponse('PreviewData'),
          ...errorResponses,
        },
      },
    },
    '/api/preview-site-files': {
      post: {
        summary:
          "Site data files a preview needs (its file's embedded records, creature templates), by path",
        tags: ['Validation'],
        requestBody: jsonBody({ type: 'object' }),
        responses: {
          '200': jsonResponse('Record<relPath, file | null>'),
          ...errorResponses,
        },
      },
    },
    '/api/collisions': {
      get: {
        summary:
          'Cross-corpus collision report across official data and homebrew',
        tags: ['Validation'],
        parameters: [queryParam('refresh', 'Set to 1 to force recompute')],
        responses: {
          '200': jsonResponse('CollisionReport'),
          ...errorResponses,
        },
      },
    },
    '/api/schema/raw': {
      get: {
        summary: 'Raw Ajv JSON schema map keyed by relative schema filename',
        tags: ['Schema'],
        responses: {
          '200': jsonResponse('Record<relPath, JsonSchema>'),
          ...errorResponses,
        },
      },
    },
    '/api/schema/map': {
      get: {
        summary:
          'Guide-keyed property surface map for all conversion guides (Record<guideMd, GuideSchema | null>)',
        tags: ['Schema'],
        responses: {
          '200': jsonResponse('Record<guideMd, GuideSchema | null>'),
          ...errorResponses,
        },
      },
    },
    '/api/schema/guides/{guide}': {
      get: {
        summary:
          'Resolved schema property surface for a conversion guide markdown file',
        tags: ['Schema'],
        parameters: [
          pathParam('guide', 'Guide markdown filename (e.g. ITEMS.md)'),
        ],
        responses: {
          '200': jsonResponse('GuideSchema'),
          '404': { $ref: '#/components/responses/ErrorResponse' },
          ...errorResponses,
        },
      },
    },
    '/api/schema/types': {
      get: {
        summary: 'List every homebrew entity array declared in the brew schema',
        tags: ['Schema'],
        responses: {
          '200': jsonResponse('Array of { type, label, guide }'),
          ...errorResponses,
        },
      },
    },
    '/api/schema/types/{type}': {
      get: {
        summary: 'Resolved schema properties for one homebrew entity array key',
        tags: ['Schema'],
        parameters: [
          pathParam('type', 'Array key (e.g. item, monster, spell)'),
        ],
        responses: {
          '200': jsonResponse('TypeSchema'),
          '404': { $ref: '#/components/responses/ErrorResponse' },
          ...errorResponses,
        },
      },
    },
    '/api/blocklist': {
      get: {
        summary:
          'Load and diagnose content-blocklist.json against the content index',
        tags: ['Blocklist'],
        responses: {
          '200': jsonResponse('LoadedBlocklist'),
          ...errorResponses,
        },
      },
      put: {
        summary: 'Save content-blocklist.json (rotates previous copy to .bak)',
        tags: ['Blocklist'],
        requestBody: jsonBody({
          type: 'object',
          required: ['entries'],
          properties: {
            entries: { type: 'array', items: { type: 'object' } },
            envelope: { type: 'object' },
          },
        }),
        responses: { '200': jsonResponse('Save count'), ...errorResponses },
      },
    },
    '/api/blocklist/sources': {
      get: {
        summary: 'List every indexed source with per-type entity counts',
        tags: ['Blocklist'],
        parameters: [
          queryParam('refresh', 'Set to 1 to bypass caches and rescan'),
        ],
        responses: { '200': jsonResponse('SourceListing'), ...errorResponses },
      },
    },
    '/api/blocklist/sources/{source}/items': {
      get: {
        summary: 'List sorted entities for one source and content type',
        tags: ['Blocklist'],
        parameters: [
          pathParam('source', 'Source code (e.g. PHB, XPHB)'),
          queryParam('type', 'Entity prop (e.g. spell, item, monster)', true),
        ],
        responses: {
          '200': jsonResponse('{ items: IndexedEntity[] }'),
          ...errorResponses,
        },
      },
    },
    '/api/blocklist/types/{type}/items': {
      get: {
        summary: 'List all entities of one content type grouped by source',
        tags: ['Blocklist'],
        parameters: [
          pathParam('type', 'Entity prop (e.g. spell, item, monster)'),
        ],
        responses: {
          '200': jsonResponse('{ bySource: Record<string, IndexedEntity[]> }'),
          ...errorResponses,
        },
      },
    },
    '/api/blocklist/search': {
      get: {
        summary: 'Search indexed entity names across the full corpus',
        tags: ['Blocklist'],
        parameters: [
          queryParam('q', 'Search query (min 2 chars)', true),
          queryParam('type', 'Optional entity prop filter'),
          queryParam('limit', 'Max results (default 100)'),
        ],
        responses: {
          '200': jsonResponse('EntitySearchResult'),
          ...errorResponses,
        },
      },
    },
    '/api/blocklist/children': {
      get: {
        summary:
          'List structural descendants (subclasses, subraces, derived items) of a blocklist target',
        tags: ['Blocklist'],
        parameters: [
          queryParam('source', 'Source code', true),
          queryParam('type', 'Category prop', true),
          queryParam('hash', 'Entity hash or *', true),
        ],
        responses: {
          '200': jsonResponse('{ children: IndexedEntity[] }'),
          ...errorResponses,
        },
      },
    },
    '/api/blocklist/orphans': {
      post: {
        summary:
          'Find allowed entities whose structural parent/ancestor is blocked',
        tags: ['Blocklist'],
        requestBody: jsonBody({
          type: 'object',
          required: ['entries'],
          properties: { entries: { type: 'array', items: { type: 'object' } } },
        }),
        responses: {
          '200': jsonResponse('{ items: AllowedChildWithBlockedParent[] }'),
          ...errorResponses,
        },
      },
    },
    '/api/blocklist/import': {
      post: {
        summary:
          'Check and repair a blocklist file for review; writes nothing',
        tags: ['Blocklist'],
        requestBody: jsonBody({ type: 'object' }),
        responses: {
          '200': jsonResponse('LoadedBlocklist'),
          ...errorResponses,
        },
      },
    },
    '/api/blocklist/info': {
      get: {
        summary: 'Cheap facts the Blocklist view opens with',
        tags: ['Blocklist'],
        responses: { '200': jsonResponse('BlocklistViewInfo') },
      },
    },
    '/api/replacement': {
      get: {
        summary:
          'Load content-replacement.json (rows, review items, override rules)',
        tags: ['Replacement'],
        responses: {
          '200': jsonResponse('LoadedSupersessions'),
          ...errorResponses,
        },
      },
      put: {
        summary: 'Expand override rules and save content-replacement.json',
        tags: ['Replacement'],
        requestBody: jsonBody({
          type: 'object',
          required: ['rows'],
          properties: {
            rows: { type: 'array', items: { type: 'object' } },
            review: { type: 'array', items: { type: 'object' } },
            envelope: { type: 'object' },
            overrides: { type: 'array', items: { type: 'object' } },
          },
        }),
        responses: {
          '200': jsonResponse('Save result with warnings'),
          ...errorResponses,
        },
      },
    },
    '/api/replacement/scan': {
      get: {
        summary:
          'Scan homebrew files for "Replaces:" markers and duplicate names',
        tags: ['Replacement'],
        responses: { '200': jsonResponse('ScanResult'), ...errorResponses },
      },
    },
    '/api/replacement/deploy': {
      post: {
        summary:
          'Copy saved content-replacement.json into the site data root',
        tags: ['Replacement'],
        responses: { '200': jsonResponse('{ from, to }'), ...errorResponses },
      },
    },
    '/api/replacement/info': {
      get: {
        summary: 'Cheap facts the Replacement views open with',
        tags: ['Replacement'],
        responses: { '200': jsonResponse('ReplacementViewInfo') },
      },
    },
    '/api/replacement/override-matches': {
      get: {
        summary:
          'Entities in other sources that share a name with one of a source\'s, grouped by source',
        tags: ['Replacement'],
        parameters: [
          queryParam('source', 'Source code whose entities to match', true),
          queryParam('prop', 'Entity type, such as "spell"', true),
        ],
        responses: { '200': jsonResponse('{ targets }'), ...errorResponses },
      },
    },
    '/api/item-prices': {
      get: {
        summary: 'Load content/item-prices.json',
        tags: ['Shops & Prices'],
        responses: {
          '200': jsonResponse('LoadedItemPrices'),
          ...errorResponses,
        },
      },
      put: {
        summary: 'Validate and save content/item-prices.json',
        tags: ['Shops & Prices'],
        requestBody: jsonBody({
          type: 'object',
          required: ['rows'],
          properties: { rows: { type: 'array', items: { type: 'object' } } },
        }),
        responses: {
          '200': jsonResponse('Save count and path'),
          ...errorResponses,
        },
      },
    },
    '/api/item-prices/names': {
      get: {
        summary: 'Map of lower-cased item names to sources shown on the site',
        tags: ['Shops & Prices'],
        responses: {
          '200': jsonResponse('Record<string, string[]>'),
          ...errorResponses,
        },
      },
    },
    '/api/item-prices/seed': {
      get: {
        summary:
          'List homebrew sources with item prices, or seed price rows for one source',
        tags: ['Shops & Prices'],
        parameters: [
          queryParam('source', 'Optional source code to seed rows from'),
        ],
        responses: {
          '200': jsonResponse('Seed sources or ItemPrice[]'),
          ...errorResponses,
        },
      },
    },
    '/api/shops': {
      get: {
        summary: 'List every list in content/lists/',
        tags: ['Shops & Prices'],
        responses: { '200': jsonResponse('ShopListing'), ...errorResponses },
      },
      post: {
        summary: 'Create an empty list, or one from a site "Export list" file',
        tags: ['Shops & Prices'],
        requestBody: jsonBody({
          type: 'object',
          properties: {
            name: { type: 'string' },
            kind: { type: 'string' },
            import: { type: 'object' },
          },
        }),
        responses: { '200': jsonResponse('ShopSummary'), ...errorResponses },
      },
    },
    '/api/shops/{file}': {
      get: {
        summary: 'Open one list with its entries resolved',
        tags: ['Shops & Prices'],
        parameters: [pathParam('file', 'List .json filename')],
        responses: {
          '200': jsonResponse('OpenedShop'),
          '404': { $ref: '#/components/responses/ErrorResponse' },
        },
      },
      put: {
        summary: 'Overwrite a list; the old file is kept as .bak',
        tags: ['Shops & Prices'],
        parameters: [pathParam('file', 'List .json filename')],
        requestBody: jsonBody({ type: 'object' }),
        responses: { '200': jsonResponse('{ ok }'), ...errorResponses },
      },
      delete: {
        summary: 'Retire a list by renaming it to .bak',
        tags: ['Shops & Prices'],
        parameters: [pathParam('file', 'List .json filename')],
        responses: { '200': jsonResponse('{ ok }'), ...errorResponses },
      },
    },
    '/api/guides': {
      get: {
        summary: 'List conversion guides or read one guide markdown file',
        tags: ['Guides'],
        parameters: [queryParam('file', 'Optional guide .md filename')],
        responses: {
          '200': jsonResponse('Guide list or markdown text'),
          ...errorResponses,
        },
      },
    },
    '/api/guides/lists': {
      get: {
        summary:
          'Check the value lists the guides take from the brew schemas',
        tags: ['Guides'],
        responses: {
          '200': jsonResponse('GuideListsReport'),
          ...errorResponses,
        },
      },
      post: {
        summary: 'Rewrite the guides\' value lists from the brew schemas',
        tags: ['Guides'],
        responses: {
          '200': jsonResponse('GuideListsReport'),
          ...errorResponses,
        },
      },
    },
    '/api/audit': {
      get: {
        summary: 'Run or return the cached guide-coverage audit',
        tags: ['Guides'],
        parameters: [queryParam('refresh', 'Set to 1 to recompute')],
        responses: { '200': jsonResponse('AuditReport'), ...errorResponses },
      },
    },
    '/api/settings': {
      get: {
        summary: 'Read stored and effective configuration',
        tags: ['Settings'],
        responses: {
          '200': jsonResponse('Settings payload'),
          ...errorResponses,
        },
      },
      put: {
        summary: 'Update stored configuration in hbm-config.json',
        tags: ['Settings'],
        requestBody: jsonBody({ type: 'object' }),
        responses: {
          '200': jsonResponse('Updated settings payload'),
          ...errorResponses,
        },
      },
    },
    '/api/settings/foundry-enabled': {
      get: {
        summary: 'Whether Foundry integration is on',
        tags: ['Settings'],
        responses: { '200': jsonResponse('{ enabled: boolean }') },
      },
      put: {
        summary: 'Turn Foundry integration on or off',
        tags: ['Settings'],
        requestBody: jsonBody({
          type: 'object',
          properties: { enabled: { type: 'boolean' } },
          required: ['enabled'],
        }),
        responses: {
          '200': jsonResponse('{ enabled: boolean }'),
          ...errorResponses,
        },
      },
    },
    '/api/settings/foundry-origins': {
      post: {
        summary: 'Add a refused Foundry origin to the allowed Foundry URLs',
        tags: ['Settings'],
        requestBody: jsonBody({
          type: 'object',
          required: ['origin'],
          properties: { origin: { type: 'string' } },
        }),
        responses: {
          '200': jsonResponse('{ foundryUrls }'),
          ...errorResponses,
        },
      },
    },
    '/api/setup': {
      get: {
        summary: 'Whether first-run setup is done, and its draft',
        tags: ['Settings'],
        responses: { '200': jsonResponse('{ completed, draft }') },
      },
      post: {
        summary: 'Finish first-run setup from a draft',
        tags: ['Settings'],
        requestBody: jsonBody({
          type: 'object',
          required: ['draft'],
          properties: { draft: { type: 'object' } },
        }),
        responses: { '200': jsonResponse('{ ok }'), ...errorResponses },
      },
    },
    '/api/fs/dirs': {
      get: {
        summary:
          'List the folders in a server folder, within the allowed browse roots',
        tags: ['Settings'],
        parameters: [
          queryParam('path', 'Folder to list; the first root when left out'),
        ],
        responses: {
          '200': jsonResponse('{ path, parent, roots, dirs }'),
          '403': { $ref: '#/components/responses/ErrorResponse' },
        },
      },
    },
    '/api/source-display': {
      post: {
        summary: 'Abbreviation and colour for each source id, null when unknown',
        tags: ['Dashboard'],
        requestBody: jsonBody({
          type: 'object',
          required: ['ids'],
          properties: { ids: { type: 'array', items: { type: 'string' } } },
        }),
        responses: {
          '200': jsonResponse('Display details keyed by source id'),
          ...errorResponses,
        },
      },
    },
    '/api/bridge/module.json': {
      get: {
        summary:
          'The bridge module manifest, for Foundry\'s Install Module field',
        tags: ['Foundry'],
        responses: {
          '200': jsonResponse('Foundry module manifest'),
          ...errorResponses,
        },
      },
    },
    '/api/bridge/foundry-homebrew-bridge.zip': {
      get: {
        summary: 'The bridge module as a zip, which the manifest points at',
        tags: ['Foundry'],
        responses: {
          '200': { description: 'application/zip' },
          ...errorResponses,
        },
      },
    },
    '/api/bridge-deploy': {
      get: {
        summary:
          'For each saved Foundry install, where the bridge module goes and whether its copy is current',
        tags: ['Foundry'],
        responses: {
          '200': jsonResponse('One status per install', { type: 'array' }),
          ...errorResponses,
        },
      },
      post: {
        summary:
          'Copy the bridge module into one saved install, the out-of-date ones (sync), or all of them',
        tags: ['Foundry'],
        requestBody: jsonBody({
          type: 'object',
          properties: {
            dataPath: { type: 'string' },
            sync: { type: 'boolean' },
            all: { type: 'boolean' },
          },
        }),
        responses: {
          '200': jsonResponse('One result, or one per install tried'),
          ...errorResponses,
        },
      },
    },
    '/api/foundry/check': {
      post: {
        summary:
          'Report whether a connected Foundry world has a homebrew file\'s content',
        tags: ['Foundry'],
        requestBody: jsonBody({
          type: 'object',
          required: ['file'],
          properties: {
            file: { type: 'string' },
            clientId: { type: 'string' },
            fuzzy: { type: 'boolean' },
            fuzzyThreshold: { type: 'number' },
            maxMatches: { type: 'number' },
          },
        }),
        responses: {
          '200': jsonResponse('Foundry check report'),
          '409': { $ref: '#/components/responses/ErrorResponse' },
          ...errorResponses,
        },
      },
    },
    '/api/foundry/module': {
      post: {
        summary:
          'Find a book\'s exported Foundry module (find), or write its module.json (module)',
        tags: ['Foundry'],
        requestBody: jsonBody({
          type: 'object',
          properties: {
            origin: { type: 'string' },
            find: {
              type: 'object',
              required: ['book'],
              properties: { book: { type: 'string' }, id: { type: 'string' } },
            },
            module: { type: 'object' },
          },
        }),
        responses: {
          '200': jsonResponse('Lookup or write result'),
          ...errorResponses,
        },
      },
    },
    '/api/foundry/neptunium': {
      post: {
        summary:
          'Set a connected world\'s Neptunium data source settings from this server\'s config',
        tags: ['Foundry'],
        requestBody: jsonBody({
          type: 'object',
          required: ['clientId'],
          properties: { clientId: { type: 'string' } },
        }),
        responses: {
          '200': jsonResponse('Bridge result, or { ok, skipped }'),
          '409': { $ref: '#/components/responses/ErrorResponse' },
          ...errorResponses,
        },
      },
    },
    '/api/foundry/status': {
      get: {
        summary: 'Connected Foundry VTT worlds, allowlist, and bridge stats',
        tags: ['Foundry'],
        responses: { '200': jsonResponse('FoundryBridgeStatus') },
      },
    },
    '/api/foundry/stream': {
      get: {
        summary:
          'Inbound Server-Sent Events stream opened by foundry-homebrew-bridge',
        tags: ['Foundry'],
        responses: { '200': { description: 'text/event-stream' } },
      },
    },
  };

  return {
    openapi: '3.1.0',
    info: {
      title: '5e Homebrew Manager API',
      version: pkg.version,
      description:
        'HTTP API for managing homebrew files, content blocklists, content replacements, item prices, shops, validation, and Foundry VTT bridge integration.',
    },
    ...(serverUrl ? { servers: [{ url: serverUrl }] } : {}),
    paths,
    components: {
      responses: {
        ErrorResponse: jsonResponse('Structured error response', {
          type: 'object',
          required: ['message', 'error'],
          properties: {
            message: { type: 'string' },
            error: {
              type: 'object',
              required: ['code', 'message'],
              properties: {
                code: { type: 'string' },
                message: { type: 'string' },
                details: {},
              },
            },
          },
        }),
      },
    },
  };
}
