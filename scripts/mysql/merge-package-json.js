/* eslint-disable no-console */
/**
 * Merges package.json during an upstream sync: takes upstream's file and re-applies
 * this fork's own changes (the MySQL scripts and @prisma/adapter-mariadb) on top.
 *
 *   node scripts/mysql/merge-package-json.js <base> <ours> <theirs> [out]
 *
 * <base> is the merge base, <ours> this fork's master and <theirs> upstream. Writes
 * the result to [out] (default: <ours>, as a git merge driver expects). Exits 1 when
 * upstream and the fork changed the same key differently, which needs a person.
 *
 * @prisma/adapter-mariadb is kept at the same version as upstream's
 * @prisma/adapter-pg, so Prisma bumps never leave the MySQL adapter behind.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const isObject = value => value && typeof value === 'object' && !Array.isArray(value);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Inserts `key` into `object` right after `after` (or at the end), keeping key order.
function insertAfter(object, after, key, value) {
  const entries = Object.entries(object).filter(([k]) => k !== key);
  const index = after === undefined ? -1 : entries.findIndex(([k]) => k === after);
  entries.splice(index < 0 ? entries.length : index + 1, 0, [key, value]);
  return Object.fromEntries(entries);
}

function merge(base = {}, ours = {}, theirs = {}, path, conflicts) {
  let result = { ...theirs };
  const oursKeys = Object.keys(ours);

  for (const [i, key] of oursKeys.entries()) {
    const at = path ? `${path}.${key}` : key;

    if (same(ours[key], base[key])) continue; // the fork did not change it

    if (!(key in theirs) && key in base) continue; // upstream removed it

    if (same(theirs[key], base[key]) || same(theirs[key], ours[key])) {
      // only the fork changed it (or both made the same change)
      result =
        key in theirs
          ? { ...result, [key]: ours[key] }
          : insertAfter(result, oursKeys[i - 1], key, ours[key]);
    } else if (isObject(ours[key]) && isObject(theirs[key])) {
      result[key] = merge(base[key], ours[key], theirs[key], at, conflicts);
    } else {
      conflicts.push(at);
    }
  }

  // keys the fork removed that upstream left alone
  for (const key of Object.keys(base)) {
    if (!(key in ours) && same(base[key], theirs[key])) delete result[key];
  }

  return result;
}

const [basePath, oursPath, theirsPath, outPath = oursPath] = process.argv.slice(2);

if (!theirsPath) {
  console.error('Usage: merge-package-json.js <base> <ours> <theirs> [out]');
  process.exit(2);
}

const read = path => JSON.parse(readFileSync(path, 'utf8'));
const conflicts = [];
const merged = merge(read(basePath), read(oursPath), read(theirsPath), '', conflicts);

if (merged.dependencies?.['@prisma/adapter-mariadb'] && merged.dependencies['@prisma/adapter-pg']) {
  merged.dependencies['@prisma/adapter-mariadb'] = merged.dependencies['@prisma/adapter-pg'];
}

if (conflicts.length) {
  console.error(`package.json: upstream and the fork both changed ${conflicts.join(', ')}.`);
  process.exit(1);
}

writeFileSync(outPath, `${JSON.stringify(merged, null, 2)}\n`);
console.log(`Merged package.json into ${outPath}.`);
