const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, 'src', 'app', 'api', 'auth', '[...nextauth]', 'route.js');
const content = fs.readFileSync(filePath, 'utf8');
console.log(content);
