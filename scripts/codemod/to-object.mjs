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

const patternNames = (pattern, out = []) => {
  if (!pattern) return out;
  if (pattern.type === 'Identifier') out.push(pattern.name);
  else if (pattern.type === 'ObjectPattern')
    pattern.properties.forEach((property) =>
      patternNames(property.value ?? property.argument, out),
    );
  else if (pattern.type === 'ArrayPattern')
    pattern.elements.forEach((element) => patternNames(element, out));
  else if (pattern.type === 'AssignmentPattern') patternNames(pattern.left, out);
  else if (pattern.type === 'RestElement') patternNames(pattern.argument, out);
  return out;
};
const isFunction = (node) => /Function/.test(node.type);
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
const scopeNames = (node) => {
  const out = new Set();
  if (isFunction(node)) {
    node.params.forEach((param) => patternNames(param).forEach((x) => out.add(x)));
    if (node.type === 'FunctionExpression' && node.id) out.add(node.id.name);
    const hoist = (member) => {
      if (member !== node && isFunction(member)) {
        if (member.type === 'FunctionDeclaration' && member.id) out.add(member.id.name);
        return;
      }
      if (member.type === 'VariableDeclaration' && member.kind === 'var')
        member.declarations.forEach((declaration) =>
          patternNames(declaration.id).forEach((x) => out.add(x)),
        );
      children(member, hoist);
    };
    hoist(node.body);
  }
  const block = node.type === 'BlockStatement' || node.type === 'StaticBlock' ? node.body : null;
  if (block)
    for (const st of block) {
      if (st.type === 'VariableDeclaration' && st.kind !== 'var')
        st.declarations.forEach((declaration) =>
          patternNames(declaration.id).forEach((x) => out.add(x)),
        );
      if ((st.type === 'ClassDeclaration' || st.type === 'FunctionDeclaration') && st.id)
        out.add(st.id.name);
    }
  if (node.type === 'ForStatement' && node.init?.type === 'VariableDeclaration')
    node.init.declarations.forEach((declaration) =>
      patternNames(declaration.id).forEach((x) => out.add(x)),
    );
  if (
    (node.type === 'ForOfStatement' || node.type === 'ForInStatement') &&
    node.left.type === 'VariableDeclaration'
  )
    node.left.declarations.forEach((declaration) =>
      patternNames(declaration.id).forEach((x) => out.add(x)),
    );
  if (node.type === 'CatchClause') patternNames(node.param).forEach((x) => out.add(x));
  return out;
};
const SCOPES =
  /Function|BlockStatement|StaticBlock|ForStatement|ForOfStatement|ForInStatement|CatchClause/;

const isLiteral = (expression) =>
  !expression ||
  expression.type === 'Literal' ||
  (expression.type === 'UnaryExpression' && expression.argument.type === 'Literal') ||
  (expression.type === 'TemplateLiteral' && !expression.expressions.length) ||
  (expression.type === 'ArrayExpression' && !expression.elements.length) ||
  (expression.type === 'ObjectExpression' && !expression.properties.length) ||
  (expression.type === 'Identifier' &&
    (expression.name === 'undefined' || expression.name === 'Infinity'));

