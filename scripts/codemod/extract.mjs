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
for (const s of program.body) {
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
  if (s.type === 'FunctionDeclaration') top.set(s.id.name, 'fn');
  if (s.type === 'ClassDeclaration') top.set(s.id.name, 'class');
  if (s.type === 'VariableDeclaration')
    for (const d of s.declarations) {
      const ids = [];
      const collect = (p) => {
        if (!p) return;
        if (p.type === 'Identifier') ids.push(p.name);
        else if (p.type === 'ObjectPattern')
          p.properties.forEach((q) => collect(q.value ?? q.argument));
        else if (p.type === 'ArrayPattern') p.elements.forEach(collect);
        else if (p.type === 'AssignmentPattern') collect(p.left);
      };
      collect(d.id);
      for (const n of ids) top.set(n, s.kind);
    }
}
const fns = program.body.filter((s) => s.type === 'FunctionDeclaration' && moved.has(s.id.name));
if (fns.length !== moved.size)
  throw Error('missing: ' + [...moved].filter((n) => !fns.some((f) => f.id.name === n)));

// Scopes: a reference is local when an enclosing function, block, loop or catch declares it.
const walk = (n, f, parent, key) => {
  if (!n || typeof n.type !== 'string') return;
  f(n, parent, key);
  for (const [k, v] of Object.entries(n))
    if (k !== 'start' && k !== 'end')
      (Array.isArray(v) ? v : [v]).forEach((c) => c && typeof c === 'object' && walk(c, f, n, k));
};
const patternNames = (p, out = []) => {
  if (!p) return out;
  if (p.type === 'Identifier') out.push(p.name);
  else if (p.type === 'ObjectPattern')
    p.properties.forEach((q) => patternNames(q.value ?? q.argument, out));
  else if (p.type === 'ArrayPattern') p.elements.forEach((q) => patternNames(q, out));
  else if (p.type === 'AssignmentPattern') patternNames(p.left, out);
  else if (p.type === 'RestElement') patternNames(p.argument, out);
  return out;
};
const isFunction = (n) => /Function/.test(n.type);
// Names a scope node declares itself (var and function declarations hoist to the function).
const scopeNames = (n) => {
  const names = new Set();
  if (isFunction(n)) {
    n.params.forEach((p) => patternNames(p).forEach((x) => names.add(x)));
    if (n.type === 'FunctionExpression' && n.id) names.add(n.id.name);
    // Hoisted: every var and nested function declaration of this function's body.
    const hoist = (m) => {
      if (!m || typeof m.type !== 'string') return;
      if (m !== n && isFunction(m)) {
        if (m.type === 'FunctionDeclaration' && m.id) names.add(m.id.name);
        return;
      }
      if (m.type === 'VariableDeclaration' && m.kind === 'var')
        m.declarations.forEach((d) => patternNames(d.id).forEach((x) => names.add(x)));
      for (const [k, v] of Object.entries(m))
        if (k !== 'start' && k !== 'end')
          (Array.isArray(v) ? v : [v]).forEach((c) => c && typeof c === 'object' && hoist(c));
    };
    hoist(n.body);
  }
  const block = n.type === 'BlockStatement' ? n.body : n.type === 'StaticBlock' ? n.body : null;
  if (block)
    for (const st of block) {
      if (st.type === 'VariableDeclaration' && st.kind !== 'var')
        st.declarations.forEach((d) => patternNames(d.id).forEach((x) => names.add(x)));
      if (st.type === 'ClassDeclaration' && st.id) names.add(st.id.name);
      if (st.type === 'FunctionDeclaration' && st.id) names.add(st.id.name);
    }
  if (
    (n.type === 'ForStatement' && n.init?.type === 'VariableDeclaration') ||
    ((n.type === 'ForOfStatement' || n.type === 'ForInStatement') &&
      n.left.type === 'VariableDeclaration')
  )
    (n.init ?? n.left).declarations.forEach((d) => patternNames(d.id).forEach((x) => names.add(x)));
  if (n.type === 'CatchClause') patternNames(n.param).forEach((x) => names.add(x));
  return names;
};
const SCOPES =
  /Function|BlockStatement|StaticBlock|ForStatement|ForOfStatement|ForInStatement|CatchClause/;

const usedImports = new Set(),
  ctxNames = new Map(), // name -> { assigned }
  edits = [];
