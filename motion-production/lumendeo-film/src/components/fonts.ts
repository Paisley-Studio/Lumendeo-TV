import { loadFont } from '@remotion/fonts';
import { continueRender, delayRender, staticFile } from 'remotion';
import { BRAND } from '../config/production';

// Quicksand is LumenDeo's typeface (variable, weights 300-700), copied from the site's public/fonts.
const handle = delayRender('Loading Quicksand');
loadFont({ family: BRAND.font, url: staticFile('fonts/quicksand.woff2'), weight: '300 700' })
  .then(() => continueRender(handle))
  .catch((e) => { console.warn('Quicksand failed to load, using fallback', e); continueRender(handle); });

export const FONT = `"${BRAND.font}", system-ui, sans-serif`;
