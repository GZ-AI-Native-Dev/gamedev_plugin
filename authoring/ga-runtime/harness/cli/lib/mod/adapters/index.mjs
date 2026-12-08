import * as minecraftJava from './minecraft-java.mjs';
import * as stardew from './stardew-content-patcher.mjs';
import * as fivem from './fivem.mjs';
import * as civilizationVi from './civilization-vi.mjs';
import * as citiesSkylinesI from './cities-skylines-i.mjs';
import * as tmodloader from './tmodloader.mjs';

/** Adapter ID (hosts.json) → { files, check, installSteps }. */
export const ADAPTERS = {
  'minecraft-java': minecraftJava,
  'stardew-content-patcher': stardew,
  fivem,
  'civilization-vi': civilizationVi,
  'cities-skylines-i': citiesSkylinesI,
  tmodloader,
};
