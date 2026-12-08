// Read the source ranges for the requested values in already parsed JSON text.
export function replaceFields(text, changes) {
  const tokens = text.matchAll(/"(?:[^"\\]|\\[\s\S])*"|[^\s"{}\[\],:]+|[{}\[\],:]/g);
  let token = tokens.next().value;
  const advance = () => {
    const previous = token;
    token = tokens.next().value;
    return previous;
  };
  const targets = new Map(changes.map(({ path, value }) => [JSON.stringify(path), value]));
  const edits = [];
  function visit(path) {
    const start = token.index;
    const head = advance()[0];
    let end = start + head.length;
    if (head === '{' || head === '[') {
      const close = head === '{' ? '}' : ']';
      let index = 0;
      while (token[0] !== close) {
        const key = head === '{' ? JSON.parse(advance()[0]) : index++;
        if (head === '{') advance();
        visit([...path, key]);
        if (token[0] === ',') advance();
      }
      end = advance().index + 1;
    }
    const key = JSON.stringify(path);
    if (targets.has(key)) {
      const value = targets.get(key);
      const lineStart = text.lastIndexOf('\n', start - 1) + 1;
      const indent = text.slice(lineStart, start).match(/^\s*/)[0];
      const unit = Array.isArray(value) && text.slice(start, end).includes('\n') ? '  ' : '';
      const replacement = JSON.stringify(value, null, unit).replaceAll('\n', '\n' + indent);
      edits.push({ start, end, replacement });
    }
  }
  visit([]);
  for (const { start, end, replacement } of edits.sort((a, b) => b.start - a.start)) {
    text = text.slice(0, start) + replacement + text.slice(end);
  }
  return text;
}
