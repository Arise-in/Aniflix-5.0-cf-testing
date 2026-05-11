#!/bin/bash
sed -i "s/import DOMPurify from 'dompurify';/import DOMPurify from 'isomorphic-dompurify';/g" src/components/BrandBufferLoader.js
sed -i "s/import DOMPurify from 'dompurify';/import DOMPurify from 'isomorphic-dompurify';/g" src/components/details/tabs/Overview.js
sed -i "s/import DOMPurify from 'dompurify';/import DOMPurify from 'isomorphic-dompurify';/g" src/components/ai/MarkdownRenderer.js
sed -i "s/import DOMPurify from 'dompurify';/import DOMPurify from 'isomorphic-dompurify';/g" src/components/videoplayer/WatchInfoSection.js
