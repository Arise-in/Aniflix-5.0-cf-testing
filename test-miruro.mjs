import { fetchMiruroRecent } from './src/lib/miruro.ts';
fetchMiruroRecent(1, 30).then(console.log).catch(console.error);
