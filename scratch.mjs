import { redis } from './src/lib/rediscache.js';

async function run() {
  try {
    const res = await fetch("http://localhost:3000/api/aniflix/match?anilistId=180745");
    const json = await res.json();
    console.log("Match JSON:", JSON.stringify(json, null, 2));

    if (json.match) {
       const cid = json.match.servers.Filemoon || json.match.servers.RpmShare;
       if (cid) {
          // let's fetch episodes from filemoon
          const epRes = await fetch("https://filemoonapi.com/api/file/list?key=41699mweosr1y3p18r5m&fld_id=" + cid);
          const epJson = await epRes.json();
          console.log("Episodes API:", JSON.stringify(epJson, null, 2));
       }
    }
  } catch(e) {
    console.error(e);
  }
}
run();
