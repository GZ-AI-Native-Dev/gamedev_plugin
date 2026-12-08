function lines(text) {
  return text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
}

function range(start, count) {
  return count === 1 ? String(start + 1) : (start + Number(count > 0)) + ',' + count;
}

// One unified hunk with three lines of context on either side of the changed span.
export function unifiedDiff(file, before, after) {
  if (before === after) return '';
  const old = lines(before ?? '');
  const next = lines(after);
  let first = 0, oldEnd = old.length, nextEnd = next.length;
  while (first < oldEnd && first < nextEnd && old[first] === next[first]) first++;
  while (oldEnd > first && nextEnd > first && old[oldEnd - 1] === next[nextEnd - 1]) {
    oldEnd--;
    nextEnd--;
  }
  const start = Math.max(0, first - 3);
  const tail = Math.min(3, old.length - oldEnd);
  const row = (prefix, line) => prefix + line + (line.endsWith('\n') ? '' : '\n\\ No newline at end of file\n');
  return [
    '--- ' + (before === null ? '/dev/null' : 'a/' + file),
    '+++ b/' + file,
    '@@ -' + range(start, oldEnd + tail - start) + ' +' + range(start, nextEnd + tail - start) + ' @@',
  ].join('\n') + '\n' + [
    ...old.slice(start, first).map((line) => row(' ', line)),
    ...old.slice(first, oldEnd).map((line) => row('-', line)),
    ...next.slice(first, nextEnd).map((line) => row('+', line)),
    ...old.slice(oldEnd, oldEnd + tail).map((line) => row(' ', line)),
  ].join('');
}
