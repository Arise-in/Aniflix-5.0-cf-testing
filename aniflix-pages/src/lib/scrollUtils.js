import { usePerf } from './store';

export function useScrollBehavior() {
  const { smoothScroll } = usePerf((state) => state);
  return smoothScroll ? 'smooth' : 'auto';
}