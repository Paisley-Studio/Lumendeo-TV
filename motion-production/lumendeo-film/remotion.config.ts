// Remotion CLI configuration. https://remotion.dev/docs/config
import { Config } from '@remotion/cli/config';

Config.setRspack(true);
Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(95);
Config.setOverwriteOutput(true);
// Keep premounting short: each 3D scene owns a WebGL context.
Config.setDefaultPremountInSeconds(1);
// WebGL backend. 'angle' uses the local GPU; CI runners without a GPU use 'swangle' (software).
// Set REMOTION_GL to override, e.g. REMOTION_GL=swangle npm run render:preview
Config.setChromiumOpenGlRenderer((process.env.REMOTION_GL as 'angle' | 'swangle' | 'egl' | 'swiftshader' | 'vulkan' | 'angle-egl' | undefined) ?? 'angle');
// Long 3D frames and texture loads on slow CI machines.
Config.setDelayRenderTimeoutInMilliseconds(120000);
