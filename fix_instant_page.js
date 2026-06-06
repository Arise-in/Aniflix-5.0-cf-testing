const fs = require('fs');
let code = fs.readFileSync('src/app/anime/watch/instant/page.js', 'utf8');

if (!code.includes("export const runtime = 'edge';")) {
  code = "export const runtime = 'edge';\n" + code;
  fs.writeFileSync('src/app/anime/watch/instant/page.js', code);
}
