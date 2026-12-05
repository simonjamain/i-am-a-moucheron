// For top-level functions of a file: which top-level bindings (not imports) each one uses.
//   node deps.mjs <file> fn [fn...]
import { readFileSync } from 'node:fs';
import { parse } from 'rolldown/experimental';
const [file, ...fns] = process.argv.slice(2);
const src = readFileSync(file, 'utf8');
const { program } = await parse(file, src);
const topNames = new Map(); // name -> kind
for (const statement of program.body) {
  if (statement.type === 'FunctionDeclaration') topNames.set(statement.id.name, 'fn');
  if (statement.type === 'VariableDeclaration')
    for (const declaration of statement.declarations)
      if (declaration.id.type === 'Identifier') topNames.set(declaration.id.name, statement.kind);
}
for (const name of fns) {
  const node = program.body.find(
    (statement) => statement.type === 'FunctionDeclaration' && statement.id.name === name,
  );
  if (!node) {
    console.log(name, 'not found');
    continue;
  }
  const used = new Map();
  const visit = (current, parent, key) => {
    if (!current || typeof current.type !== 'string') return;
    if (current.type === 'Identifier' && topNames.has(current.name) && current.name !== name) {
      const prop = parent?.type === 'MemberExpression' && key === 'property' && !parent.computed;
      const declaredName =
        parent?.type === 'Property' && key === 'key' && !parent.computed && !parent.shorthand;
      if (!prop && !declaredName) used.set(current.name, topNames.get(current.name));
    }
    for (const [childKey, value] of Object.entries(current))
      if (childKey !== 'start' && childKey !== 'end')
        (Array.isArray(value) ? value : [value]).forEach(
          (child) => child && typeof child === 'object' && visit(child, current, childKey),
        );
  };
  visit(node.body, node, 'body');
  const by = {};
  for (const [usedName, kind] of used) (by[kind] ??= []).push(usedName);
  console.log(
    `${name} (${src.slice(0, node.end).split('\n').length - src.slice(0, node.start).split('\n').length} lines):`,
    JSON.stringify(by),
  );
}
