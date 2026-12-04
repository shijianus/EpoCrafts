import assert from 'node:assert/strict';
import {readdir, readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';

// Inspect the emitted module graph, not source code or a patch marker. In the
// affected build, Link imports the entry chunk's namespace, whose exports are
// minified names; neither navigation function exists under its expected name.
export function verifyNavigationChunks(chunks) {
  const link = [...chunks].find(([file,code]) => /^link-[^/]+\.js$/.test(path.posix.basename(file)) && code.includes('[vinext] RSC prefetch setup error:'));
  assert.ok(link, 'Production Link chunk is missing; navigation was not verified.');
  const modules = new Map();
  function moduleAt(file) {
    if (modules.has(file)) return modules.get(file);
    assert.ok(chunks.has(file), `Missing production JavaScript dependency: ${file}`);
    const ast = ts.createSourceFile(file, chunks.get(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    const module = {file, ast, symbols:new Map(), exports:new Map()};
    modules.set(file, module);
    for (const statement of ast.statements) {
      if (ts.isFunctionDeclaration(statement) && statement.name) {
        module.symbols.set(statement.name.text, {kind:'function'});
      } else if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (ts.isIdentifier(declaration.name)) module.symbols.set(declaration.name.text, {expression:declaration.initializer});
        }
      } else if (ts.isImportDeclaration(statement) && statement.importClause) {
        const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), statement.moduleSpecifier.text));
        const bindings = statement.importClause.namedBindings;
        if (bindings && ts.isNamedImports(bindings)) {
          for (const element of bindings.elements) module.symbols.set(element.name.text, {target, name:(element.propertyName ?? element.name).text});
        } else if (bindings && ts.isNamespaceImport(bindings)) module.symbols.set(bindings.name.text, {kind:'module', file:target});
      } else if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
        for (const element of statement.exportClause.elements) {
          module.exports.set(element.name.text, {
            file:statement.moduleSpecifier ? path.posix.normalize(path.posix.join(path.posix.dirname(file), statement.moduleSpecifier.text)) : file,
            name:(element.propertyName ?? element.name).text,
          });
        }
      }
    }
    return module;
  }
  function symbol(file, name, seen = new Set()) {
    const key = `${file}#${name}`;
    assert.ok(!seen.has(key), `Circular navigation export alias: ${key}`);
    const next = new Set(seen).add(key);
    const binding = moduleAt(file).symbols.get(name);
    if (!binding) return undefined;
    if (binding.kind) return binding;
    if (binding.target) return exported(binding.target, binding.name, next);
    return expression(file, binding.expression, next);
  }
  function exported(file, name, seen = new Set()) {
    const binding = moduleAt(file).exports.get(name);
    return binding ? symbol(binding.file, binding.name, seen) : undefined;
  }
  function expression(file, node, seen = new Set()) {
    if (!node) return undefined;
    if (ts.isParenthesizedExpression(node)) return expression(file, node.expression, seen);
    if (ts.isIdentifier(node)) return symbol(file, node.text, seen);
    if (ts.isFunctionExpression(node) || ts.isArrowFunction(node)) return {kind:'function'};
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return {kind:'string'};
    if (ts.isNumericLiteral(node) || ts.isBinaryExpression(node) || ts.isPrefixUnaryExpression(node)) return {kind:'value'};
    if (ts.isObjectLiteralExpression(node)) {
      const properties = new Map();
      for (const item of node.properties) {
        if (ts.isPropertyAssignment(item)) properties.set(item.name.text, {file, expression:item.initializer});
        else if (ts.isMethodDeclaration(item)) properties.set(item.name.text, {kind:'function'});
        else if (ts.isShorthandPropertyAssignment(item)) properties.set(item.name.text, {file, expression:item.name});
      }
      return {kind:'namespace', properties};
    }
    // Rolldown represents namespace exports with getter arrows in its helper.
    if (ts.isCallExpression(node) && node.arguments.length === 1 && ts.isObjectLiteralExpression(node.arguments[0])) {
      const properties = new Map();
      for (const property of node.arguments[0].properties) {
        if (!ts.isPropertyAssignment(property)) continue;
        const getter = property.initializer;
        if (ts.isArrowFunction(getter) && !ts.isBlock(getter.body)) properties.set(property.name.text, {file, expression:getter.body});
      }
      return {kind:'namespace', properties};
    }
    return undefined;
  }
  function property(namespace, name) {
    if (namespace?.kind === 'module') return exported(namespace.file, name);
    const binding = namespace?.properties?.get(name);
    return binding?.kind ? binding : binding ? expression(binding.file, binding.expression) : undefined;
  }
  function find(node, predicate) {
    if (predicate(node)) return node;
    return ts.forEachChild(node, child => find(child, predicate));
  }
  const linkModule = moduleAt(link[0]);
  const callSite = find(linkModule.ast, node => ts.isVariableDeclaration(node)
    && ts.isObjectBindingPattern(node.name)
    && node.name.elements.some(element => (element.propertyName ?? element.name).text === 'navigateClientSide'));
  assert.ok(callSite?.initializer, 'Cannot locate the emitted Link navigation call.');
  const awaitedLoader = find(callSite.initializer, node => ts.isAwaitExpression(node)
    && ts.isCallExpression(node.expression) && ts.isIdentifier(node.expression.expression));
  assert.ok(awaitedLoader, 'Cannot locate the emitted navigation namespace loader.');
  const loaderName = awaitedLoader.expression.expression.text;
  const loader = linkModule.ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === loaderName);
  assert.ok(loader?.body, `Missing emitted navigation loader: ${loaderName}`);
  const staticNamespace = find(loader.body, node => ts.isCallExpression(node)
    && ts.isPropertyAccessExpression(node.expression)
    && node.expression.expression.getText(linkModule.ast) === 'Promise' && node.expression.name.text === 'resolve');
  let namespace;
  let via;
  if (staticNamespace) {
    namespace = expression(link[0], staticNamespace.arguments[0]);
    via = 'statically linked namespace';
  } else {
    const dynamic = find(loader.body, node => ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword);
    assert.ok(dynamic && (ts.isStringLiteral(dynamic.arguments[0]) || ts.isNoSubstitutionTemplateLiteral(dynamic.arguments[0])), 'Unrecognized production navigation import.');
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(link[0]), dynamic.arguments[0].text));
    namespace = {kind:'module', file:target};
    via = target;
    // A correct bundler may project a shared chunk's namespace export.
    const then = dynamic.parent?.parent;
    if (then && ts.isCallExpression(then) && ts.isPropertyAccessExpression(then.expression) && then.expression.name.text === 'then') {
      const callback = then.arguments[0];
      if (callback && ts.isArrowFunction(callback) && ts.isPropertyAccessExpression(callback.body)
        && callback.body.expression.getText(linkModule.ast) === callback.parameters[0]?.name.getText(linkModule.ast)) {
        namespace = property(namespace, callback.body.name.text);
      }
    }
  }
  const navigationFunctions = [
    'navigateClientSide','getPrefetchInterceptionContext','getPrefetchCache','getPrefetchedUrls',
    'getMountedSlotsHeader','createAppPrefetchRequestHeaders','discardLearningOnlyPrefetchCacheEntry',
    'hasSearchAgnosticPrefetchShellForRoute','hasPrefetchCacheEntryForNavigation',
    'peekPrefetchResponseForNavigation','prefetchRscResponse','prepareNavigationPrefetchSnapshot','restoreRscResponse',
  ];
  function requireFunctions(namespace, names, context) {
    for (const name of names) assert.equal(property(namespace, name)?.kind, 'function', `${context}: ${name} is not an exported function. This production build would break navigation.`);
  }
  requireFunctions(namespace, navigationFunctions, `${link[0]} loads ${via}`);

  // Verify every internal namespace consumed by Link, including prefetch URL
  // construction. A navigation-only check misses failures in Promise.all.
  const loadedNamespaces = [];
  function collect(node) {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
      && node.expression.expression.getText(linkModule.ast) === 'Promise' && node.expression.name.text === 'resolve') {
      const loaded = expression(link[0], node.arguments[0]);
      if (loaded) loadedNamespaces.push(loaded);
    }
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const specifier = node.arguments[0]?.text;
      if (specifier) {
        let loaded = {kind:'module', file:path.posix.normalize(path.posix.join(path.posix.dirname(link[0]), specifier))};
        const then = node.parent?.parent;
        if (then && ts.isCallExpression(then) && ts.isPropertyAccessExpression(then.expression) && then.expression.name.text === 'then') {
          const callback = then.arguments[0];
          if (callback && ts.isArrowFunction(callback) && ts.isPropertyAccessExpression(callback.body)) loaded = property(loaded, callback.body.name.text);
        }
        if (loaded) loadedNamespaces.push(loaded);
      }
    }
    ts.forEachChild(node, collect);
  }
  collect(linkModule.ast);
  const groups = [
    {key:'createRscRequestUrl', functions:['createRscRequestUrl','stripRscCacheBustingSearchParam','stripRscSuffix']},
    {key:'AppElementsWire', objectFunctions:['encodeCacheKey']},
    {key:'APP_RSC_RENDER_MODE_PREFETCH_DYNAMIC_SHELL', strings:['APP_RSC_RENDER_MODE_PREFETCH_DYNAMIC_SHELL','APP_RSC_RENDER_MODE_PREFETCH_LOADING_SHELL']},
    {key:'NEXT_ROUTER_PREFETCH_HEADER', strings:['NEXT_ROUTER_PREFETCH_HEADER','NEXT_ROUTER_SEGMENT_PREFETCH_HEADER','VINEXT_MOUNTED_SLOTS_HEADER']},
  ];
  for (const group of groups) {
    const loaded = loadedNamespaces.find(candidate => property(candidate, group.key));
    assert.ok(loaded, `${link[0]} has no correctly loaded namespace for ${group.key}; a shared-chunk dynamic import lost its exports.`);
    if (group.functions) requireFunctions(loaded, group.functions, `Link dependency ${group.key}`);
    if (group.objectFunctions) requireFunctions(property(loaded, group.key), group.objectFunctions, `Link dependency ${group.key}`);
    for (const name of group.strings ?? []) assert.equal(property(loaded, name)?.kind, 'string', `Link dependency ${name} is not an exported string.`);
  }

  // Detect the same lost-namespace bug elsewhere in the browser runtime graph.
  // The browser entry exposes minified shared bindings, not the namespace of
  // whichever source module happened to be merged into it.
  for (const [file] of chunks) {
    const module = moduleAt(file);
    function checkEntryImport(node) {
      if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword
        && /^\.\/index-[^/]+\.js$/.test(node.arguments[0]?.text ?? '')) {
        const then = node.parent?.parent;
        const callback = then && ts.isCallExpression(then) && ts.isPropertyAccessExpression(then.expression) && then.expression.name.text === 'then' ? then.arguments[0] : undefined;
        assert.ok(callback && ts.isArrowFunction(callback) && ts.isPropertyAccessExpression(callback.body), `${file} contains an unprojected dynamic import of the browser entry; its original module namespace is missing.`);
      }
      ts.forEachChild(node, checkEntryImport);
    }
    checkEntryImport(module.ast);
  }
  return {link:link[0], via, functions:[...navigationFunctions,...groups.flatMap(group => group.functions ?? group.objectFunctions ?? [])], dependencies:groups.length + 1};
}

export async function verifyProductionNavigation(directory = path.resolve('dist/client')) {
  const chunks = new Map();
  async function visit(relative = '') {
    for (const item of await readdir(path.join(directory, relative), {withFileTypes:true})) {
      const name = path.posix.join(relative, item.name);
      if (item.isDirectory()) await visit(name);
      else if (name.endsWith('.js')) chunks.set(name, await readFile(path.join(directory, name), 'utf8'));
    }
  }
  await visit();
  return verifyNavigationChunks(chunks);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await verifyProductionNavigation(process.argv[2] ? path.resolve(process.argv[2]) : undefined);
    console.log(`Production navigation exports verified: ${result.functions.join(', ')} (${result.via}).`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