const edits = [];
const fields = new Map(); // name -> initial text in the object
// Declarations.
for (const statement of program.body) {
  if (statement.type !== 'VariableDeclaration') continue;
  const decl = statement.declarations.filter(
    (declaration) => declaration.id.type === 'Identifier' && moving.has(declaration.id.name),
  );
  if (!decl.length) continue;
  if (statement.kind !== 'let') throw Error(decl[0].id.name + ' is not a let');
  const keep = statement.declarations.filter((declaration) => !decl.includes(declaration));
  const parts = [];
  if (keep.length)
    parts.push(
      'let ' +
        keep.map((declarator) => src.slice(declarator.start, declarator.end)).join(',\n  ') +
        ';',
    );
  for (const declarator of decl) {
    if (isLiteral(declarator.init))
      fields.set(
        declarator.id.name,
        declarator.init ? src.slice(declarator.init.start, declarator.init.end) : 'undefined',
      );
    else {
      fields.set(declarator.id.name, 'undefined');
      parts.push(
        `${objectName}.${declarator.id.name} = ${src.slice(declarator.init.start, declarator.init.end)};`,
      );
    }
  }
  edits.push({
    start: statement.start,
    end: statement.end,
    text: parts.join('\n'),
    decl: true,
    initRefs: decl
      .filter((declarator) => !isLiteral(declarator.init))
      .map((declarator) => declarator.init),
  });
}
// References.
const refEdits = [];
const visit = (node, parent, key, stack) => {
  const pushed = SCOPES.test(node.type) ? [...stack, scopeNames(node)] : stack;
  const local = (name) => stack.some((scope) => scope.has(name));
  if (
    node.type === 'Property' &&
    node.shorthand &&
    node.value?.type === 'Identifier' &&
    moving.has(node.value.name) &&
    !local(node.value.name)
  ) {
    refEdits.push({
      start: node.start,
      end: node.end,
      text: `${node.key.name}: ${objectName}.${node.value.name}`,
    });
    return;
  }
  if (node.type === 'Identifier' && moving.has(node.name) && !local(node.name)) {
    const skip =
      (parent?.type === 'MemberExpression' && key === 'property' && !parent.computed) ||
      ((parent?.type === 'Property' ||
        parent?.type === 'MethodDefinition' ||
        parent?.type === 'PropertyDefinition') &&
        key === 'key' &&
        !parent.computed) ||
      (parent?.type === 'VariableDeclarator' && key === 'id');
    if (!skip)
      refEdits.push({ start: node.start, end: node.end, text: `${objectName}.${node.name}` });
    return;
  }
  children(node, (child, childKey) => visit(child, node, childKey, pushed));
};
visit(program, null, null, []);
// References inside a rewritten declaration: kept only within initialisers that stay put.
const declEdits = edits;
const inDecl = (edit) =>
  declEdits.find((declEdit) => edit.start >= declEdit.start && edit.end <= declEdit.end);
const finalEdits = [...declEdits];
for (const refEdit of refEdits) {
  const declaration = inDecl(refEdit);
  if (!declaration) finalEdits.push(refEdit);
  else if (
    declaration.initRefs.some((init) => refEdit.start >= init.start && refEdit.end <= init.end)
  ) {
    // Rewrite inside the kept initialiser text: applied to the declaration's text below.
    declaration.inner = (declaration.inner ?? []).concat(refEdit);
  }
}
for (const declEdit of declEdits)
  if (declEdit.inner) {
    // Re-render the assignments with their inner references rewritten.
    let text = declEdit.text;
    for (const edit of declEdit.inner)
      text = text.split(src.slice(edit.start, edit.end)).join(edit.text); // names are distinct identifiers
    declEdit.text = text;
  }

let out = src;
for (const edit of finalEdits.sort((first, second) => second.start - first.start))
  out = out.slice(0, edit.start) + edit.text + out.slice(edit.end);
const fieldText = [...fields].map(([key, value]) => `  ${key}: ${value},`).join('\n') + '\n';
const opening = `const ${objectName} = {\n`;
const existing = out.indexOf(opening);
if (existing >= 0)
  out = out.slice(0, existing + opening.length) + fieldText + out.slice(existing + opening.length);
else {
  const first = program.body.find((statement) => statement.type !== 'ImportDeclaration');
  // `first.start` is still valid: every edit lies after the imports.
  out = out.slice(0, first.start) + opening + fieldText + '};\n' + out.slice(first.start);
}
writeFileSync(file, out);
console.log(
  `${fields.size} fields, ${refEdits.length} references, ${[...fields].filter(([, value]) => value === 'undefined').length} assigned in place`,
);