const resolve_ = (name, stack) => stack.some((s) => s.has(name));
const visitRef = (n, parent, key, stack) => {
  if (!n || typeof n.type !== 'string') return;
  const pushed = SCOPES.test(n.type) ? [...stack, scopeNames(n)] : stack;
  if (n.type === 'Property' && n.shorthand && n.value?.type === 'Identifier') {
    const name = n.value.name;
    if (resolve_(name, stack) || moved.has(name)) return;
    if (imports.has(name)) return void usedImports.add(name);
    if (top.has(name)) {
      ctxNames.set(name, ctxNames.get(name) ?? { assigned: false });
      edits.push([n.start, n.end, `${name}: ctx.${name}`]);
    }
    return;
  }
  if (n.type === 'Identifier') {
    const name = n.name;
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
      if (name === 'game') return void edits.push([n.start, n.end, 'ctx']);
      if (imports.has(name)) usedImports.add(name);
      else if (top.has(name)) {
        const entry = ctxNames.get(name) ?? { assigned: false };
        if (
          (parent?.type === 'AssignmentExpression' && key === 'left') ||
          parent?.type === 'UpdateExpression'
        )
          entry.assigned = true;
        ctxNames.set(name, entry);
        edits.push([n.start, n.end, `ctx.${name}`]);
      }
    }
    return;
  }
  for (const [k, v] of Object.entries(n))
    if (k !== 'start' && k !== 'end')
      (Array.isArray(v) ? v : [v]).forEach(
        (c) => c && typeof c === 'object' && visitRef(c, n, k, pushed),
      );
};
for (const fn of fns) visitRef(fn, null, null, []);
for (const [name, { assigned }] of ctxNames)
  if (assigned && top.get(name) !== 'let')
    throw Error(`${name} is assigned but is a ${top.get(name)}`);

// The new module.
const apply = (start, end) => {
  let text = src.slice(start, end);
  for (const [s, e, t] of edits.filter(([s]) => s >= start && s < end).sort((a, b) => b[0] - a[0]))
    text = text.slice(0, s - start) + t + text.slice(e - start);
  return text;
};
const rel = (source) => {
  if (!source.startsWith('.')) return source;
  let r = relative(dirname(to), resolve(dirname(from), source));
  return r.startsWith('.') ? r : './' + r;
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
  .map((n) => `${imports.get(n).text} '${rel(imports.get(n).source)}';`);
const ctxKeys = [...ctxNames.keys()].sort();
const indent = (text) =>
  text
    .split('\n')
    .map((l) => (l ? '  ' + l : l))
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
const accessor = (n) =>
  `  get ${n}() { return ${n}; },` +
  (ctxNames.get(n).assigned ? `\n  set ${n}(value) { ${n} = value; },` : '');
let call,
  sharedText = '',
  addSetters = [];
if (sharedAt >= 0) {
  const block = src.slice(sharedAt, src.indexOf('\n};\n', sharedAt));
  const missing = ctxKeys.filter(
    (n) =>
      !new RegExp(`\\bget ${n.replace('$', '\\$')}\\(\\)`).test(block) ||
      (ctxNames.get(n).assigned && !new RegExp(`\\bset ${n.replace('$', '\\$')}\\(`).test(block)),
  );
  const hasGetter = (n) => new RegExp(`\\bget ${n.replace('$', '\\$')}\\(\\)`).test(block);
  // A getter already there only lacks its setter: it is added next to it below.
  addSetters = missing.filter(hasGetter);
  sharedText = missing
    .filter((n) => !hasGetter(n))
    .map(accessor)
    .join('\n');
  if (sharedText) sharedText += '\n';
  call = `const { ${names.join(', ')} } = ${factory}(${SHARED});\n`;
} else
  call = `const { ${names.join(', ')} } = ${factory}({\n${ctxKeys.map(accessor).join('\n')}\n});\n`;
let out = src;
const first = Math.min(...fns.map(leading));
for (const fn of [...fns].sort((a, b) => b.start - a.start)) {
  const start = leading(fn);
  out =
    out.slice(0, start) +
    (start === first ? call : '') +
    out.slice(fn.end).replace(/^\n/, start === first ? '\n' : '');
}
if (sharedText || addSetters.length) {
  if (sharedAt > first) throw Error(`${SHARED} comes after the moved functions`);
  for (const n of addSetters) {
    const getter = `  get ${n}() { return ${n}; },\n`;
    const at = out.indexOf(getter, sharedAt);
    if (at < 0) throw Error(`${n}: getter not in the expected form`);
    out =
      out.slice(0, at + getter.length) +
      `  set ${n}(value) { ${n} = value; },\n` +
      out.slice(at + getter.length);
  }
  const at = sharedAt + `const ${SHARED} = {\n`.length;
  out = out.slice(0, at) + sharedText + out.slice(at);
}
const importAt = program.body.find((s) => s.type === 'ImportDeclaration').start;
let importPath = relative(dirname(from), to).replace(/\\/g, '/');
if (!importPath.startsWith('.')) importPath = './' + importPath;
out =
  out.slice(0, importAt) + `import { ${factory} } from '${importPath}';\n` + out.slice(importAt);
writeFileSync(from, out);
console.log(
  `${names.length} functions, ${ctxKeys.length} context entries (${
    [...ctxNames]
      .filter(([, v]) => v.assigned)
      .map(([k]) => k)
      .join(', ') || 'none'
  } assigned), ${usedImports.size} imports`,
);
