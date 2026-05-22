const fs = require('fs');

let content = fs.readFileSync('src/app/HomeClient.js', 'utf8');

// The HomeClient currently renders custom fallback loading states that might be black/broken with the CSS change
// The user asked to "use some sort of skeleton modules" and to "make them look exactly how it looked when content id loaded fully"
// This indicates the user explicitly wanted the 'react-loading-skeleton' library imported to build the layout skeletons in Next dynamic imports.

content = content.replace(/const sectionShellClass = 'w-full rounded-\[28px\] border border-white\/5 bg-white\/\[0\.03\] skel'/g, "import Skeleton from 'react-loading-skeleton'\nimport 'react-loading-skeleton/dist/skeleton.css'\n\nconst sectionShellClass = 'w-full rounded-[28px] border border-white/5 bg-white/[0.03] skel'");

content = content.replace(/<div className=\{\`\$\{sectionShellClass\} h-\[([0-9]+)px\]\`\} \/>/g, "<Skeleton height={$1} className=\"w-full rounded-[28px] border border-white/5\" />");

content = content.replace(/<div className="h-\[560px\] rounded-\[32px\] border border-white\/5 bg-white\/\[0\.03\] skel" \/>/g, '<Skeleton height={560} className="rounded-[32px] border border-white/5" />');

// Herosection dynamic loader
content = content.replace(/<div className="h-10 w-\[6px\] rounded-full bg-red-500" \/>/, '<Skeleton className="h-10 w-[6px] rounded-full" />');
content = content.replace(/<div className="h-6 w-44 rounded-full bg-white\/10" \/>/, '<Skeleton className="h-6 w-44 rounded-full" />');

content = content.replace(/<div className="relative aspect-\[1\.94\/1\] skel bg-white\/5">\n.*<div className="absolute right-0 top-0 h-12 w-36 rounded-bl-\[24px\] bg-white\/10" \/>\n.*<div className="absolute inset-x-0 bottom-0 p-4">\n.*<div className="h-4 w-3\/4 rounded-full bg-white\/10" \/>\n.*<div className="mt-2 h-3\.5 w-1\/2 rounded-full bg-white\/5" \/>\n.*<\/div>\n.*<\/div>/g, '<Skeleton className="relative aspect-[1.94/1] w-full" />');

fs.writeFileSync('src/app/HomeClient.js', content);
