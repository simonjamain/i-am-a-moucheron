// Codemod: moves top-level functions of a module into a new module that receives the rest of
// the original module's state through a context (getters, and setters for the `let` it assigns).
//   node extract.mjs <from> <to.ts> <factory> fn [fn...]
// The functions keep their code; references to the original module's other bindings become
// `ctx.name`; the imports they use are copied (paths rewritten). The original gets
// `const { fn... } = factory({ get x() { return x; }, ... })` where the first function was.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { parse } from 'rolldown/experimental';

const [from, to, factory, ...names] = process.argv.slice(2);
const moved = new Set(names);
const src = readFileSync(from, 'utf8');
const { program, errors } = await parse(from, src);
if (errors.length) throw Error(errors[0].message);

// Bindings of the original module.
const imports = new Map(); // local -> { source, text }
const top = new Map(); // name -> 'let' | 'const' | 'fn' | 'class'
for (const statement of program.body) {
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
  if (statement.type === 'FunctionDeclaration') top.set(statement.id.name, 'fn');
  if (statement.type === 'ClassDeclaration') top.set(statement.id.name, 'class');
  if (statement.type === 'VariableDeclaration')
    for (const declaration of statement.declarations) {
      const ids = [];
      const collect = (pattern) => {
        if (!pattern) return;
        if (pattern.type === 'Identifier') ids.push(pattern.name);
        else if (pattern.type === 'ObjectPattern')
          pattern.properties.forEach((property) => collect(property.value ?? property.argument));
        else if (pattern.type === 'ArrayPattern') pattern.elements.forEach(collect);
        else if (pattern.type === 'AssignmentPattern') collect(pattern.left);
      };
      collect(declaration.id);
      for (const name of ids) top.set(name, statement.kind);
    }
}
const fns = program.body.filter(
  (statement) => statement.type === 'FunctionDeclaration' && moved.has(statement.id.name),
);
if (fns.length !== moved.size)
  throw Error('missing: ' + [...moved].filter((name) => !fns.some((fn) => fn.id.name === name)));

// Scopes: a reference is local when an enclosing function, block, loop or catch declares it.
const walk = (node, callback, parent, key) => {
  if (!node || typeof node.type !== 'string') return;
  callback(node, parent, key);
  for (const [childKey, value] of Object.entries(node))
    if (childKey !== 'start' && childKey !== 'end')
      (Array.isArray(value) ? value : [value]).forEach(
        (child) => child && typeof child === 'object' && walk(child, callback, node, childKey),
      );
};
const patternNames = (pattern, out = []) => {
  if (!pattern) return out;
  if (pattern.type === 'Identifier') out.push(pattern.name);
  else if (pattern.type === 'ObjectPattern')
    pattern.properties.forEach((property) =>
      patternNames(property.value ?? property.argument, out),
    );
  else if (pattern.type === 'ArrayPattern')
    pattern.elements.forEach((element) => patternNames(element, out));
  else if (pattern.type === 'AssignmentPattern') patternNames(pattern.left, out);
  else if (pattern.type === 'RestElement') patternNames(pattern.argument, out);
  return out;
};
const isFunction = (node) => /Function/.test(node.type);
// Names a scope node declares itself (var and function declarations hoist to the function).
const scopeNames = (node) => {
  const names = new Set();
  if (isFunction(node)) {
    node.params.forEach((param) => patternNames(param).forEach((x) => names.add(x)));
    if (node.type === 'FunctionExpression' && node.id) names.add(node.id.name);
    // Hoisted: every var and nested function declaration of this function's body.
    const hoist = (member) => {
      if (!member || typeof member.type !== 'string') return;
      if (member !== node && isFunction(member)) {
        if (member.type === 'FunctionDeclaration' && member.id) names.add(member.id.name);
        return;
      }
      if (member.type === 'VariableDeclaration' && member.kind === 'var')
        member.declarations.forEach((declaration) =>
          patternNames(declaration.id).forEach((x) => names.add(x)),
        );
      for (const [key, value] of Object.entries(member))
        if (key !== 'start' && key !== 'end')
          (Array.isArray(value) ? value : [value]).forEach(
            (child) => child && typeof child === 'object' && hoist(child),
          );
    };
    hoist(node.body);
  }
  const block =
    node.type === 'BlockStatement' ? node.body : node.type === 'StaticBlock' ? node.body : null;
  if (block)
    for (const st of block) {
      if (st.type === 'VariableDeclaration' && st.kind !== 'var')
        st.declarations.forEach((declaration) =>
          patternNames(declaration.id).forEach((x) => names.add(x)),
        );
      if (st.type === 'ClassDeclaration' && st.id) names.add(st.id.name);
      if (st.type === 'FunctionDeclaration' && st.id) names.add(st.id.name);
    }
  if (
    (node.type === 'ForStatement' && node.init?.type === 'VariableDeclaration') ||
    ((node.type === 'ForOfStatement' || node.type === 'ForInStatement') &&
      node.left.type === 'VariableDeclaration')
  )
    (node.init ?? node.left).declarations.forEach((declaration) =>
      patternNames(declaration.id).forEach((x) => names.add(x)),
    );
  if (node.type === 'CatchClause') patternNames(node.param).forEach((x) => names.add(x));
  return names;
};
const SCOPES =
  /Function|BlockStatement|StaticBlock|ForStatement|ForOfStatement|ForInStatement|CatchClause/;

