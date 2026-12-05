// Lists bindings of the given names that are not top-level declarations (params, locals).
import { readFileSync } from 'node:fs';
import { parse } from 'rolldown/experimental';
const [file, ...names] = process.argv.slice(2);
const want = new Set(names);
const src = readFileSync(file, 'utf8');
const { program } = await parse(file, src);
const top = new Set(
  program.body
    .filter((statement) => statement.type === 'VariableDeclaration')
    .flatMap((statement) => statement.declarations.map((declaration) => declaration.id)),
);
const hits = [];
const bindingIds = (pattern, out = []) => {
  if (!pattern) return out;
  if (pattern.type === 'Identifier') out.push(pattern);
  else if (pattern.type === 'ObjectPattern')
    for (const property of pattern.properties) bindingIds(property.value ?? property.argument, out);
  else if (pattern.type === 'ArrayPattern')
    for (const element of pattern.elements) bindingIds(element, out);
  else if (pattern.type === 'AssignmentPattern') bindingIds(pattern.left, out);
  else if (pattern.type === 'RestElement') bindingIds(pattern.argument, out);
  return out;
};
const visit = (node) => {
  if (!node || typeof node.type !== 'string') return;
  if (node.type === 'VariableDeclarator' && !top.has(node.id))
    for (const id of bindingIds(node.id)) if (want.has(id.name)) hits.push(id);
  if (/Function/.test(node.type))
    for (const param of node.params)
      for (const id of bindingIds(param)) if (want.has(id.name)) hits.push(id);
  if (node.type === 'CatchClause')
    for (const id of bindingIds(node.param)) if (want.has(id.name)) hits.push(id);
  for (const [key, value] of Object.entries(node))
    if (key !== 'start' && key !== 'end')
      (Array.isArray(value) ? value : [value]).forEach(
        (child) => child && typeof child === 'object' && visit(child),
      );
};
visit(program);
for (const hit of hits) console.log(hit.name, src.slice(0, hit.start).split('\n').length);
console.log('shadowing bindings:', hits.length);
