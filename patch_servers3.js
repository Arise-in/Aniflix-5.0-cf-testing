const fs = require('fs');
const file = 'src/components/videoplayer/PlayerComponent.js';
let code = fs.readFileSync(file, 'utf8');

code = code.replace(/animetsuService\.getServers/g, "require('@/lib/animetsuService').animetsuService.getServers");
code = code.replace("    const { animetsuService, fetchWithAnimetsuFallback } = require('@/lib/animetsuService');", "");

fs.writeFileSync(file, code);
console.log("Patched animetsuService");
