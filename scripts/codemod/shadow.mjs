// Lists bindings of the given names that are not top-level declarations (params, locals).
import { readFileSync } from 'node:fs';
import { parse } from 'rolldown/experimental';
const [file, ...names] = process.argv.slice(2);
const want = new Set(names);
const src = readFileSync(file, 'utf8');
const { program } = await parse(file, src);
const top = new Set(
  program.body
    .filter((s) => s.type === 'VariableDeclaration')
    .flatMap((s) => s.declarations.map((d) => d.id)),
);
const hits = [];
const bindingIds = (p, out = []) => {
  if (!p) return out;
  if (p.type === 'Identifier') out.push(p);
  else if (p.type === 'ObjectPattern')
    for (const q of p.properties) bindingIds(q.value ?? q.argument, out);
  else if (p.type === 'ArrayPattern') for (const q of p.elements) bindingIds(q, out);
  else if (p.type === 'AssignmentPattern') bindingIds(p.left, out);
  else if (p.type === 'RestElement') bindingIds(p.argument, out);
  return out;
};
const visit = (n) => {
  if (!n || typeof n.type !== 'string') return;
  if (n.type === 'VariableDeclarator' && !top.has(n.id))
    for (const id of bindingIds(n.id)) if (want.has(id.name)) hits.push(id);
  if (/Function/.test(n.type))
    for (const p of n.params) for (const id of bindingIds(p)) if (want.has(id.name)) hits.push(id);
  if (n.type === 'CatchClause')
    for (const id of bindingIds(n.param)) if (want.has(id.name)) hits.push(id);
  for (const [k, v] of Object.entries(n))
    if (k !== 'start' && k !== 'end')
      (Array.isArray(v) ? v : [v]).forEach((c) => c && typeof c === 'object' && visit(c));
};
visit(program);
for (const id of hits) console.log(id.name, src.slice(0, id.start).split('\n').length);
console.log('shadowing bindings:', hits.length);
