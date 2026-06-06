const fs = require('fs');

let rCode = fs.readFileSync('src/app/api/anime/episodes/route.js', 'utf8');
const linesR = rCode.split('\n');
console.log("route.js lines 800-820:");
for(let i=799; i<820; i++) {
  console.log(`${i+1}: ${linesR[i]}`);
}

let pCode = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');
const linesP = pCode.split('\n');
console.log("\nPlayerComponent.js lines 175-195:");
for(let i=174; i<195; i++) {
  console.log(`${i+1}: ${linesP[i]}`);
}

console.log("\nPlayerComponent.js lines 320-335:");
for(let i=319; i<335; i++) {
  console.log(`${i+1}: ${linesP[i]}`);
}

let iCode = fs.readFileSync('src/utils/extractors/servers/Igris.ts', 'utf8');
const linesI = iCode.split('\n');
console.log("\nIgris.ts lines 105-125:");
for(let i=104; i<125; i++) {
  console.log(`${i+1}: ${linesI[i]}`);
}
