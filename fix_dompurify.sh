#!/bin/bash

# BrandBufferLoader
sed -i "s/import DOMPurify from 'isomorphic-dompurify';/import DOMPurify from 'dompurify';/g" src/components/BrandBufferLoader.js
sed -i "s/dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(svgMarkup) }}/dangerouslySetInnerHTML={{ __html: typeof window !== 'undefined' ? DOMPurify.sanitize(svgMarkup) : svgMarkup }}/g" src/components/BrandBufferLoader.js

# Overview
sed -i "s/import DOMPurify from 'isomorphic-dompurify';/import DOMPurify from 'dompurify';/g" src/components/details/tabs/Overview.js
sed -i "s/dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(descriptionHtml) }}/dangerouslySetInnerHTML={{ __html: typeof window !== 'undefined' ? DOMPurify.sanitize(descriptionHtml) : descriptionHtml }}/g" src/components/details/tabs/Overview.js
sed -i "s/__html: showFullDescription ? DOMPurify.sanitize(descriptionHtml) : DOMPurify.sanitize(\`\${descriptionHtml?.slice(0, 320)}\${descriptionHtml?.length > 320 ? '...' : ''}\`),/__html: typeof window !== 'undefined' ? (showFullDescription ? DOMPurify.sanitize(descriptionHtml) : DOMPurify.sanitize(\`\${descriptionHtml?.slice(0, 320)}\${descriptionHtml?.length > 320 ? '...' : ''}\`)) : (showFullDescription ? descriptionHtml : \`\${descriptionHtml?.slice(0, 320)}\${descriptionHtml?.length > 320 ? '...' : ''}\`),/g" src/components/details/tabs/Overview.js

# MarkdownRenderer
sed -i "s/import DOMPurify from 'isomorphic-dompurify';/import DOMPurify from 'dompurify';/g" src/components/ai/MarkdownRenderer.js
sed -i "s/const html = useMemo(() => DOMPurify.sanitize(markdownToHtml(content)), \[content\]);/const html = useMemo(() => typeof window !== 'undefined' ? DOMPurify.sanitize(markdownToHtml(content)) : markdownToHtml(content), [content]);/g" src/components/ai/MarkdownRenderer.js

# WatchInfoSection
sed -i "s/import DOMPurify from 'isomorphic-dompurify';/import DOMPurify from 'dompurify';/g" src/components/videoplayer/WatchInfoSection.js
sed -i "s/dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(icon.replace(\/width=\"\[\^\"\]\*\"\/, \`width=\"\${size}\"\`).replace(\/height=\"\[\^\"\]\*\"\/, \`height=\"\${size}\"\`)) }}/dangerouslySetInnerHTML={{ __html: typeof window !== 'undefined' ? DOMPurify.sanitize(icon.replace(\/width=\"\[\^\"\]\*\"\/, \`width=\"\${size}\"\`).replace(\/height=\"\[\^\"\]\*\"\/, \`height=\"\${size}\"\`), { ADD_TAGS: ['iframe', 'embed', 'object'], ADD_ATTR: ['allowfullscreen', 'frameborder', 'sandbox', 'scrolling'] }) : icon.replace(\/width=\"\[\^\"\]\*\"\/, \`width=\"\${size}\"\`).replace(\/height=\"\[\^\"\]\*\"\/, \`height=\"\${size}\"\`) }}/g" src/components/videoplayer/WatchInfoSection.js
