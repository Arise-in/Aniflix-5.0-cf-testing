import { fetchAniflixEpisodes } from './src/utils/aniflixEpisodeFetcher.js';
import { findAniflixMatchByAnilistId } from './src/utils/aniflixFetcher.js';

async function run() {
  const match = await findAniflixMatchByAnilistId('180745');
  console.log("Match:", match);
  if (match) {
    const cid = match.servers.Filemoon || match.servers.RpmShare;
    const eps = await fetchAniflixEpisodes('Filemoon', cid);
    console.log("Episodes:", eps);
  }
}
run();
