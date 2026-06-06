const fs = require('fs');
let code = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');

code = code.replace(/\/\/ ── AnimePahe path ──[\s\S]*?\/\/ ── Direct path ──/g, '// ── Direct path ──');

fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', code);
