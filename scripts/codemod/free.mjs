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
const declare = (pattern) => {
  if (!pattern) return;
  if (pattern.type === 'Identifier') declared.add(pattern.name);
  else if (pattern.type === 'ObjectPattern')
    pattern.properties.forEach((property) => declare(property.value ?? property.argument));
  else if (pattern.type === 'ArrayPattern') pattern.elements.forEach(declare);
  else if (pattern.type === 'AssignmentPattern') declare(pattern.left);
  else if (pattern.type === 'RestElement') declare(pattern.argument);
};
const walk = (node, callback, parent, key) => {
  if (!node || typeof node.type !== 'string') return;
  callback(node, parent, key);
  for (const [childKey, value] of Object.entries(node))
    if (childKey !== 'start' && childKey !== 'end')
      (Array.isArray(value) ? value : [value]).forEach(
        (child) => child && typeof child === 'object' && walk(child, callback, node, childKey),
      );
};
walk(program, (node) => {
  if (
    node.type === 'ImportSpecifier' ||
    node.type === 'ImportDefaultSpecifier' ||
    node.type === 'ImportNamespaceSpecifier'
  )
    declared.add(node.local.name);
  if (node.type === 'VariableDeclarator') declare(node.id);
  if (/Function/.test(node.type)) {
    node.params.forEach(declare);
    if (node.id) declared.add(node.id.name);
  }
  if (node.type === 'CatchClause') declare(node.param);
  if (node.type === 'ClassDeclaration' && node.id) declared.add(node.id.name);
});
const free = new Set();
walk(program, (node, parent, key) => {
  if (node.type !== 'Identifier') return;
  if (parent?.type === 'MemberExpression' && key === 'property' && !parent.computed) return;
  if (
    (parent?.type === 'Property' || parent?.type === 'MethodDefinition') &&
    key === 'key' &&
    !parent.computed
  )
    return;
  if (parent && /Import|Export/.test(parent.type)) return;
  if (!declared.has(node.name)) free.add(node.name);
});
console.log([...free].sort().join(' '));
