// Codemod: renames every identifier `old` to `new` (bindings, references, property names and
// shorthand properties), leaving strings and comments alone. For a name that means one thing
// throughout the code, such as the injected Three.js namespace.
//   node rename-identifier.mjs old new file [file ...]
import { readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'rolldown/experimental';

const [from, to, ...files] = process.argv.slice(2);
const children = (node, visit) => {
  for (const [key, value] of Object.entries(node))
    if (key !== 'start' && key !== 'end')
      (Array.isArray(value) ? value : [value]).forEach(
        (child) =>
          child && typeof child === 'object' && typeof child.type === 'string' && visit(child),
      );
};
let total = 0;
for (const file of files) {
  const source = readFileSync(file, 'utf8');
  const { program, errors } = await parse(file, source);
  if (errors.length) throw Error(file + ': ' + errors[0].message);
  const starts = new Set();
  const visit = (node) => {
    if (node.type === 'TSTypeParameter' && node.name?.name === from)
      throw Error(`${file}: type parameter ${from}`);
    // `{ T }` holds the same identifier node twice (key and value): one edit.
    if (node.type === 'Identifier' && node.name === from) starts.add(node.start);
    children(node, visit);
  };
  visit(program);
  let out = source;
  for (const start of [...starts].sort((first, second) => second - first))
    out = out.slice(0, start) + to + out.slice(start + from.length);
  if (starts.size) writeFileSync(file, out);
  total += starts.size;
}
console.log('renamed', total);
