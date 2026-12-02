// Codemod: a short loop or callback variable takes the singular of the collection it walks.
//   node name-from-collection.mjs file [file ...]
//   for (const p of room.pilots.values())        -> for (const pilot of …)
//   for (const [id, v] of room.vehicles)         -> for (const [id, vehicle] of …)
//   room.souls.filter((s) => …)                  -> room.souls.filter((soul) => …)
// Only names of one or two letters (except x, y, z) are renamed; the singular must be unused
// anywhere inside the loop or callback (so that it neither clashes nor hides an outer name).
import { readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'rolldown/experimental';

const KEEP = new Set(['x', 'y', 'z']);
const CALLBACKS = new Set([
  'filter',
  'map',
  'find',
  'findIndex',
  'some',
  'every',
  'forEach',
  'flatMap',
  'findLast',
]);
const short = (name) => name.length <= 2 && !KEEP.has(name);
// Irregular plurals first; a word that is its own plural has no singular to give.
const IRREGULAR = {
  debris: 'fragment',
  matrices: 'matrix',
  indices: 'index',
  vertices: 'vertex',
  children: 'child',
  people: 'person',
};
const singular = (word) => {
  const lower = Object.keys(IRREGULAR).find((k) => word.toLowerCase().endsWith(k));
  if (lower)
    return (
      word.slice(0, -lower.length) +
      (word.length > lower.length
        ? IRREGULAR[lower][0].toUpperCase() + IRREGULAR[lower].slice(1)
        : IRREGULAR[lower])
    );
  if (!/^[a-z][a-zA-Z]*s$/.test(word) || word.endsWith('ss')) return null;
  if (word.endsWith('ies')) return word.slice(0, -3) + 'y';
  if (/(sh|ch|x)es$/.test(word)) return word.slice(0, -2);
  return word.slice(0, -1);
};
// The collection's name: `a.b.pilots`, `pilots.values()`, `room.pilots.keys()`…
const collectionName = (expr) => {
  let e = expr;
  if (
    e.type === 'CallExpression' &&
    e.callee.type === 'MemberExpression' &&
    ['values', 'keys', 'entries'].includes(e.callee.property.name)
  )
    e = e.callee.object;
  if (e.type === 'MemberExpression' && !e.computed) return e.property.name;
  if (e.type === 'Identifier') return e.name;
  return null;
};
const children = (n, f) => {
  for (const [k, v] of Object.entries(n))
    if (k !== 'start' && k !== 'end')
      (Array.isArray(v) ? v : [v]).forEach(
        (c) => c && typeof c === 'object' && typeof c.type === 'string' && f(c, k),
      );
};
const usedNames = (node) => {
  const used = new Set();
  const visit = (n, parent, key) => {
    if (n.type === 'Identifier') {
      const member = parent?.type === 'MemberExpression' && key === 'property' && !parent.computed;
      const keyName =
        (parent?.type === 'Property' || parent?.type === 'MethodDefinition') &&
        key === 'key' &&
        !parent.computed &&
        !parent.shorthand;
      if (!member && !keyName) used.add(n.name);
    }
    children(n, (c, k) => visit(c, n, k));
  };
  visit(node, null, null);
  return used;
};
// Renames, inside `scope`, the references to the binding `name` declared by it. Inner
// declarations of the same name (functions, blocks, loops, catch) stop the renaming.
const declares = (n, name) => {
  const has = (p) => {
    if (!p) return false;
    if (p.type === 'Identifier') return p.name === name;
    if (p.type === 'ObjectPattern') return p.properties.some((q) => has(q.value ?? q.argument));
    if (p.type === 'ArrayPattern') return p.elements.some(has);
    if (p.type === 'AssignmentPattern') return has(p.left);
    if (p.type === 'RestElement') return has(p.argument);
    return false;
  };
  if (/Function/.test(n.type)) return n.params.some(has);
  if (n.type === 'BlockStatement')
    return n.body.some(
      (st) => st.type === 'VariableDeclaration' && st.declarations.some((d) => has(d.id)),
    );
  if (n.type === 'CatchClause') return has(n.param);
  if (
    (n.type === 'ForOfStatement' || n.type === 'ForInStatement') &&
    n.left.type === 'VariableDeclaration'
  )
    return n.left.declarations.some((d) => has(d.id));
  if (n.type === 'ForStatement' && n.init?.type === 'VariableDeclaration')
    return n.init.declarations.some((d) => has(d.id));
  return false;
};
const renameIn = (scope, name, to, edits) => {
  const visit = (n, parent, key, isScopeRoot) => {
    if (!isScopeRoot && declares(n, name)) return;
    if (
      n.type === 'Property' &&
      n.shorthand &&
      n.value?.type === 'Identifier' &&
      n.value.name === name
    ) {
      edits.push([n.start, n.end, `${n.key.name}: ${to}`]);
      return;
    }
    if (n.type === 'Identifier' && n.name === name) {
      const member = parent?.type === 'MemberExpression' && key === 'property' && !parent.computed;
      const keyName =
        (parent?.type === 'Property' || parent?.type === 'MethodDefinition') &&
        key === 'key' &&
        !parent.computed;
      if (!member && !keyName) edits.push([n.start, n.start + name.length, to]);
      return;
    }
    children(n, (c, k) => visit(c, n, k, false));
  };
  visit(scope, null, null, true);
};

let total = 0;
for (const file of process.argv.slice(2)) {
  const src = readFileSync(file, 'utf8');
  const { program, errors } = await parse(file, src);
  if (errors.length) throw Error(file + ': ' + errors[0].message);
  const edits = [];
  const claimed = []; // [start, end] of scopes already renamed (no overlapping renames)
  const tryRename = (scope, binding, collection) => {
    const to = singular(collection ?? '');
    if (!to || !short(binding)) return;
    if (claimed.some(([s, e]) => scope.start < e && s < scope.end)) return;
    if (usedNames(scope).has(to)) return;
    renameIn(scope, binding, to, edits);
    claimed.push([scope.start, scope.end]);
    total++;
  };
  // Same checks as tryRename, with the new name given.
  const tryNamed = (scope, binding, to) => {
    if (!short(binding) || binding === to) return;
    if (claimed.some(([s, e]) => scope.start < e && s < scope.end)) return;
    if (usedNames(scope).has(to)) return;
    renameIn(scope, binding, to, edits);
    claimed.push([scope.start, scope.end]);
    total++;
  };
  const walk = (n) => {
    if (n.type === 'ForOfStatement' && n.left.type === 'VariableDeclaration') {
      const id = n.left.declarations[0].id;
      const name = collectionName(n.right);
      if (id.type === 'Identifier') tryRename(n, id.name, name);
      else if (
        id.type === 'ArrayPattern' &&
        id.elements.length === 2 &&
        id.elements[1]?.type === 'Identifier'
      )
        tryRename(n, id.elements[1].name, name);
    }
    // for (let i = 0; i < pilots.length; i++) -> pilotIndex
    if (
      n.type === 'ForStatement' &&
      n.init?.type === 'VariableDeclaration' &&
      n.init.declarations.length === 1 &&
      n.init.declarations[0].id.type === 'Identifier' &&
      n.test?.type === 'BinaryExpression' &&
      n.test.left.type === 'Identifier' &&
      n.test.left.name === n.init.declarations[0].id.name &&
      n.test.right.type === 'MemberExpression' &&
      !n.test.right.computed &&
      n.test.right.property.name === 'length'
    ) {
      const of = singular(collectionName(n.test.right.object) ?? '');
      if (of) tryNamed(n, n.test.left.name, of + 'Index');
    }
    // catch (e) -> error
    if (n.type === 'CatchClause' && n.param?.type === 'Identifier')
      tryNamed(n, n.param.name, 'error');
    // addEventListener('…', (e) => …) -> event
    if (
      n.type === 'CallExpression' &&
      ((n.callee.type === 'MemberExpression' && n.callee.property.name === 'addEventListener') ||
        (n.callee.type === 'Identifier' && n.callee.name === 'addEventListener'))
    ) {
      const fn = n.arguments[1];
      if (fn && /Function/.test(fn.type) && fn.params[0]?.type === 'Identifier')
        tryNamed(fn, fn.params[0].name, 'event');
    }
    if (
      n.type === 'CallExpression' &&
      n.callee.type === 'MemberExpression' &&
      CALLBACKS.has(n.callee.property.name)
    ) {
      const fn = n.arguments[0];
      if (fn && /Function/.test(fn.type) && fn.params[0]?.type === 'Identifier')
        tryRename(fn, fn.params[0].name, collectionName(n.callee.object));
    }
    children(n, walk);
  };
  walk(program);
  let out = src;
  for (const [start, end, text] of edits.sort((a, b) => b[0] - a[0]))
    out = out.slice(0, start) + text + out.slice(end);
  writeFileSync(file, out);
}
console.log('renamed bindings:', total);
