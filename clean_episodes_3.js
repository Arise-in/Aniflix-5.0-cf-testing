const fs = require('fs');
let code = fs.readFileSync('src/app/api/anime/episodes/route.js', 'utf8');

code = code.replace(/bellion: true,/g, '');
code = code.replace(/const beruSeasonOffset[\s\S]*?\} \n/g, '');
code = code.replace(/const beruByNumber[\s\S]*?\}\n/g, '');

fs.writeFileSync('src/app/api/anime/episodes/route.js', code);
