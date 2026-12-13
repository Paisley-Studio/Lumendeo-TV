import { AbsoluteFill, Img, staticFile } from 'remotion';
import { LogoLockup } from '../components/Logo';
import '../components/fonts';

// Development: official PNG (left) beside the vector rebuild (right) to check the lockup matches.
export const LogoCompare: React.FC = () => (
  <AbsoluteFill style={{ background: '#01294A', flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 120 }}>
    <Img src={staticFile('images/brand/logo-full.png')} style={{ height: 818 }} />
    <LogoLockup height={818} glow={0} sweep={0.45} />
  </AbsoluteFill>
);
