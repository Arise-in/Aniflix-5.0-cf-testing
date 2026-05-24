const fs = require('fs');
const file = 'src/components/videoplayer/PlayerComponent.js';
let code = fs.readFileSync(file, 'utf8');

code = code.replace(/getServers\(\)/g, "servers");
code = code.replace(/const staticServers = servers;/g, "const staticServers = getServers();");

fs.writeFileSync(file, code);
console.log("Patched getServers() -> servers");
