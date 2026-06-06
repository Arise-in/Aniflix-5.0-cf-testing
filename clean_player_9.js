const fs = require('fs');
let code = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');

code = code.replace(/const loadAnimePahe = \(buf\) => \{[\s\S]*?return;\n\s*\}/g, '');
code = code.replace(/const buffered = getBufferedAnimePahe\(id, epNum\);[\s\S]*?setLoading\(false\); return;/g, '');

fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', code);
