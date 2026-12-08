// Light Lua check without a Lua runtime: strips strings and comments, then matches block
// openers (function, if, for, while, repeat) with end / until, and brackets.
export function luaProblems(source, name) {
  const problems = [];
  const code = String(source)
    .replace(/--\[(=*)\[[\s\S]*?\]\1\]/g, ' ')
    .replace(/--[^\n]*/g, ' ')
    .replace(/\[(=*)\[[\s\S]*?\]\1\]/g, '""')
    .replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, '""');
  if (/["']/.test(code.replace(/""/g, ''))) problems.push(`${name}: unterminated string`);
  let depth = 0;
  for (const [word] of code.matchAll(/\b(function|if|for|while|repeat|end|until)\b/g)) {
    if (['function', 'if', 'for', 'while', 'repeat'].includes(word)) depth++;
    else depth--;
    if (depth < 0) { problems.push(`${name}: "${word}" closes a block that was never opened`); depth = 0; }
  }
  if (depth) problems.push(`${name}: ${depth} block(s) left open`);
  for (const [open, close] of [['(', ')'], ['{', '}'], ['[', ']']]) {
    if (code.split(open).length !== code.split(close).length) problems.push(`${name}: unbalanced ${open}${close}`);
  }
  return problems;
}
