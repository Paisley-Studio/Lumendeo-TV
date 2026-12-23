import {loadFont} from '@remotion/fonts';
import {staticFile} from 'remotion';

export const brand = 'Quicksand';
loadFont({family: brand, url: staticFile('fonts/quicksand.woff2'), weight: '300 700'});
