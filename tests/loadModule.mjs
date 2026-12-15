import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const ts = require('typescript');

/** Loads a TypeScript module of src/lib, following its relative imports. */
export function loadModule(name) {
  const source = readFileSync(new URL(`../src/lib/${name}.ts`, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const module = { exports: {} };
  new Function('exports', 'require', 'module', outputText)(
    module.exports,
    (path) => (path.startsWith('./') ? loadModule(path.slice(2)) : require(path)),
    module
  );
  return module.exports;
}
