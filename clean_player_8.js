const fs = require('fs');
let code = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');

code = code.replace(/\/\/ ── AnimePahe path ──[\s\S]*?triggerError\("AnimePahe source unavailable\."\); setLoading\(false\); return;\n\s*\}/g, '');

fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', code);
