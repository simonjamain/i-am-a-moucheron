// Free identifiers of a module (neither imported nor declared in it): globals, or mistakes.
import { readFileSync } from 'node:fs';
import { parse } from 'rolldown/experimental';
const file = process.argv[2];
const src = readFileSync(file, 'utf8');
const { program } = await parse(
  file.replace(/\.ts$/, '.js'),
  src.replace(/^\/\/ @ts-nocheck.*$/m, ''),
);
const declared = new Set();
const declare = (p) => {
  if (!p) return;
  if (p.type === 'Identifier') declared.add(p.name);
  else if (p.type === 'ObjectPattern') p.properties.forEach((q) => declare(q.value ?? q.argument));
  else if (p.type === 'ArrayPattern') p.elements.forEach(declare);
  else if (p.type === 'AssignmentPattern') declare(p.left);
  else if (p.type === 'RestElement') declare(p.argument);
};
const walk = (n, f, parent, key) => {
  if (!n || typeof n.type !== 'string') return;
  f(n, parent, key);
  for (const [k, v] of Object.entries(n))
    if (k !== 'start' && k !== 'end')
      (Array.isArray(v) ? v : [v]).forEach((c) => c && typeof c === 'object' && walk(c, f, n, k));
};
walk(program, (n) => {
  if (
    n.type === 'ImportSpecifier' ||
    n.type === 'ImportDefaultSpecifier' ||
    n.type === 'ImportNamespaceSpecifier'
  )
    declared.add(n.local.name);
  if (n.type === 'VariableDeclarator') declare(n.id);
  if (/Function/.test(n.type)) {
    n.params.forEach(declare);
    if (n.id) declared.add(n.id.name);
  }
  if (n.type === 'CatchClause') declare(n.param);
  if (n.type === 'ClassDeclaration' && n.id) declared.add(n.id.name);
});
const free = new Set();
walk(program, (n, parent, key) => {
  if (n.type !== 'Identifier') return;
  if (parent?.type === 'MemberExpression' && key === 'property' && !parent.computed) return;
  if (
    (parent?.type === 'Property' || parent?.type === 'MethodDefinition') &&
    key === 'key' &&
    !parent.computed
  )
    return;
  if (parent && /Import|Export/.test(parent.type)) return;
  if (!declared.has(n.name)) free.add(n.name);
});
console.log([...free].sort().join(' '));
