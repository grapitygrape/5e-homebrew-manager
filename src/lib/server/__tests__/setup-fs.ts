import { setFs } from '#lib/fs/index.ts';
import { setConfigProvider } from '#lib/services/config.ts';
import { nodeFsAdapter } from '../node-fs';
import { nodeConfigProvider } from '../config-store';

setFs(nodeFsAdapter);
setConfigProvider(nodeConfigProvider);
