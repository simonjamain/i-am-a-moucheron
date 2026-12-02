// Codemod: top-level `let` bindings of a module become data properties of one object.
//   node to-object2.mjs <file> <object> name [name ...]
// References resolve through scopes: a local of the same name is left alone. A literal initial
// value moves into the object; any other stays an assignment where the `let` was, so that it is
// still evaluated after what it reads. The object is declared (or completed, if it exists with
// `const <object> = {` on its own line) before the first statement that is not an import.
import { readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'rolldown/experimental';

const [file, objectName, ...names] = process.argv.slice(2);
const moving = new Set(names);
const src = readFileSync(file, 'utf8');
const { program, errors } = await parse(file, src);
if (errors.length) throw Error(errors[0].message);

const patternNames = (p, out = []) => {
  if (!p) return out;
  if (p.type === 'Identifier') out.push(p.name);
  else if (p.type === 'ObjectPattern')
    p.properties.forEach((q) => patternNames(q.value ?? q.argument, out));
  else if (p.type === 'ArrayPattern') p.elements.forEach((q) => patternNames(q, out));
  else if (p.type === 'AssignmentPattern') patternNames(p.left, out);
  else if (p.type === 'RestElement') patternNames(p.argument, out);
  return out;
};
const isFunction = (n) => /Function/.test(n.type);
const children = (n, f) => {
  for (const [k, v] of Object.entries(n))
    if (k !== 'start' && k !== 'end')
      (Array.isArray(v) ? v : [v]).forEach(
        (c) => c && typeof c === 'object' && typeof c.type === 'string' && f(c, k),
      );
};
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
    hoist(n.body);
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

const isLiteral = (e) =>
  !e ||
  e.type === 'Literal' ||
  (e.type === 'UnaryExpression' && e.argument.type === 'Literal') ||
  (e.type === 'TemplateLiteral' && !e.expressions.length) ||
  (e.type === 'ArrayExpression' && !e.elements.length) ||
  (e.type === 'ObjectExpression' && !e.properties.length) ||
  (e.type === 'Identifier' && (e.name === 'undefined' || e.name === 'Infinity'));

const edits = [];
const fields = new Map(); // name -> initial text in the object
// Declarations.
for (const s of program.body) {
  if (s.type !== 'VariableDeclaration') continue;
  const decl = s.declarations.filter((d) => d.id.type === 'Identifier' && moving.has(d.id.name));
  if (!decl.length) continue;
  if (s.kind !== 'let') throw Error(decl[0].id.name + ' is not a let');
  const keep = s.declarations.filter((d) => !decl.includes(d));
  const parts = [];
  if (keep.length)
    parts.push('let ' + keep.map((d) => src.slice(d.start, d.end)).join(',\n  ') + ';');
  for (const d of decl) {
    if (isLiteral(d.init))
      fields.set(d.id.name, d.init ? src.slice(d.init.start, d.init.end) : 'undefined');
    else {
      fields.set(d.id.name, 'undefined');
      parts.push(`${objectName}.${d.id.name} = ${src.slice(d.init.start, d.init.end)};`);
    }
  }
  edits.push({
    start: s.start,
    end: s.end,
    text: parts.join('\n'),
    decl: true,
    initRefs: decl.filter((d) => !isLiteral(d.init)).map((d) => d.init),
  });
}
// References.
const refEdits = [];
const visit = (n, parent, key, stack) => {
  const pushed = SCOPES.test(n.type) ? [...stack, scopeNames(n)] : stack;
  const local = (name) => stack.some((s) => s.has(name));
  if (
    n.type === 'Property' &&
    n.shorthand &&
    n.value?.type === 'Identifier' &&
    moving.has(n.value.name) &&
    !local(n.value.name)
  ) {
    refEdits.push({
      start: n.start,
      end: n.end,
      text: `${n.key.name}: ${objectName}.${n.value.name}`,
    });
    return;
  }
  if (n.type === 'Identifier' && moving.has(n.name) && !local(n.name)) {
    const skip =
      (parent?.type === 'MemberExpression' && key === 'property' && !parent.computed) ||
      ((parent?.type === 'Property' ||
        parent?.type === 'MethodDefinition' ||
        parent?.type === 'PropertyDefinition') &&
        key === 'key' &&
        !parent.computed) ||
      (parent?.type === 'VariableDeclarator' && key === 'id');
    if (!skip) refEdits.push({ start: n.start, end: n.end, text: `${objectName}.${n.name}` });
    return;
  }
  children(n, (c, k) => visit(c, n, k, pushed));
};
visit(program, null, null, []);
// References inside a rewritten declaration: kept only within initialisers that stay put.
const declEdits = edits;
const inDecl = (e) => declEdits.find((d) => e.start >= d.start && e.end <= d.end);
const finalEdits = [...declEdits];
for (const e of refEdits) {
  const d = inDecl(e);
  if (!d) finalEdits.push(e);
  else if (d.initRefs.some((init) => e.start >= init.start && e.end <= init.end)) {
    // Rewrite inside the kept initialiser text: applied to the declaration's text below.
    d.inner = (d.inner ?? []).concat(e);
  }
}
for (const d of declEdits)
  if (d.inner) {
    // Re-render the assignments with their inner references rewritten.
    let text = d.text;
    for (const e of d.inner) text = text.split(src.slice(e.start, e.end)).join(e.text); // names are distinct identifiers
    d.text = text;
  }

let out = src;
for (const e of finalEdits.sort((a, b) => b.start - a.start))
  out = out.slice(0, e.start) + e.text + out.slice(e.end);
const fieldText = [...fields].map(([k, v]) => `  ${k}: ${v},`).join('\n') + '\n';
const opening = `const ${objectName} = {\n`;
const existing = out.indexOf(opening);
if (existing >= 0)
  out = out.slice(0, existing + opening.length) + fieldText + out.slice(existing + opening.length);
else {
  const first = program.body.find((s) => s.type !== 'ImportDeclaration');
  // `first.start` is still valid: every edit lies after the imports.
  out = out.slice(0, first.start) + opening + fieldText + '};\n' + out.slice(first.start);
}
writeFileSync(file, out);
console.log(
  `${fields.size} fields, ${refEdits.length} references, ${[...fields].filter(([, v]) => v === 'undefined').length} assigned in place`,
);
