const fs = require('fs');
const path = require('path');

function searchInDir(dir, pattern) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);
    if (stat.isDirectory() && !file.includes('node_modules') && !file.includes('.next')) {
      searchInDir(filePath, pattern);
    } else if (stat.isFile() && (file.endsWith('.js') || file.endsWith('.jsx') || file.endsWith('.ts') || file.endsWith('.tsx'))) {
      const content = fs.readFileSync(filePath, 'utf8');
      if (content.toLowerCase().includes(pattern.toLowerCase())) {
        console.log('Found in:', filePath);
        const lines = content.split('\n');
        lines.forEach((line, i) => {
          if (line.toLowerCase().includes(pattern.toLowerCase())) {
            console.log(`  Line ${i+1}: ${line.trim().substring(0, 200)}`);
          }
        });
      }
    }
  }
}

searchInDir(path.join(__dirname, 'src'), 'feedback');
searchInDir(path.join(__dirname, 'src'), 'contact');
