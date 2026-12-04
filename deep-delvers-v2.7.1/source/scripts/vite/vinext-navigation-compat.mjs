import {readFileSync, realpathSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {verifyNavigationChunks} from '../verify-production-navigation.mjs';

const affected = {vinext:'1.0.0-beta.5', rolldown:'1.0.1'};
const normalize = value => value.replaceAll('\\', '/');

// Rolldown 1.0.1 loses the namespace of a dynamically imported module when
// that module is already included in an entry chunk. Vinext's cached dynamic
// navigation imports trigger it. Static namespaces retain the export names
// while preserving Link, RSC navigation, and the mounted root audio provider.
// This does not modify node_modules and does not affect dev, SSR, or RSC code.
export function vinextNavigationCompat() {
  let enabled = false;
  const targets = new Map();
  const transformed = new Set();
  return {
    name:'sites-vinext-navigation-compat',
    apply:'build',
    enforce:'pre',
    configResolved(config) {
      const vinextDirectory = path.join(config.root, 'node_modules/vinext');
      const vinextVersion = JSON.parse(readFileSync(path.join(vinextDirectory, 'package.json'), 'utf8')).version;
      const resolve = createRequire(path.join(config.root, 'package.json'));
      const viteResolve = createRequire(resolve.resolve('vite/package.json'));
      const rolldownVersion = JSON.parse(readFileSync(viteResolve.resolve('rolldown/package.json'), 'utf8')).version;
      enabled = vinextVersion === affected.vinext && rolldownVersion === affected.rolldown;
      targets.set(normalize(realpathSync(path.join(vinextDirectory, 'dist/shims/link.js'))), [
        './navigation.js', './internal/hybrid-client-route-owner.js',
        '../server/app-elements.js', '../server/app-rsc-cache-busting.js',
        '../server/app-rsc-render-mode.js', '../server/headers.js',
      ]);
      targets.set(normalize(realpathSync(path.join(vinextDirectory, 'dist/shims/navigation.js'))), [
        './internal/hybrid-client-route-owner.js', './internal/app-route-prefetch-policy.js',
      ]);
    },
    transform(code, id) {
      const target = normalize(id.split('?')[0]);
      const specifiers = targets.get(target);
      if (!enabled || this.environment.name !== 'client' || !specifiers) return null;
      const imports = [];
      for (const [index, specifier] of specifiers.entries()) {
        const dynamicImport = `import(${JSON.stringify(specifier)})`;
        if (!code.includes(dynamicImport)) this.error(`Vinext navigation import changed: ${specifier}. Review the scoped compatibility fix.`);
        const namespace = `__sitesNavigationNamespace${index}`;
        imports.push(`import * as ${namespace} from ${JSON.stringify(specifier)};`);
        code = code.replaceAll(dynamicImport, `Promise.resolve(${namespace})`);
      }
      const prefix = imports.join('\n');
      code = code.startsWith('"use client";') ? code.replace('"use client";', `"use client";\n${prefix}`) : `${prefix}\n${code}`;
      transformed.add(target);
      return {code, map:null};
    },
    generateBundle(_options, bundle) {
      if (this.environment.name !== 'client') return;
      if (enabled && transformed.size !== targets.size) this.error('The expected Vinext navigation compatibility transforms did not all run.');
      const chunks = new Map(Object.values(bundle).filter(item => item.type === 'chunk').map(item => [item.fileName, item.code]));
      try {
        verifyNavigationChunks(chunks);
      } catch (error) {
        this.error(`Production navigation verification failed: ${error.message}`);
      }
    },
  };
}
