import { pathToFileURL } from 'url';
import { dirname, join } from 'path';

const basePath = pathToFileURL(join(process.cwd(), '/src')).href;

export async function resolve(specifier, context, defaultResolve) {
  if (specifier === 'next/server') {
    return {
      url: pathToFileURL(join(process.cwd(), 'node_modules/next/server.js')).href,
      format: 'commonjs',
      shortCircuit: true
    };
  }

  if (specifier.startsWith('@/')) {
    const relativePath = specifier.replace(/^@\//, '');
    const newUrl = new URL(relativePath, basePath + '/').href;

    // Some path aliases don't have .js extension. Node needs the extension.
    try {
      return await defaultResolve(newUrl, context, defaultResolve);
    } catch(e) {
      if (e.code === 'ERR_MODULE_NOT_FOUND') {
        return defaultResolve(newUrl + '.js', context, defaultResolve);
      }
      throw e;
    }
  }

  return defaultResolve(specifier, context, defaultResolve);
}
