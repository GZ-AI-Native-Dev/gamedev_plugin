// Light C# check without a compiler: strings and comments stripped, then braces and parens.
export function csharpProblems(source, name, { maxVersion = 99 } = {}) {
  const problems = [];
  const code = String(source)
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/@"(?:""|[^"])*"/g, '""')
    .replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])'/g, '""');
  for (const [open, close] of [['{', '}'], ['(', ')'], ['[', ']']]) {
    if (code.split(open).length !== code.split(close).length) problems.push(`${name}: unbalanced ${open}${close}`);
  }
  if (!/\bnamespace\s+[\w.]+/.test(code)) problems.push(`${name}: no namespace`);
  if (maxVersion < 6) {
    if (/\)\s*=>\s*[^{]/.test(code) && /\b(public|private|protected)\b[^;{]*\)\s*=>/.test(code)) problems.push(`${name}: expression-bodied members need C# 6`);
    if (/\$"/.test(String(source))) problems.push(`${name}: interpolated strings need C# 6`);
    if (/\?\./.test(code)) problems.push(`${name}: ?. needs C# 6`);
  }
  return problems;
}
