function readQuery(args: { query?: unknown }) {
  const { query } = args;

  if (typeof query !== "object" || query == null) {
    return undefined;
  }

  return Object.entries(query);
}

function readFrom(args: { query?: unknown }) {
  return readQuery(args)?.find(([name]) => name === "from")?.[1];
}

export function hasQuery(expected: Record<string, string | number>) {
  return (args: { query?: unknown }) => {
    const entries = readQuery(args);

    if (entries == null) {
      return false;
    }

    return Object.entries(expected).every(([key, value]) => entries.some(([name, actual]) => name === key && actual === value));
  };
}

export function hasFrom(args: { query?: unknown }) {
  return readFrom(args) != null;
}

export function hasFromOn(date: string | undefined) {
  return (args: { query?: unknown }) => readFrom(args) === date;
}
