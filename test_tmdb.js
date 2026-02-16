
const TMDB_KEY = "06859765d731200f79990231ac2c48c2";
const tmdbId = 37854; // One Piece

async function test() {
  console.log("Starting test...");
  try {
    const url = `https://api.themoviedb.org/3/tv/${tmdbId}?api_key=${TMDB_KEY}&language=en-US`;
    console.log("Fetching URL:", url);
    const res = await fetch(url);
    if (!res.ok) {
        console.log("Fetch failed with status:", res.status);
        const text = await res.text();
        console.log("Error body:", text);
        return;
    }
    const data = await res.json();
    console.log("Show Name:", data.name);
    
    const sortedSeasons = data.seasons
      .filter(s => s.season_number > 0)
      .sort((a, b) => a.season_number - b.season_number);

    let cumulative = 0;
    console.log("Season Mapping:");
    sortedSeasons.forEach(s => {
      const start = cumulative + 1;
      const end = cumulative + s.episode_count;
      console.log(`S${s.season_number}: ${s.episode_count} eps, Absolute: ${start}-${end}`);
      cumulative += s.episode_count;
    });
    console.log("Total Cumulative:", cumulative);
  } catch (err) {
    console.error("Test error:", err);
  }
}

test();



// {
//  "projectId": "df993534-4264-4469-be8f-ed7ad812cb42",
//  "createdAt": 1768046457782,
//  "startupCommands": [
//    "bun install; bun add next@14.2.13; bun run dev"
//  ],
//  "vercelProjectId": "prj_Ntdqfg8O0LTi8q8jnqDxi5A3BTIV",
//  "deployedWithUserToken": true
//}