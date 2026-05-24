const fs = require('fs');
const file = 'src/lib/animetsuService.js';
let code = fs.readFileSync(file, 'utf8');

code = code.replace(/result\.data\.anilistId = result\.data\.anilist_id;/g, "result.data.anilistId = result.data.anilist_id || result.data.id;");
code = code.replace(/anilistId: item\.anilist_id/g, "anilistId: item.anilist_id || item.id");

fs.writeFileSync(file, code);
console.log("Patched animetsuService anilistId");
