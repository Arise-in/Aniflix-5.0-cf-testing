import { transformSync } from 'next/dist/build/swc/index.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

export async function resolve(specifier, context, nextResolve) {
  let target = specifier;
  if (specifier.startsWith('@/')) {
    const root = process.cwd();
    target = path.join(root, 'src', specifier.slice(2));
  } else if (specifier.startsWith('.') && context.parentURL && !context.parentURL.startsWith('data:')) {
    const parentPath = fileURLToPath(context.parentURL);
    target = path.resolve(path.dirname(parentPath), specifier);
  } else {
    return nextResolve(specifier, context);
  }

  if (target) {
    if (!fs.existsSync(target) && fs.existsSync(target + '.js')) {
      target += '.js';
    } else if (!fs.existsSync(target) && fs.existsSync(target + '/index.js')) {
      target += '/index.js';
    }
    return nextResolve(pathToFileURL(target).href, context);
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.startsWith('data:')) {
    return nextLoad(url, context);
  }
  if (url.endsWith('.js') && url.includes('/src/')) {
    const format = 'module';
    const source = fs.readFileSync(new URL(url), 'utf-8');
    try {
      const { code } = transformSync(source, {
        jsc: {
          parser: { syntax: 'ecmascript', jsx: true },
          target: 'es2022'
        },
        module: { type: 'es6' }
      });
      return { format, source: code, shortCircuit: true };
    } catch (e) {
      // ignore
    }
  }
  return nextLoad(url, context);
}
