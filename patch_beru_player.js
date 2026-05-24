const fs = require('fs');
const file = 'src/components/videoplayer/BeruPlayer.js';
let code = fs.readFileSync(file, 'utf8');

code = code.replace(
    '        type: seedSource.type || guessMediaType(seedSource.streamUrl),',
    '        type: seedSource.type || guessMediaType(seedSource.streamUrl),\n          ...(seedSource.type === "animetsu" ? { file: seedSource.src } : {})'
);

code = code.replace(
    /seedSource\.streamUrl/g,
    "(seedSource.src || seedSource.streamUrl)"
);

fs.writeFileSync(file, code);
console.log("Patched BeruPlayer");
