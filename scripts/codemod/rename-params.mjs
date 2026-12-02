// Codemod: renames function parameters to speaking names, scope-aware.
//   node rename-params.mjs [--when name,name] old=new [old=new ...] -- file [file ...]
// Only functions whose parameters include every `--when` name are touched (so that `p` is
// renamed `player` only where `r` is a room). A reference is renamed when it resolves to the
// parameter (an inner declaration of the same name shadows it). A function where the new name
// is already used is skipped and reported. Shorthand properties `{ p }` become `{ p: player }`.
import { readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'rolldown/experimental';

const args = process.argv.slice(2);
const sep = args.indexOf('--');
const opts = args.slice(0, sep),
  files = args.slice(sep + 1);
let when = [];
const renames = new Map();
for (let i = 0; i < opts.length; i++) {
  if (opts[i] === '--when') when = opts[++i].split(',');
  else {
    const [from, to] = opts[i].split('=');
    renames.set(from, to);
  }
}

const children = (n, f) => {
  for (const [k, v] of Object.entries(n))
    if (k !== 'start' && k !== 'end')
      (Array.isArray(v) ? v : [v]).forEach(
        (c) => c && typeof c === 'object' && typeof c.type === 'string' && f(c, k),
      );
};
const patternNames = (p, out = []) => {
  if (!p) return out;
  if (p.type === 'Identifier') out.push(p.name);
  else if (p.type === 'ObjectPattern')
    p.properties.forEach((q) => patternNames(q.value ?? q.argument, out));
  else if (p.type === 'ArrayPattern') p.elements.forEach((q) => patternNames(q, out));
  else if (p.type === 'AssignmentPattern') patternNames(p.left, out);
  else if (p.type === 'RestElement') patternNames(p.argument, out);
  else if (p.type === 'TSParameterProperty') patternNames(p.parameter, out);
  return out;
};
const isFunction = (n) => /Function/.test(n.type);
const scopeNames = (n) => {
  const out = new Set();
  if (isFunction(n)) {
    n.params.forEach((p) => patternNames(p).forEach((x) => out.add(x)));
    if (n.type === 'FunctionExpression' && n.id) out.add(n.id.name);
    const hoist = (m) => {
      if (m !== n && isFunction(m)) {
        if (m.type === 'FunctionDeclaration' && m.id) out.add(m.id.name);
        return;
      }
      if (m.type === 'VariableDeclaration' && m.kind === 'var')
        m.declarations.forEach((d) => patternNames(d.id).forEach((x) => out.add(x)));
      children(m, hoist);
    };
    if (n.body) hoist(n.body);
  }
  const block = n.type === 'BlockStatement' || n.type === 'StaticBlock' ? n.body : null;
  if (block)
    for (const st of block) {
      if (st.type === 'VariableDeclaration' && st.kind !== 'var')
        st.declarations.forEach((d) => patternNames(d.id).forEach((x) => out.add(x)));
      if ((st.type === 'ClassDeclaration' || st.type === 'FunctionDeclaration') && st.id)
        out.add(st.id.name);
    }
  if (n.type === 'ForStatement' && n.init?.type === 'VariableDeclaration')
    n.init.declarations.forEach((d) => patternNames(d.id).forEach((x) => out.add(x)));
  if (
    (n.type === 'ForOfStatement' || n.type === 'ForInStatement') &&
    n.left.type === 'VariableDeclaration'
  )
    n.left.declarations.forEach((d) => patternNames(d.id).forEach((x) => out.add(x)));
  if (n.type === 'CatchClause') patternNames(n.param).forEach((x) => out.add(x));
  return out;
};
const SCOPES =
  /Function|BlockStatement|StaticBlock|ForStatement|ForOfStatement|ForInStatement|CatchClause/;

let total = 0;
for (const file of files) {
  const src = readFileSync(file, 'utf8');
  const { program, errors } = await parse(file, src);
  if (errors.length) throw Error(file + ': ' + errors[0].message);
  const edits = new Map(); // start -> [end, text]
  const skipped = [];
  // Every name used anywhere in a function (declared or referenced): a new name must be free.
  const namesIn = (fn) => {
    const used = new Set();
    const visit = (n, parent, key) => {
      if (n.type === 'Identifier') {
        const member =
          parent?.type === 'MemberExpression' && key === 'property' && !parent.computed;
        const keyName =
          (parent?.type === 'Property' || parent?.type === 'MethodDefinition') &&
          key === 'key' &&
          !parent.computed &&
          !parent.shorthand;
        if (!member && !keyName) used.add(n.name);
      }
      children(n, (c, k) => visit(c, n, k));
    };
    visit(fn, null, null);
    return used;
  };
  const handle = (fn) => {
    const params = new Set(fn.params.flatMap((p) => patternNames(p)));
    if (!when.every((w) => params.has(w))) return;
    const targets = [...renames].filter(([from]) => params.has(from));
    if (!targets.length) return;
    const used = namesIn(fn);
    const clash = targets.filter(([, to]) => used.has(to));
    if (clash.length) {
      skipped.push(
        `${src.slice(0, fn.start).split('\n').length}: ${clash.map(([, to]) => to).join(', ')} already used`,
      );
      return;
    }
    const map = new Map(targets);
    // Walk the function with scopes; the function's own scope is the parameters' scope.
    const visit = (n, parent, key, stack, own) => {
      const pushed = SCOPES.test(n.type) ? [...stack, scopeNames(n)] : stack;
      const shadowed = (name) => stack.slice(own + 1).some((s) => s.has(name));
      if (
        n.type === 'Property' &&
        n.shorthand &&
        n.value?.type === 'Identifier' &&
        map.has(n.value.name) &&
        !shadowed(n.value.name)
      ) {
        edits.set(n.start, [n.end, `${n.key.name}: ${map.get(n.value.name)}`]);
        return;
      }
      if (n.type === 'Identifier' && map.has(n.name)) {
        const member =
          parent?.type === 'MemberExpression' && key === 'property' && !parent.computed;
        const keyName =
          (parent?.type === 'Property' || parent?.type === 'MethodDefinition') &&
          key === 'key' &&
          !parent.computed;
        // Only the name: a typed parameter's node also spans its annotation.
        if (!member && !keyName && !shadowed(n.name))
          edits.set(n.start, [n.start + n.name.length, map.get(n.name)]);
        return;
      }
      // Type annotations of the parameter stay attached to the renamed identifier's text.
      children(n, (c, k) => visit(c, n, k, pushed, own));
    };
    // Stack index 0 is the function scope itself (parameters + its hoisted declarations).
    visit(fn, null, null, [], 0);
  };
  const walk = (n) => {
    if (isFunction(n)) handle(n);
    children(n, walk);
  };
  walk(program);
  let out = src;
  for (const [start, [end, text]] of [...edits].sort((a, b) => b[0] - a[0]))
    out = out.slice(0, start) + text + out.slice(end);
  writeFileSync(file, out);
  total += edits.size;
  console.log(
    `${file}: ${edits.size} renamed${skipped.length ? `; skipped ${skipped.join('; ')}` : ''}`,
  );
}
console.log('total', total);
