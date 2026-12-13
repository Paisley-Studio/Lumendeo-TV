import { AbsoluteFill } from 'remotion';
import { SCENES } from '../scenes';
import '../components/fonts';

// Development: render one scene standalone for quick checks.
export const SceneLab: React.FC<{ scene: string }> = ({ scene }) => {
  const C = SCENES[scene as keyof typeof SCENES];
  return <AbsoluteFill>{C ? <C /> : null}</AbsoluteFill>;
};
