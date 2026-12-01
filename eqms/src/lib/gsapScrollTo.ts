import { ScrollToPlugin } from 'gsap/ScrollToPlugin';
import { gsap } from './gsap';

// Use the same GSAP instance; ScrollToPlugin owns scroll-behavior and input interruption.
gsap.registerPlugin(ScrollToPlugin);

export { gsap };
