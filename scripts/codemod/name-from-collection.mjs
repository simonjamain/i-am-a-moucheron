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
  const lower = Object.keys(IRREGULAR).find((ending) => word.toLowerCase().endsWith(ending));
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
  let expression = expr;
  if (
    expression.type === 'CallExpression' &&
    expression.callee.type === 'MemberExpression' &&
    ['values', 'keys', 'entries'].includes(expression.callee.property.name)
  )
    expression = expression.callee.object;
  if (expression.type === 'MemberExpression' && !expression.computed)
    return expression.property.name;
  if (expression.type === 'Identifier') return expression.name;
  return null;
};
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
const usedNames = (node) => {
  const used = new Set();
  const visit = (current, parent, key) => {
    if (current.type === 'Identifier') {
      const member = parent?.type === 'MemberExpression' && key === 'property' && !parent.computed;
      const keyName =
        (parent?.type === 'Property' || parent?.type === 'MethodDefinition') &&
        key === 'key' &&
        !parent.computed &&
        !parent.shorthand;
      if (!member && !keyName) used.add(current.name);
    }
    children(current, (child, childKey) => visit(child, current, childKey));
  };
  visit(node, null, null);
  return used;
};
// Renames, inside `scope`, the references to the binding `name` declared by it. Inner
// declarations of the same name (functions, blocks, loops, catch) stop the renaming.
const declares = (node, name) => {
  const has = (pattern) => {
    if (!pattern) return false;
    if (pattern.type === 'Identifier') return pattern.name === name;
    if (pattern.type === 'ObjectPattern')
      return pattern.properties.some((property) => has(property.value ?? property.argument));
    if (pattern.type === 'ArrayPattern') return pattern.elements.some(has);
    if (pattern.type === 'AssignmentPattern') return has(pattern.left);
    if (pattern.type === 'RestElement') return has(pattern.argument);
    return false;
  };
  if (/Function/.test(node.type)) return node.params.some(has);
  if (node.type === 'BlockStatement')
    return node.body.some(
      (st) =>
        st.type === 'VariableDeclaration' &&
        st.declarations.some((declaration) => has(declaration.id)),
    );
  if (node.type === 'CatchClause') return has(node.param);
  if (
    (node.type === 'ForOfStatement' || node.type === 'ForInStatement') &&
    node.left.type === 'VariableDeclaration'
  )
    return node.left.declarations.some((declaration) => has(declaration.id));
  if (node.type === 'ForStatement' && node.init?.type === 'VariableDeclaration')
    return node.init.declarations.some((declaration) => has(declaration.id));
  return false;
};
const renameIn = (scope, name, to, edits) => {
  const visit = (node, parent, key, isScopeRoot) => {
    if (!isScopeRoot && declares(node, name)) return;
    if (
      node.type === 'Property' &&
      node.shorthand &&
      node.value?.type === 'Identifier' &&
      node.value.name === name
    ) {
      edits.push([node.start, node.end, `${node.key.name}: ${to}`]);
      return;
    }
    if (node.type === 'Identifier' && node.name === name) {
      const member = parent?.type === 'MemberExpression' && key === 'property' && !parent.computed;
      const keyName =
        (parent?.type === 'Property' || parent?.type === 'MethodDefinition') &&
        key === 'key' &&
        !parent.computed;
      if (!member && !keyName) edits.push([node.start, node.start + name.length, to]);
      return;
    }
    children(node, (child, childKey) => visit(child, node, childKey, false));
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
    if (
      claimed.some(
        ([claimedStart, claimedEnd]) => scope.start < claimedEnd && claimedStart < scope.end,
      )
    )
      return;
    if (usedNames(scope).has(to)) return;
    renameIn(scope, binding, to, edits);
    claimed.push([scope.start, scope.end]);
    total++;
  };
  // Same checks as tryRename, with the new name given.
  const tryNamed = (scope, binding, to) => {
    if (!short(binding) || binding === to) return;
    if (
      claimed.some(
        ([claimedStart, claimedEnd]) => scope.start < claimedEnd && claimedStart < scope.end,
      )
    )
      return;
    if (usedNames(scope).has(to)) return;
    renameIn(scope, binding, to, edits);
    claimed.push([scope.start, scope.end]);
    total++;
  };
  const walk = (node) => {
    if (node.type === 'ForOfStatement' && node.left.type === 'VariableDeclaration') {
      const id = node.left.declarations[0].id;
      const name = collectionName(node.right);
      if (id.type === 'Identifier') tryRename(node, id.name, name);
      else if (
        id.type === 'ArrayPattern' &&
        id.elements.length === 2 &&
        id.elements[1]?.type === 'Identifier'
      )
        tryRename(node, id.elements[1].name, name);
    }
    // for (let i = 0; i < pilots.length; i++) -> pilotIndex
    if (
      node.type === 'ForStatement' &&
      node.init?.type === 'VariableDeclaration' &&
      node.init.declarations.length === 1 &&
      node.init.declarations[0].id.type === 'Identifier' &&
      node.test?.type === 'BinaryExpression' &&
      node.test.left.type === 'Identifier' &&
      node.test.left.name === node.init.declarations[0].id.name &&
      node.test.right.type === 'MemberExpression' &&
      !node.test.right.computed &&
      node.test.right.property.name === 'length'
    ) {
      const of = singular(collectionName(node.test.right.object) ?? '');
      if (of) tryNamed(node, node.test.left.name, of + 'Index');
    }
    // catch (e) -> error
    if (node.type === 'CatchClause' && node.param?.type === 'Identifier')
      tryNamed(node, node.param.name, 'error');
    // addEventListener('…', (e) => …) -> event
    if (
      node.type === 'CallExpression' &&
      ((node.callee.type === 'MemberExpression' &&
        node.callee.property.name === 'addEventListener') ||
        (node.callee.type === 'Identifier' && node.callee.name === 'addEventListener'))
    ) {
      const fn = node.arguments[1];
      if (fn && /Function/.test(fn.type) && fn.params[0]?.type === 'Identifier')
        tryNamed(fn, fn.params[0].name, 'event');
    }
    if (
      node.type === 'CallExpression' &&
      node.callee.type === 'MemberExpression' &&
      CALLBACKS.has(node.callee.property.name)
    ) {
      const fn = node.arguments[0];
      if (fn && /Function/.test(fn.type) && fn.params[0]?.type === 'Identifier')
        tryRename(fn, fn.params[0].name, collectionName(node.callee.object));
    }
    children(node, walk);
  };
  walk(program);
  let out = src;
  for (const [start, end, text] of edits.sort((first, second) => second[0] - first[0]))
    out = out.slice(0, start) + text + out.slice(end);
  writeFileSync(file, out);
}
console.log('renamed bindings:', total);
