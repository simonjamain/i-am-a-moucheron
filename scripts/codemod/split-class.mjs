// Codemod: moves methods of a class into a domain module, attached back to its prototype.
//   node split-class.mjs <file> <Class> <to.ts> <exportName> method [method ...]
// The methods keep their text (`this` is still the instance). Imports they use are copied;
// top-level bindings of <file> they use are exported from it and imported back (a circular
// import, read only when a method runs). <file> gets
// `Object.defineProperties(<Class>.prototype, Object.getOwnPropertyDescriptors(<exportName>))`.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { parse } from 'rolldown/experimental';

const [file, className, to, exportName, ...names] = process.argv.slice(2);
const want = new Set(names);
const src = readFileSync(file, 'utf8');
const { program, errors } = await parse(file, src);
if (errors.length) throw Error(errors[0].message);

const imports = new Map();
const top = new Map(); // name -> declaration statement
for (const s of program.body) {
  const decl = s.type === 'ExportNamedDeclaration' && s.declaration ? s.declaration : s;
  if (s.type === 'ImportDeclaration')
    for (const sp of s.specifiers) {
      const local = sp.local.name;
      const text =
        sp.type === 'ImportDefaultSpecifier'
          ? `import ${local} from`
          : sp.type === 'ImportNamespaceSpecifier'
            ? `import * as ${local} from`
            : `import { ${sp.imported.name === local ? local : sp.imported.name + ' as ' + local} } from`;
      imports.set(local, { source: s.source.value, text });
    }
  if (decl.type === 'FunctionDeclaration' || decl.type === 'ClassDeclaration')
    top.set(decl.id.name, s);
  if (decl.type === 'VariableDeclaration')
    for (const d of decl.declarations) if (d.id.type === 'Identifier') top.set(d.id.name, s);
}
const cls = program.body
  .map((s) => (s.type === 'ExportNamedDeclaration' ? s.declaration : s))
  .find((s) => s?.type === 'ClassDeclaration' && s.id.name === className);
if (!cls) throw Error('class not found');
const methods = cls.body.body.filter(
  (m) =>
    m.type === 'MethodDefinition' && !m.static && m.kind !== 'constructor' && want.has(m.key.name),
);
if (methods.length !== want.size)
  throw Error('missing: ' + [...want].filter((n) => !methods.some((m) => m.key.name === n)));

// Free names used by the methods (a simple scope pass: names declared inside are locals).
const children = (n, f) => {
  for (const [k, v] of Object.entries(n))
    if (k !== 'start' && k !== 'end')
      (Array.isArray(v) ? v : [v]).forEach(
        (c) => c && typeof c === 'object' && typeof c.type === 'string' && f(c, k),
      );
};
const pattern = (p, out) => {
  if (!p) return;
  if (p.type === 'Identifier') out.add(p.name);
  else if (p.type === 'ObjectPattern')
    p.properties.forEach((q) => pattern(q.value ?? q.argument, out));
  else if (p.type === 'ArrayPattern') p.elements.forEach((q) => pattern(q, out));
  else if (p.type === 'AssignmentPattern') pattern(p.left, out);
  else if (p.type === 'RestElement') pattern(p.argument, out);
};
const usedImports = new Set(),
  usedTop = new Set();
for (const m of methods) {
  const locals = new Set();
  const declare = (n) => {
    if (n.type === 'VariableDeclarator') pattern(n.id, locals);
    if (/Function/.test(n.type)) {
      n.params.forEach((p) => pattern(p, locals));
      if (n.id) locals.add(n.id.name);
    }
    if (n.type === 'CatchClause') pattern(n.param, locals);
    if (n.type === 'ClassDeclaration' && n.id) locals.add(n.id.name);
    children(n, declare);
  };
  declare(m.value);
  const refs = (n, parent, key) => {
    if (n.type === 'Identifier') {
      const skip =
        (parent?.type === 'MemberExpression' && key === 'property' && !parent.computed) ||
        ((parent?.type === 'Property' || parent?.type === 'MethodDefinition') &&
          key === 'key' &&
          !parent.computed);
      if (!skip && !locals.has(n.name)) {
        if (imports.has(n.name)) usedImports.add(n.name);
        else if (top.has(n.name)) usedTop.add(n.name);
      }
      return;
    }
    if (n.type === 'Property' && n.shorthand && n.value.type === 'Identifier')
      return refs(n.value, n, 'value');
    children(n, (c, k) => refs(c, n, k));
  };
  refs(m.value, m, 'value');
  if (locals.has(className)) throw Error('a local shadows the class name');
}
usedTop.delete(className);
if (usedTop.has(className)) usedTop.delete(className);

const rel = (from, target) => {
  let r = relative(dirname(from), target).replace(/\\/g, '/');
  return r.startsWith('.') ? r : './' + r;
};
const leading = (m) => {
  let start = m.start;
  const before = src.slice(0, start).split('\n');
  before.pop();
  while (before.length && /^\s*(\/\/|\/\*|\*)/.test(before.at(-1)))
    start -= before.pop().length + 1;
  return start;
};
const lines = [
  `// @ts-nocheck -- moved as is from ${rel(to, file)} (methods of ${className}); to be typed.`,
  `// Methods of ${className} for this domain; \`this\` is the ${className} (attached to its prototype).`,
  ...[...usedImports].sort().map((n) => {
    const { source, text } = imports.get(n);
    return `${text} '${source.startsWith('.') ? rel(to, resolve(dirname(file), source)) : source}';`;
  }),
];
if (usedTop.size)
  lines.push(`import { ${[...usedTop].sort().join(', ')} } from '${rel(to, file)}';`);
const body = methods.map((m) => src.slice(leading(m), m.end).replace(/^/, '')).join(',\n');
writeFileSync(to, lines.join('\n') + `\n\nexport const ${exportName} = {\n${body},\n};\n`);

// The original: methods out, exports added, prototype attachment and import in.
const edits = methods.map((m) => [leading(m), m.end, '']);
for (const n of usedTop) {
  const s = top.get(n);
  if (s.type !== 'ExportNamedDeclaration') edits.push([s.start, s.start, 'export ']);
}
let out = src;
for (const [s, e, t] of edits.sort((a, b) => b[0] - a[0]))
  out = out.slice(0, s) + t + out.slice(e).replace(/^\n(?=\n)/, t ? '' : '');
// After the class: parse the edited text again to find where the class now ends.
const reparsed = (await parse(file, out)).program.body
  .map((s) => (s.type === 'ExportNamedDeclaration' ? s.declaration : s))
  .find((s) => s?.type === 'ClassDeclaration' && s.id.name === className);
const i = reparsed.end - 1;
out =
  out.slice(0, i + 1) +
  `\nObject.defineProperties(${className}.prototype, Object.getOwnPropertyDescriptors(${exportName}));` +
  out.slice(i + 1);
const importAt = out.indexOf('import ');
out =
  out.slice(0, importAt) +
  `import { ${exportName} } from '${rel(file, to)}';\n` +
  out.slice(importAt);
writeFileSync(file, out);
console.log(
  `${methods.length} methods, ${usedImports.size} imports, ${usedTop.size} bindings of ${file} (${[...usedTop].join(', ')})`,
);
