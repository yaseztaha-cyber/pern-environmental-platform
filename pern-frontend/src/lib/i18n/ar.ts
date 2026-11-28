import type { RecordType } from './types';

import { navCommon } from './ar/nav-common';
import { navPages } from './ar/nav-pages';
import { devices } from './ar/devices';
import { health } from './ar/health';
import { maps } from './ar/maps';
import { automation } from './ar/automation';
import { support } from './ar/support';
import { pagesContinued } from './ar/pages-continued';
import { system } from './ar/system';

export const ar: RecordType = {
  ...navCommon,
  ...navPages,
  ...devices,
  ...health,
  ...maps,
  ...automation,
  ...support,
  ...pagesContinued,
  ...system,
};
