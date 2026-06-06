const fs = require('fs');
let code = fs.readFileSync('src/app/api/hlsproxy/route.js', 'utf8');

code = code.replace(/if \(hostname === 'kwik\.cx'\) return true;\n/g, '');
code = code.replace(/if \(hostname === 'pahe\.win'\) return true;\n/g, '');
code = code.replace(/if \(\/\^vault-\[\\w-\]\+\\\.kwik\\.cx\$\/i\.test\(hostname\)\) return true;\n/g, '');

fs.writeFileSync('src/app/api/hlsproxy/route.js', code);
