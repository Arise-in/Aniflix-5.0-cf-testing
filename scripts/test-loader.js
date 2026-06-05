import { transform } from 'esbuild';
import fs from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';
import path from 'path';

export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'next/link') {
    return { url: 'data:text/javascript,' + encodeURIComponent('export default function Link({children, href, ...props}) { return <a href={href} {...props}>{children}</a>; }'), format: 'module', shortCircuit: true };
  }
  if (specifier === 'sonner') {
    return { url: 'data:text/javascript,' + encodeURIComponent('export const toast = { success: () => {}, error: () => {} };'), format: 'module', shortCircuit: true };
  }

  if (specifier === '@/components/providers/AuthContext') {
     return nextResolve(pathToFileURL(path.resolve(process.cwd(), 'scripts/__mocks__/AuthContext.js')).href, context);
  }
  if (specifier === '@/lib/firestoreService') {
     return nextResolve(pathToFileURL(path.resolve(process.cwd(), 'scripts/__mocks__/firestoreService.js')).href, context);
  }
  if (specifier === '@/components/BrandSpinner') {
     return { url: 'data:text/javascript,' + encodeURIComponent('export default function BrandSpinner() { return "spinner"; }'), format: 'module', shortCircuit: true };
  }

  if (specifier.endsWith('.css') || specifier.endsWith('.scss')) {
      return { url: 'data:text/javascript,' + encodeURIComponent('export default {};'), format: 'module', shortCircuit: true };
  }

  if (specifier.startsWith('@/')) {
    const newPath = path.resolve(process.cwd(), 'src', specifier.slice(2));
    let ext = path.extname(newPath);
    let resolvedPath = newPath;
    if (!ext) {
      const exts = ['.js', '.jsx', '.ts', '.tsx', '/index.js', '/index.jsx', '/index.ts', '/index.tsx'];
      for (const e of exts) {
        if (fs.existsSync(newPath + e)) {
          resolvedPath = newPath + e;
          break;
        }
      }
    }
    return nextResolve(pathToFileURL(resolvedPath).href, context);
  }

  if (specifier.startsWith('.')) {
      try {
          return await nextResolve(specifier, context);
      } catch (e) {
          if (e.code === 'ERR_MODULE_NOT_FOUND') {
              const parentUrl = context.parentURL;
              if (parentUrl && parentUrl.startsWith('file://')) {
                  const parentPath = fileURLToPath(parentUrl);
                  const newPath = path.resolve(path.dirname(parentPath), specifier);
                  let ext = path.extname(newPath);
                  let resolvedPath = newPath;
                  if (!ext) {
                      const exts = ['.js', '.jsx', '.ts', '.tsx', '/index.js', '/index.jsx', '/index.ts', '/index.tsx'];
                      for (const e of exts) {
                          if (fs.existsSync(newPath + e)) {
                              resolvedPath = newPath + e;
                              break;
                          }
                      }
                  }
                  return nextResolve(pathToFileURL(resolvedPath).href, context);
              }
          }
          throw e;
      }
  }

  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.startsWith('data:')) {
     const source = decodeURIComponent(url.split(',')[1]);
     const { code } = await transform(source, { loader: 'jsx', format: 'esm', jsx: 'automatic' });
     return { format: 'module', shortCircuit: true, source: code };
  }

  if ((url.endsWith('.js') || url.endsWith('.jsx') || url.endsWith('.ts') || url.endsWith('.tsx')) && url.includes('/src/')) {
    const filePath = fileURLToPath(url);
    const source = fs.readFileSync(filePath, 'utf8');
    const { code } = await transform(source, { loader: 'tsx', format: 'esm', jsx: 'automatic' });
    return {
      format: 'module',
      shortCircuit: true,
      source: code,
    };
  }
  return nextLoad(url, context);
}
