const fs = require('fs');
let code = fs.readFileSync('src/app/api/hlsproxy/route.js', 'utf8');

code = code.replace(/https:\/\/kwik\.cx\//g, 'https://miruro.bz/');
code = code.replace(/https:\/\/kwik\.cx/g, 'https://miruro.bz');
code = code.replace(/<kwik-embed-url>/g, '<embed-url>');
code = code.replace(/token \? 'animepahe' : 'direct'/g, "'direct'");

fs.writeFileSync('src/app/api/hlsproxy/route.js', code);
