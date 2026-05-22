const fs = require('fs');

let content = fs.readFileSync('src/app/anime/watch/[[...watchid]]/page.js', 'utf8');

if (!content.includes("import Skeleton from 'react-loading-skeleton'")) {
    content = content.replace(/import WatchSkeleton from "@\/components\/videoplayer\/WatchSkeleton";/, 'import WatchSkeleton from "@/components/videoplayer/WatchSkeleton";\nimport Skeleton from \'react-loading-skeleton\';\nimport \'react-loading-skeleton/dist/skeleton.css\';');
}

// Replace simplistic skeletons with react-loading-skeleton
content = content.replace(/<div className="aspect-video rounded-lg border border-white\/\[0\.05\] bg-\[#0a0a0d\]" \/>/g, '<Skeleton className="aspect-video rounded-lg border border-white/[0.05]" />');

content = content.replace(/<div className="h-40 w-full rounded-xl border border-white\/\[0\.05\] bg-\[#0a0a0d\] mt-4" \/>/g, '<Skeleton height={160} className="w-full rounded-xl border border-white/[0.05] mt-4" />');

content = content.replace(/const panelSkeleton = \(className, height = 240\) => \([\s\S]*?\);\n/m, 'const panelSkeleton = (className, height = 240) => (\n  <Skeleton className={`w-full rounded-xl border border-white/[0.05] ${className}`} height={height} />\n);\n');

fs.writeFileSync('src/app/anime/watch/[[...watchid]]/page.js', content);
