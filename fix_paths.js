const fs = require('fs');
const path = require('path');

const profileDir = path.join(process.cwd(), 'src', 'app', 'profile');
const dirs = fs.readdirSync(profileDir);

console.log('Directories found:', dirs);

dirs.forEach(dir => {
  if (dir === '[userId]') {
    console.log('Found [userId], deleting...');
    const target = path.join(profileDir, dir);
    fs.rmSync(target, { recursive: true, force: true });
    console.log('Deleted [userId]');
  }
});
