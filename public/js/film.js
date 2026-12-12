import { initCommon } from './common.js';
import { initHero, initInvite, initSuggest } from './hero.js';
import { bootData } from './api.js';
import { track } from './track.js';

initCommon();
initHero();
initInvite();
initSuggest();
track('visit', bootData().film?.id || '');
if (localStorage.getItem('ld-pending') || /[?&](reference|trxref)=/.test(location.search)) {
  import('./checkout.js').then((m) => m.resumePending(bootData().films || []));
}
