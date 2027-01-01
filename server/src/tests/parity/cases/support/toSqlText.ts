export const toSqlText = (value?: string) => (value === undefined ? "null" : `'${value.replaceAll("'", "''")}'`);
