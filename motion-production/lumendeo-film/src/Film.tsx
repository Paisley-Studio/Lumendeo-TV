import {AbsoluteFill} from 'remotion';
import {Finish} from './components/Finish';
import {Shots} from './components/Shots';
import {Sound} from './components/Sound';
import {Titles} from './components/Titles';

export const Film: React.FC = () => (
  <AbsoluteFill style={{backgroundColor: 'black'}}>
    <Shots />
    <Titles />
    <Finish />
    <Sound />
  </AbsoluteFill>
);
