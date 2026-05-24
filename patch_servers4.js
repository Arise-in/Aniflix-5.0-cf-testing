const fs = require('fs');
const file = 'src/components/videoplayer/PlayerComponent.js';
let code = fs.readFileSync(file, 'utf8');

code = code.replace(/setPlayerMode, togglePlayerMode\n    \]/g, "setPlayerMode, togglePlayerMode, servers\n    ]");
code = code.replace(/setAniflixServerName\n    \]\)/g, "setAniflixServerName, servers\n    ])");
code = code.replace(/setWatchRoute, zoroRetryInFlightRef\n    \]/g, "setWatchRoute, zoroRetryInFlightRef, servers\n    ]");

fs.writeFileSync(file, code);
console.log("Patched missing deps");
