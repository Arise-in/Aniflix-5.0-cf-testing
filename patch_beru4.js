const fs = require('fs');
const file = 'src/components/videoplayer/BeruPlayer.js';
let code = fs.readFileSync(file, 'utf8');

code = code.replace(/\(seedSource\?.src \|\| seedSource\?.streamUrl\),/g, "seedSource?.src, seedSource?.streamUrl,");

fs.writeFileSync(file, code);
console.log("Patched BeruPlayer 4");
