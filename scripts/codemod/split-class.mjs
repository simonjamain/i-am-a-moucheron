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
for (const statement of program.body) {
  const decl =
    statement.type === 'ExportNamedDeclaration' && statement.declaration
      ? statement.declaration
      : statement;
  if (statement.type === 'ImportDeclaration')
    for (const specifier of statement.specifiers) {
      const local = specifier.local.name;
      const text =
        specifier.type === 'ImportDefaultSpecifier'
          ? `import ${local} from`
          : specifier.type === 'ImportNamespaceSpecifier'
            ? `import * as ${local} from`
            : `import { ${specifier.imported.name === local ? local : specifier.imported.name + ' as ' + local} } from`;
      imports.set(local, { source: statement.source.value, text });
    }
  if (decl.type === 'FunctionDeclaration' || decl.type === 'ClassDeclaration')
    top.set(decl.id.name, statement);
  if (decl.type === 'VariableDeclaration')
    for (const declaration of decl.declarations)
      if (declaration.id.type === 'Identifier') top.set(declaration.id.name, statement);
}
const cls = program.body
  .map((statement) =>
    statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement,
  )
  .find((statement) => statement?.type === 'ClassDeclaration' && statement.id.name === className);
if (!cls) throw Error('class not found');
const methods = cls.body.body.filter(
  (member) =>
    member.type === 'MethodDefinition' &&
    !member.static &&
    member.kind !== 'constructor' &&
    want.has(member.key.name),
);
if (methods.length !== want.size)
  throw Error(
    'missing: ' + [...want].filter((name) => !methods.some((method) => method.key.name === name)),
  );

// Free names used by the methods (a simple scope pass: names declared inside are locals).
const children = (node, callback) => {
  for (const [key, value] of Object.entries(node))
    if (key !== 'start' && key !== 'end')
      (Array.isArray(value) ? value : [value]).forEach(
        (child) =>
          child &&
          typeof child === 'object' &&
          typeof child.type === 'string' &&
          callback(child, key),
      );
};
const pattern = (target, out) => {
  if (!target) return;
  if (target.type === 'Identifier') out.add(target.name);
  else if (target.type === 'ObjectPattern')
    target.properties.forEach((property) => pattern(property.value ?? property.argument, out));
  else if (target.type === 'ArrayPattern')
    target.elements.forEach((element) => pattern(element, out));
  else if (target.type === 'AssignmentPattern') pattern(target.left, out);
  else if (target.type === 'RestElement') pattern(target.argument, out);
};
const usedImports = new Set(),
  usedTop = new Set();
for (const method of methods) {
  const locals = new Set();
  const declare = (node) => {
    if (node.type === 'VariableDeclarator') pattern(node.id, locals);
    if (/Function/.test(node.type)) {
      node.params.forEach((parameter) => pattern(parameter, locals));
      if (node.id) locals.add(node.id.name);
    }
    if (node.type === 'CatchClause') pattern(node.param, locals);
    if (node.type === 'ClassDeclaration' && node.id) locals.add(node.id.name);
    children(node, declare);
  };
  declare(method.value);
  const refs = (node, parent, key) => {
    if (node.type === 'Identifier') {
      const skip =
        (parent?.type === 'MemberExpression' && key === 'property' && !parent.computed) ||
        ((parent?.type === 'Property' || parent?.type === 'MethodDefinition') &&
          key === 'key' &&
          !parent.computed);
      if (!skip && !locals.has(node.name)) {
        if (imports.has(node.name)) usedImports.add(node.name);
        else if (top.has(node.name)) usedTop.add(node.name);
      }
      return;
    }
    if (node.type === 'Property' && node.shorthand && node.value.type === 'Identifier')
      return refs(node.value, node, 'value');
    children(node, (child, childKey) => refs(child, node, childKey));
  };
  refs(method.value, method, 'value');
  if (locals.has(className)) throw Error('a local shadows the class name');
}
usedTop.delete(className);
if (usedTop.has(className)) usedTop.delete(className);

const rel = (from, target) => {
  let path = relative(dirname(from), target).replace(/\\/g, '/');
  return path.startsWith('.') ? path : './' + path;
};
const leading = (member) => {
  let start = member.start;
  const before = src.slice(0, start).split('\n');
  before.pop();
  while (before.length && /^\s*(\/\/|\/\*|\*)/.test(before.at(-1)))
    start -= before.pop().length + 1;
  return start;
};
const lines = [
  `// @ts-nocheck -- moved as is from ${rel(to, file)} (methods of ${className}); to be typed.`,
  `// Methods of ${className} for this domain; \`this\` is the ${className} (attached to its prototype).`,
  ...[...usedImports].sort().map((name) => {
    const { source, text } = imports.get(name);
    return `${text} '${source.startsWith('.') ? rel(to, resolve(dirname(file), source)) : source}';`;
  }),
];
if (usedTop.size)
  lines.push(`import { ${[...usedTop].sort().join(', ')} } from '${rel(to, file)}';`);
const body = methods
  .map((method) => src.slice(leading(method), method.end).replace(/^/, ''))
  .join(',\n');
writeFileSync(to, lines.join('\n') + `\n\nexport const ${exportName} = {\n${body},\n};\n`);

// The original: methods out, exports added, prototype attachment and import in.
const edits = methods.map((method) => [leading(method), method.end, '']);
for (const name of usedTop) {
  const statement = top.get(name);
  if (statement.type !== 'ExportNamedDeclaration')
    edits.push([statement.start, statement.start, 'export ']);
}
let out = src;
for (const [editStart, editEnd, replacement] of edits.sort((first, second) => second[0] - first[0]))
  out =
    out.slice(0, editStart) +
    replacement +
    out.slice(editEnd).replace(/^\n(?=\n)/, replacement ? '' : '');
// After the class: parse the edited text again to find where the class now ends.
const reparsed = (await parse(file, out)).program.body
  .map((statement) =>
    statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement,
  )
  .find((statement) => statement?.type === 'ClassDeclaration' && statement.id.name === className);
const closingBrace = reparsed.end - 1;
out =
  out.slice(0, closingBrace + 1) +
  `\nObject.defineProperties(${className}.prototype, Object.getOwnPropertyDescriptors(${exportName}));` +
  out.slice(closingBrace + 1);
const importAt = out.indexOf('import ');
out =
  out.slice(0, importAt) +
  `import { ${exportName} } from '${rel(file, to)}';\n` +
  out.slice(importAt);
writeFileSync(file, out);
console.log(
  `${methods.length} methods, ${usedImports.size} imports, ${usedTop.size} bindings of ${file} (${[...usedTop].join(', ')})`,
);
