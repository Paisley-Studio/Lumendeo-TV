import { initCommon } from './common.js';
import { initSuggest } from './hero.js';
import { track } from './track.js';

initCommon();
initSuggest();
track('visit');
