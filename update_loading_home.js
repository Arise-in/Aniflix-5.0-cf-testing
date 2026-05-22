const fs = require('fs');

let content = fs.readFileSync('src/app/(home)/loading.js', 'utf8');

// Replace standard block skeletons with Skeleton module or similar
content = content.replace(/<div className="skel w-full rounded-xl" style=\{\{ height: 'clamp\(180px, 35vw, 420px\)' \}\} \/>/,
  '<Skeleton className="w-full" style={{ height: "clamp(180px, 35vw, 420px)" }} />');

// More generalized replacement for Loading Component
// I see I missed that Skeleton itself from react-loading-skeleton could be used directly but it is requested to look like HomeClient
