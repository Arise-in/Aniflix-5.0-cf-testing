const fs = require('fs');
let code = fs.readFileSync('src/app/api/anime/episodes/route.js', 'utf8');

// Remove bellion / zoro block
const bellionStartStr = 'const bellion = bellionByNumber.get(num);';
const bellionEndStr = `          } else if (toggles.zoro && zoro?.id) {
            servers.jap.push(
              mapServerEntry("Zoro", englishProviderId, true, { stream_provider: "legacy-zoro" }),
            );
            servers.eng.push(
              mapServerEntry("Zoro", englishProviderId, true, { stream_provider: "legacy-zoro" }),
            );
          }
        }`;
let bellionStart = code.indexOf(bellionStartStr);
let bellionEnd = code.indexOf(bellionEndStr);
if (bellionStart !== -1 && bellionEnd !== -1) {
  code = code.substring(0, bellionStart) + code.substring(bellionEnd + bellionEndStr.length);
}

// Remove animepahe mapping block
const beruStartStr = 'const beruEntries = beruByNumber.get(num) || [];';
const beruEndStr = `          servers.eng.push(
            mapServerEntry("AnimePahe", protectedAnimePaheLinks[0], false, {
              stream_provider: "animepahe",
            }),
          );
        }`;
let beruStart = code.indexOf(beruStartStr);
let beruEnd = code.indexOf(beruEndStr);
if (beruStart !== -1 && beruEnd !== -1) {
  code = code.substring(0, beruStart) + code.substring(beruEnd + beruEndStr.length);
}

// Strip out returning variables in payload
code = code.replace(/animepahe_links: protectedAnimePaheLinks,/g, '');
code = code.replace(/animepahe_ids: beruIds,/g, '');
code = code.replace(/animepahe_mal_id: beruIds\?\.mal_id \|\| null,/g, '');
code = code.replace(/animepahe_absolute_number: beruEntries\[0\]\?\.absoluteNumber \|\| null,/g, '');
code = code.replace(/animepahe_season_offset: beruSeasonOffset,/g, '');
code = code.replace(/animepahe_skip_lookup:[^:]*?: null,/gs, '');

code = code.replace(/animepahe:[^,]+,/g, '');
code = code.replace(/beru:[^,]+,/g, '');
code = code.replace(/reanime:[^,]+,/g, '');
code = code.replace(/Reanime:[^,]+,/g, '');
code = code.replace(/AnimePahe:[^,]+,/g, '');

fs.writeFileSync('src/app/api/anime/episodes/route.js', code);
