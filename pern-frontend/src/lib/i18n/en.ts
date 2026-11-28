import type { RecordType } from './types';

import { navCommon } from './en/nav-common';
import { navPages } from './en/nav-pages';
import { devices } from './en/devices';
import { health } from './en/health';
import { maps } from './en/maps';
import { automation } from './en/automation';
import { support } from './en/support';
import { pagesContinued } from './en/pages-continued';
import { system } from './en/system';

export const en: RecordType = {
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
