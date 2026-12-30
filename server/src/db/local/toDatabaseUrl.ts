export const toDatabaseUrl = ({ url, database }: { url: string; database: string }) => {
  const target = new URL(url);
  target.pathname = database;

  return target.href;
};
