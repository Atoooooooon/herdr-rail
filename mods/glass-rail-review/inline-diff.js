// Pairing follows the split view even in unified mode. Compute word differences
// only for visible lines, once per pair, independently of wrapping and theme.
const peers = new WeakMap();
const highlighted = new WeakMap();

export function linkChanges(left, right) {
  if (left && right && peers.get(left) === right) return;
  for (const [row, peer] of [[left, right], [right, left]]) {
    if (!row || peers.get(row) === peer) continue;
    if (peer) peers.set(row, peer); else peers.delete(row);
    highlighted.delete(row);
    delete row.wrapAt;
  }
}

const words = row => row.tokens.map(([text]) => text).join("").match(/"[\w.$-]+"|[\w$]+|[ \t]+|[^]/gu) ?? [];

// Strip shared ends before the LCS. Bound work on long, unrelated lines by
// highlighting the remaining middle as a single replacement.
function changes(a, b) {
  let start = 0, m = a.length, n = b.length;
  while (m && n && a[m - 1] === b[n - 1]) { m--; n--; }
  while (start < m && start < n && a[start] === b[start]) start++;
  const left = new Uint8Array(a.length), right = new Uint8Array(b.length);
  left.fill(1, start, m); right.fill(1, start, n);
  if (m <= start || n <= start || (m - start) * (n - start) > 4096) return [left, right];
  const stride = n - start + 1, lengths = new Uint16Array((m - start + 1) * stride);
  for (let i = start; i < m; i++) for (let j = start; j < n; j++) {
    const k = (i - start + 1) * stride + j - start + 1;
    lengths[k] = a[i] === b[j] ? lengths[k - stride - 1] + 1 : Math.max(lengths[k - stride], lengths[k - 1]);
  }
  while (m > start && n > start) {
    const k = (m - start) * stride + n - start;
    if (a[m - 1] === b[n - 1]) { left[--m] = 0; right[--n] = 0; }
    else if (lengths[k - stride] > lengths[k - 1]) m--;
    else n--;
  }
  return [left, right];
}

// Intersect changed words with the daemon's syntax colors without modifying
// the source tokens used for measuring and for subsequent reads.
function paint(row, parts, marks) {
  const out = [];
  let word = 0, remaining = parts[0]?.length;
  for (const [text, color] of row.tokens) {
    for (let i = 0; i < text.length;) {
      const size = Math.min(remaining, text.length - i), part = text.slice(i, i + size);
      const marked = Boolean(marks[word]), last = out.at(-1);
      if (last && last[1] === color && last[2] === marked) last[0] += part;
      else out.push([part, color, marked]);
      i += size; remaining -= size;
      if (!remaining) remaining = parts[++word]?.length;
    }
  }
  highlighted.set(row, out);
}

export function inlineTokens(row) {
  const peer = peers.get(row);
  if (!peer) return row.tokens;
  if (!highlighted.has(row)) {
    const left = row.kind === "-" ? row : peer, right = left === row ? peer : row;
    const a = words(left), b = words(right), [removed, added] = changes(a, b);
    paint(left, a, removed);
    paint(right, b, added);
  }
  return highlighted.get(row);
}
