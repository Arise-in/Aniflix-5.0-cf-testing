const fs = require('fs');
const content = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');
console.log(content.split('\n')[2001]);
