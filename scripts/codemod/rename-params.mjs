// Codemod: renames function parameters to speaking names, scope-aware.
//   node rename-params.mjs [--when name,name] old=new [old=new ...] -- file [file ...]
// Only functions whose parameters include every `--when` name are touched (so that `p` is
// renamed `player` only where `r` is a room). A reference is renamed when it resolves to the
// parameter (an inner declaration of the same name shadows it). A function where the new name
// is already used is skipped and reported. Shorthand properties `{ p }` become `{ p: player }`.
import { readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'rolldown/experimental';

const args = process.argv.slice(2);
const sep = args.indexOf('--');
const opts = args.slice(0, sep),
  files = args.slice(sep + 1);
let when = [];
const renames = new Map();
for (let optIndex = 0; optIndex < opts.length; optIndex++) {
  if (opts[optIndex] === '--when') when = opts[++optIndex].split(',');
  else {
    const [from, to] = opts[optIndex].split('=');
    renames.set(from, to);
  }
}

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
  else if (pattern.type === 'TSParameterProperty') patternNames(pattern.parameter, out);
  return out;
};
const isFunction = (node) => /Function/.test(node.type);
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
    if (node.body) hoist(node.body);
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

let total = 0;
for (const file of files) {
  const src = readFileSync(file, 'utf8');
  const { program, errors } = await parse(file, src);
  if (errors.length) throw Error(file + ': ' + errors[0].message);
  const edits = new Map(); // start -> [end, text]
  const skipped = [];
  // Every name used anywhere in a function (declared or referenced): a new name must be free.
  const namesIn = (fn) => {
    const used = new Set();
    const visit = (node, parent, key) => {
      if (node.type === 'Identifier') {
        const member =
          parent?.type === 'MemberExpression' && key === 'property' && !parent.computed;
        const keyName =
          (parent?.type === 'Property' || parent?.type === 'MethodDefinition') &&
          key === 'key' &&
          !parent.computed &&
          !parent.shorthand;
        if (!member && !keyName) used.add(node.name);
      }
      children(node, (child, childKey) => visit(child, node, childKey));
    };
    visit(fn, null, null);
    return used;
  };
  const handle = (fn) => {
    const params = new Set(fn.params.flatMap((param) => patternNames(param)));
    if (!when.every((required) => params.has(required))) return;
    const targets = [...renames].filter(([from]) => params.has(from));
    if (!targets.length) return;
    const used = namesIn(fn);
    const clash = targets.filter(([, to]) => used.has(to));
    if (clash.length) {
      skipped.push(
        `${src.slice(0, fn.start).split('\n').length}: ${clash.map(([, to]) => to).join(', ')} already used`,
      );
      return;
    }
    const map = new Map(targets);
    // Walk the function with scopes; the function's own scope is the parameters' scope.
    const visit = (node, parent, key, stack, own) => {
      const pushed = SCOPES.test(node.type) ? [...stack, scopeNames(node)] : stack;
      const shadowed = (name) => stack.slice(own + 1).some((scope) => scope.has(name));
      if (
        node.type === 'Property' &&
        node.shorthand &&
        node.value?.type === 'Identifier' &&
        map.has(node.value.name) &&
        !shadowed(node.value.name)
      ) {
        edits.set(node.start, [node.end, `${node.key.name}: ${map.get(node.value.name)}`]);
        return;
      }
      if (node.type === 'Identifier' && map.has(node.name)) {
        const member =
          parent?.type === 'MemberExpression' && key === 'property' && !parent.computed;
        const keyName =
          (parent?.type === 'Property' || parent?.type === 'MethodDefinition') &&
          key === 'key' &&
          !parent.computed;
        // Only the name: a typed parameter's node also spans its annotation.
        if (!member && !keyName && !shadowed(node.name))
          edits.set(node.start, [node.start + node.name.length, map.get(node.name)]);
        return;
      }
      // Type annotations of the parameter stay attached to the renamed identifier's text.
      children(node, (child, childKey) => visit(child, node, childKey, pushed, own));
    };
    // Stack index 0 is the function scope itself (parameters + its hoisted declarations).
    visit(fn, null, null, [], 0);
  };
  const walk = (node) => {
    if (isFunction(node)) handle(node);
    children(node, walk);
  };
  walk(program);
  let out = src;
  for (const [start, [end, text]] of [...edits].sort((first, second) => second[0] - first[0]))
    out = out.slice(0, start) + text + out.slice(end);
  writeFileSync(file, out);
  total += edits.size;
  console.log(
    `${file}: ${edits.size} renamed${skipped.length ? `; skipped ${skipped.join('; ')}` : ''}`,
  );
}
console.log('total', total);
