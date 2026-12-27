// Path globs, as written in a task's "Touches" and in the review gate's `humanPaths`.
// Supported: `*` (any characters inside one segment), `?` (one character) and `**` (any number of segments).
// Two tasks may run side by side only if no single path could match a glob from each, so the overlap test
// answers "could a common path exist?" and errs towards yes when it can't be sure.

const isPattern = (seg) => /[*?[{]/.test(seg);
const segRegex = (seg) =>
  new RegExp(
    '^' +
      seg
        .replace(/[.+^$()|\\]/g, '\\$&')
        .replace(/\*/g, '[^/]*')
        .replace(/\?/g, '[^/]') +
      '$',
  );
const literalHead = (seg) => seg.split(/[*?[{]/)[0];
const literalTail = (seg) => seg.split(/[*?\]}]/).pop();

function segsOverlap(x, y) {
  if (x === y) return true;
  const px = isPattern(x);
  const py = isPattern(y);
  if (!px && !py) return false;
  if (px && !py) return segRegex(x).test(y);
  if (!px && py) return segRegex(y).test(x);
  // Two patterns: a common name must start with both literal heads and end with both literal tails.
  const hx = literalHead(x);
  const hy = literalHead(y);
  const tx = literalTail(x);
  const ty = literalTail(y);
  return (hx.startsWith(hy) || hy.startsWith(hx)) && (tx.endsWith(ty) || ty.endsWith(tx));
}

// `**` matches zero or more whole segments wherever it sits: either it matches nothing (drop it) or it
// swallows the other side's next segment (drop that). Memoised, since `**` on both sides branches a lot.
function partsOverlap(a, b, i = 0, j = 0, seen = new Map()) {
  const key = `${i},${j}`;
  if (seen.has(key)) return seen.get(key);
  let r;
  if (i === a.length && j === b.length) r = true;
  else if (a[i] === '**' || b[j] === '**')
    r =
      (a[i] === '**' && partsOverlap(a, b, i + 1, j, seen)) ||
      (b[j] === '**' && partsOverlap(a, b, i, j + 1, seen)) ||
      (a[i] === '**' && j < b.length && partsOverlap(a, b, i, j + 1, seen)) ||
      (b[j] === '**' && i < a.length && partsOverlap(a, b, i + 1, j, seen));
  else if (i === a.length || j === b.length) r = false;
  else r = segsOverlap(a[i], b[j]) && partsOverlap(a, b, i + 1, j + 1, seen);
  seen.set(key, r);
  return r;
}

const parts = (glob) => glob.split('/').filter(Boolean);

/** Could some path match both globs? */
export const globsOverlap = (a, b) => partsOverlap(parts(a), parts(b));

/** Does a concrete file path match the glob? A path is a glob with no wildcards, so this is exact. */
export const matches = (glob, path) => globsOverlap(glob, path);
