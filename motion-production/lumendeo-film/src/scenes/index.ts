import { BrandRevealScene } from './BrandRevealScene';
import { FamilyScene } from './FamilyScene';
import { FinaleScene } from './FinaleScene';
import { OpeningScene } from './OpeningScene';
import { StoryMontage } from './StoryMontage';
import { TogetherScene } from './TogetherScene';

export const SCENES = {
  opening: OpeningScene,
  family: FamilyScene,
  together: TogetherScene,
  montage: StoryMontage,
  brand: BrandRevealScene,
  finale: FinaleScene,
} as const;