const usedImports = new Set(),
  ctxNames = new Map(), // name -> { assigned }
  edits = [];
const resolve_ = (name, stack) => stack.some((scope) => scope.has(name));
const visitRef = (node, parent, key, stack) => {
  if (!node || typeof node.type !== 'string') return;
  const pushed = SCOPES.test(node.type) ? [...stack, scopeNames(node)] : stack;
  if (node.type === 'Property' && node.shorthand && node.value?.type === 'Identifier') {
    const name = node.value.name;
    if (resolve_(name, stack) || moved.has(name)) return;
    if (imports.has(name)) return void usedImports.add(name);
    if (top.has(name)) {
      ctxNames.set(name, ctxNames.get(name) ?? { assigned: false });
      edits.push([node.start, node.end, `${name}: ctx.${name}`]);
    }
    return;
  }
  if (node.type === 'Identifier') {
    const name = node.name;
    const skip =
      (parent?.type === 'MemberExpression' && key === 'property' && !parent.computed) ||
      ((parent?.type === 'Property' ||
        parent?.type === 'MethodDefinition' ||
        parent?.type === 'PropertyDefinition') &&
        key === 'key' &&
        !parent.computed) ||
      /Labeled|Break|Continue/.test(parent?.type ?? '');
    if (!skip && !resolve_(name, stack) && !moved.has(name)) {
      // The shared state object is the context itself.
      if (name === 'game') return void edits.push([node.start, node.end, 'ctx']);
      if (imports.has(name)) usedImports.add(name);
      else if (top.has(name)) {
        const entry = ctxNames.get(name) ?? { assigned: false };
        if (
          (parent?.type === 'AssignmentExpression' && key === 'left') ||
          parent?.type === 'UpdateExpression'
        )
          entry.assigned = true;
        ctxNames.set(name, entry);
        edits.push([node.start, node.end, `ctx.${name}`]);
      }
    }
    return;
  }
  for (const [childKey, value] of Object.entries(node))
    if (childKey !== 'start' && childKey !== 'end')
      (Array.isArray(value) ? value : [value]).forEach(
        (child) => child && typeof child === 'object' && visitRef(child, node, childKey, pushed),
      );
};
for (const fn of fns) visitRef(fn, null, null, []);
for (const [name, { assigned }] of ctxNames)
  if (assigned && top.get(name) !== 'let')
    throw Error(`${name} is assigned but is a ${top.get(name)}`);

// The new module.
const apply = (start, end) => {
  let text = src.slice(start, end);
  for (const [editStart, editEnd, replacement] of edits
    .filter(([editAt]) => editAt >= start && editAt < end)
    .sort((left, right) => right[0] - left[0]))
    text = text.slice(0, editStart - start) + replacement + text.slice(editEnd - start);
  return text;
};
const rel = (source) => {
  if (!source.startsWith('.')) return source;
  let path = relative(dirname(to), resolve(dirname(from), source));
  return path.startsWith('.') ? path : './' + path;
};
const leading = (fn) => {
  // The comment lines just above a function travel with it.
  let start = fn.start;
  const before = src.slice(0, start).split('\n');
  before.pop();
  while (before.length && /^\s*(\/\/|\/\*|\*)/.test(before.at(-1)))
    start -= before.pop().length + 1;
  return start;
};
const body = fns.map((fn) => apply(leading(fn), fn.end)).join('\n');
const importLines = [...usedImports]
  .sort()
  .map((name) => `${imports.get(name).text} '${rel(imports.get(name).source)}';`);
