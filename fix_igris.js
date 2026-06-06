const fs = require('fs');

let igrisCode = fs.readFileSync('src/utils/extractors/servers/Igris.ts', 'utf8');

// The syntax error is:
// 112 |           throw new Error(`HTTP status ${res.status}`);
// 113 |         } catch (err) {
//                  ^^^^^
// 114 |           const errorObj = err instanceof Error ? err : new Error(String(err));
// 115 |           lastError = errorObj;
// 116 |           retryCount++;
// 117 |           if (retryCount < 3) await new Promise(r => setTimeout(r, 1000 * Math.pow(2, retryCount - 1)));
// 118 |         }
// 119 |       }
// 120 |       if (success) break;
//       ^
// 121 |     }
// 122 |
// 123 |     if (!apiDomain) {

igrisCode = igrisCode.replace(
  "        } catch (err) {\n          const errorObj = err instanceof Error ? err : new Error(String(err));\n          lastError = errorObj;\n          retryCount++;\n          if (retryCount < 3) await new Promise(r => setTimeout(r, 1000 * Math.pow(2, retryCount - 1)));\n        }\n      }\n      if (success) break;\n    }\n\n    if (!apiDomain) {",
  "        } catch (err: any) {\n          lastError = err instanceof Error ? err : new Error(String(err));\n          retryCount++;\n          if (retryCount < 3) await new Promise(r => setTimeout(r, 1000 * Math.pow(2, retryCount - 1)));\n        }\n      }\n      if (success) break;\n    }\n\n    if (!apiDomain) {"
);

// Second syntax error is around line 374:
// Expected '}', got '<eof>'
// This means we are missing a closing brace at the end of the file.
igrisCode = igrisCode + "\n  }\n}\n";

fs.writeFileSync('src/utils/extractors/servers/Igris.ts', igrisCode);
