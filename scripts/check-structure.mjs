// Checks the layout rules of docs/code-structure.md, « Mécaniques et éléments »: in
// src/mechanics/ and src/elements/, each file names its ECS role by its suffix, a mechanic
// never imports an element, an element never imports another element nor the catalog that
// assembles it, and a data-only role never imports a behaviour. Everywhere in src/, shared code never imports a client/ folder.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const ROLES = [
  '.components.ts',
  '.system.ts',
  '.rules.ts',
  '.recipe.ts',
  '.commands.ts',
  '.input.ts',
  '.view.ts',
  '.hud.ts',
  '.ui.ts',
  '.data.ts',
  '.physics.ts',
  '.entities.ts',
  '.frame.ts',
  '.sound.ts',
  '.worker.ts',
  '.test.mjs',
];
// Roles that hold data or pure calculations, and the behaviours they must not import.
const DATA_ROLES = ['.components.ts', '.rules.ts', '.recipe.ts', '.data.ts'];
const BEHAVIOUR_ROLES = [
  '.system.ts',
  '.commands.ts',
  '.input.ts',
  '.view.ts',
  '.hud.ts',
  '.ui.ts',
  '.physics.ts',
  '.entities.ts',
  '.frame.ts',
  '.sound.ts',
  '.worker.ts',
];

async function walk(directory) {
  const found = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const name = path.join(directory, entry.name);
    if (entry.isDirectory()) found.push(...(await walk(name)));
    else found.push(name);
  }
  return found;
}

const roleOf = (file) => ROLES.find((role) => file.endsWith(role));
const inside = (file, folder) =>
  file
    .split(path.sep)
    .join('/')
    .startsWith(folder + '/');
const isClient = (file) => file.split(path.sep).includes('client');
/** The element folder a file belongs to (`src/elements/<category>/<element>`), if any. */
function elementOf(file) {
  const parts = file.split(path.sep);
  return parts[0] === 'src' && parts[1] === 'elements' && parts.length > 4
    ? parts.slice(0, 4).join('/')
    : null;
}

const sources = (await walk('src')).filter((file) => /\.(ts|mjs|js)$/.test(file));
const problems = [];
for (const file of sources) {
  const text = await readFile(file, 'utf8');
  const imports = [
    ...text.matchAll(/(?:^|\n)\s*(?:import|export)[^'"`;]*?from\s*['"](\.[^'"]+)['"]/g),
    ...text.matchAll(/\bimport\(\s*['"](\.[^'"]+)['"]\s*\)/g),
  ]
    .map((match) => path.join(path.dirname(file), match[1]))
    .filter((target) => target.startsWith('src' + path.sep));
  const structured = inside(file, 'src/mechanics') || inside(file, 'src/elements');
  const role = roleOf(file);
  if (structured && !role) problems.push(`${file}: no role suffix (${ROLES.join(' ')})`);
  for (const target of imports) {
    if (!isClient(file) && isClient(target) && !file.endsWith('.test.mjs'))
      problems.push(`${file}: shared code imports ${target}`);
    if (!structured) continue;
    if (
      inside(file, 'src/mechanics') &&
      inside(target, 'src/elements') &&
      !file.endsWith('.test.mjs')
    )
      problems.push(`${file}: a mechanic imports the element ${target}`);
    const element = elementOf(file),
      targetElement = elementOf(target);
    if (element && inside(target, 'src/catalog') && !file.endsWith('.test.mjs'))
      problems.push(`${file}: an element imports the catalog, ${target}`);
    if (element && targetElement && element !== targetElement)
      problems.push(`${file}: an element imports another element, ${target}`);
    // A recipe hands the mechanics what only its element has (a vehicle's chassis): it may name
    // its own element's behaviour, never a mechanic's.
    const ownBehaviour = role === '.recipe.ts' && element && element === targetElement;
    if (DATA_ROLES.includes(role) && BEHAVIOUR_ROLES.includes(roleOf(target)) && !ownBehaviour)
      problems.push(`${file}: a ${role} file imports the behaviour ${target}`);
  }
}
if (problems.length) {
  console.error('Code layout (docs/code-structure.md):\n' + problems.join('\n'));
  process.exitCode = 1;
} else console.log('Code layout: role suffixes and imports follow docs/code-structure.md.');
