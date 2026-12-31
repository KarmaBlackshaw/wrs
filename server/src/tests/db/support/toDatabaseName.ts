export const toDatabaseName = (url: string) => new URL(url).pathname.slice(1);
