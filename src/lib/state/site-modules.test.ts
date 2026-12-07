/**
 * The module switches that change the manager: Add shops and Reskin the site.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { DeployModule } from '#lib/api/index.ts';

const listDeployModules = vi.fn<() => Promise<DeployModule[]>>();
vi.mock('#lib/api/index.ts', () => ({ listDeployModules }));

const { siteModules, setSiteModule, shopsNavLabel, refreshSiteModules } =
  await import('./site-modules.svelte.ts');

const mod = (id: string, enabled: boolean): DeployModule => ({
  id,
  title: id,
  description: '',
  enabled,
  defaultEnabled: false,
  options: [],
  card: null,
  link: null,
  replacedBy: null,
});

describe('shopsNavLabel', () => {
  it('reads Shops and Prices with shops on and Price Overrides otherwise', () => {
    expect(shopsNavLabel(true)).toBe('Shops and Prices');
    expect(shopsNavLabel(false)).toBe('Price Overrides');
    expect(shopsNavLabel(null)).toBe('Price Overrides');
  });
});

describe('refreshSiteModules', () => {
  beforeEach(() => {
    listDeployModules.mockReset();
    siteModules.shops = null;
    siteModules.reskin = null;
  });

  it('takes each watched switch from the module list', async () => {
    listDeployModules.mockResolvedValue([
      mod('item-prices', false),
      mod('shops', true),
      mod('reskin', false),
    ]);
    await refreshSiteModules();
    expect(siteModules).toEqual({ shops: true, reskin: false });
  });

  it('stays unknown when the list fails to load', async () => {
    listDeployModules.mockRejectedValue(new Error('offline'));
    await refreshSiteModules();
    expect(siteModules).toEqual({ shops: null, reskin: null });
  });
});

describe('setSiteModule', () => {
  it('records a watched switch and ignores the rest', () => {
    siteModules.reskin = true;
    setSiteModule('reskin', false);
    setSiteModule('item-prices', true);
    expect(siteModules.reskin).toBe(false);
  });
});
