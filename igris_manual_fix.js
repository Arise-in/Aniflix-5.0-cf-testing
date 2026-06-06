const fs = require('fs');

// Fix Igris.ts syntax
let igrisCode = fs.readFileSync('src/utils/extractors/servers/Igris.ts', 'utf8');

const target3 = `            break;
          }
          throw new Error(\`HTTP status \${res.status}\`);
        } catch (err: any) {
          lastError = err instanceof Error ? err : new Error(String(err));
          retryCount++;
          if (retryCount < 3) await new Promise(r => setTimeout(r, 1000 * Math.pow(2, retryCount - 1)));
        }
      }
      if (success) break;
    }`;

const replacement3 = `            break;
          }
          throw new Error(\`HTTP status \${res.status}\`);
        } catch (err: any) {
          lastError = err instanceof Error ? err : new Error(String(err));
          retryCount++;
          if (retryCount < 3) await new Promise(r => setTimeout(r, 1000 * Math.pow(2, retryCount - 1)));
        }
      }
      if (success) break;
    }`;

igrisCode = igrisCode.replace(target3, replacement3);
fs.writeFileSync('src/utils/extractors/servers/Igris.ts', igrisCode);
