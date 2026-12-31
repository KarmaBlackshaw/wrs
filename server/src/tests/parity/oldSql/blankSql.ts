const TOKEN_PATTERN = /--[^\n]*|\/\*[\s\S]*?\*\/|(?<![\w$])[eE]'(?:[^'\\]|\\[\s\S]|'')*'|'(?:[^']|'')*'|(\$(?:[A-Za-z_]\w*)?\$)[\s\S]*?\1|"(?:[^"]|"")*"/g;
const OBJECT_CAST_PATTERN = /^\s*::\s*reg/i;

const toBlank = (token: string) => token.replace(/[^\n]/g, " ");

const isComment = (token: string) => token.startsWith("--") || token.startsWith("/*");

export const blankSql = (text: string) => {
  const literals: string[] = [];

  const withLiterals = text.replace(TOKEN_PATTERN, (token) => (isComment(token) ? toBlank(token) : token));

  const code = text.replace(TOKEN_PATTERN, (token: string, _tag: string | undefined, offset: number) => {
    if (token.startsWith('"')) {
      return token;
    }

    if (isComment(token)) {
      return toBlank(token);
    }

    literals.push(token);
    const rest = text.slice(offset + token.length, offset + token.length + 20);

    return OBJECT_CAST_PATTERN.test(rest) ? token : toBlank(token);
  });

  return { code, withLiterals, literals };
};
