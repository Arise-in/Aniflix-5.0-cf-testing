const fs = require('fs');
const file = 'src/components/videoplayer/BeruPlayer.js';
let code = fs.readFileSync(file, 'utf8');

code = code.replace(/\[currentSource\?.streamUrl, currentTime, duration, isPlaying, \(seedSource\?.src \|\| seedSource\?.streamUrl\), track\]/g, "[currentSource?.streamUrl, currentTime, duration, isPlaying, seedSource?.src, seedSource?.streamUrl, track]");
code = code.replace(/scriptReady, \(seedSource\?.src \|\| seedSource\?.streamUrl\)/g, "scriptReady, seedSource?.src, seedSource?.streamUrl");

fs.writeFileSync(file, code);
console.log("Patched BeruPlayer 3");
