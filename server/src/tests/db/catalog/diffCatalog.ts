export const diffCatalog = ({ oracle, node }: { oracle: string[]; node: string[] }) => {
  const oracleLines = new Set(oracle);
  const nodeLines = new Set(node);
  const missing = oracle.filter((line) => !nodeLines.has(line)).map((line) => `- ${line}`);
  const added = node.filter((line) => !oracleLines.has(line)).map((line) => `+ ${line}`);

  return [...missing, ...added].sort();
};