const ctxKeys = [...ctxNames.keys()].sort();
const indent = (text) =>
  text
    .split('\n')
    .map((line) => (line ? '  ' + line : line))
    .join('\n');
const module_ =
  `// @ts-nocheck -- moved as is from ${relative(dirname(to), from)}; to be typed.\n` +
  `// Moved out of ${from.split('/').pop()} with its state passed as a context (docs/code-structure.md).\n` +
  importLines.join('\n') +
  `\n\n/** What these functions read from the game: ${ctxKeys.join(', ')}. */\nexport function ${factory}(ctx) {\n` +
  indent(body) +
  `\n  return { ${names.join(', ')} };\n}\n`;
writeFileSync(to, module_);

// The original: functions out, factory in. A shared accessor object (`clientState`) gets the
// accessors it lacks; without one, the call carries its own.
const SHARED = 'game';
const sharedAt = src.indexOf(`const ${SHARED} = {\n`);
// One line per accessor: the shared object is a generated table (`// prettier-ignore`).
const accessor = (name) =>
  `  get ${name}() { return ${name}; },` +
  (ctxNames.get(name).assigned ? `\n  set ${name}(value) { ${name} = value; },` : '');
let call,
  sharedText = '',
  addSetters = [];
if (sharedAt >= 0) {
  const block = src.slice(sharedAt, src.indexOf('\n};\n', sharedAt));
  const missing = ctxKeys.filter(
    (ctxKey) =>
      !new RegExp(`\\bget ${ctxKey.replace('$', '\\$')}\\(\\)`).test(block) ||
      (ctxNames.get(ctxKey).assigned &&
        !new RegExp(`\\bset ${ctxKey.replace('$', '\\$')}\\(`).test(block)),
  );
  const hasGetter = (name) => new RegExp(`\\bget ${name.replace('$', '\\$')}\\(\\)`).test(block);
  // A getter already there only lacks its setter: it is added next to it below.
  addSetters = missing.filter(hasGetter);
  sharedText = missing
    .filter((name) => !hasGetter(name))
    .map(accessor)
    .join('\n');
  if (sharedText) sharedText += '\n';
  call = `const { ${names.join(', ')} } = ${factory}(${SHARED});\n`;
} else
  call = `const { ${names.join(', ')} } = ${factory}({\n${ctxKeys.map(accessor).join('\n')}\n});\n`;
let out = src;
const first = Math.min(...fns.map(leading));
for (const fn of [...fns].sort((left, right) => right.start - left.start)) {
  const start = leading(fn);
  out =
    out.slice(0, start) +
    (start === first ? call : '') +
    out.slice(fn.end).replace(/^\n/, start === first ? '\n' : '');
}
if (sharedText || addSetters.length) {
  if (sharedAt > first) throw Error(`${SHARED} comes after the moved functions`);
  for (const addSetter of addSetters) {
    const getter = `  get ${addSetter}() { return ${addSetter}; },\n`;
    const at = out.indexOf(getter, sharedAt);
    if (at < 0) throw Error(`${addSetter}: getter not in the expected form`);
    out =
      out.slice(0, at + getter.length) +
      `  set ${addSetter}(value) { ${addSetter} = value; },\n` +
      out.slice(at + getter.length);
  }
  const at = sharedAt + `const ${SHARED} = {\n`.length;
  out = out.slice(0, at) + sharedText + out.slice(at);
}
const importAt = program.body.find((statement) => statement.type === 'ImportDeclaration').start;
let importPath = relative(dirname(from), to).replace(/\\/g, '/');
if (!importPath.startsWith('.')) importPath = './' + importPath;
out =
  out.slice(0, importAt) + `import { ${factory} } from '${importPath}';\n` + out.slice(importAt);
writeFileSync(from, out);
console.log(
  `${names.length} functions, ${ctxKeys.length} context entries (${
    [...ctxNames]
      .filter(([, entry]) => entry.assigned)
      .map(([name]) => name)
      .join(', ') || 'none'
  } assigned), ${usedImports.size} imports`,
);
