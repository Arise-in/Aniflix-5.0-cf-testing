const DOMPurify = require('isomorphic-dompurify');
console.log(DOMPurify.sanitize('<iframe src="test"></iframe>', { ADD_TAGS: ['iframe'] }));
