// For top-level functions of a file: which top-level bindings (not imports) each one uses.
//   node deps.mjs <file> fn [fn...]
import { readFileSync } from 'node:fs';
import { parse } from 'rolldown/experimental';
const [file, ...fns] = process.argv.slice(2);
const src = readFileSync(file, 'utf8');
const { program } = await parse(file, src);
const topNames = new Map(); // name -> kind
for (const s of program.body) {
  if (s.type === 'FunctionDeclaration') topNames.set(s.id.name, 'fn');
  if (s.type === 'VariableDeclaration')
    for (const d of s.declarations) if (d.id.type === 'Identifier') topNames.set(d.id.name, s.kind);
}
for (const name of fns) {
  const node = program.body.find((s) => s.type === 'FunctionDeclaration' && s.id.name === name);
  if (!node) {
    console.log(name, 'not found');
    continue;
  }
  const used = new Map();
  const visit = (n, parent, key) => {
    if (!n || typeof n.type !== 'string') return;
    if (n.type === 'Identifier' && topNames.has(n.name) && n.name !== name) {
      const prop = parent?.type === 'MemberExpression' && key === 'property' && !parent.computed;
      const k =
        parent?.type === 'Property' && key === 'key' && !parent.computed && !parent.shorthand;
      if (!prop && !k) used.set(n.name, topNames.get(n.name));
    }
    for (const [kk, v] of Object.entries(n))
      if (kk !== 'start' && kk !== 'end')
        (Array.isArray(v) ? v : [v]).forEach((c) => c && typeof c === 'object' && visit(c, n, kk));
  };
  visit(node.body, node, 'body');
  const by = {};
  for (const [n, kind] of used) (by[kind] ??= []).push(n);
  console.log(
    `${name} (${src.slice(0, node.end).split('\n').length - src.slice(0, node.start).split('\n').length} lines):`,
    JSON.stringify(by),
  );
}
