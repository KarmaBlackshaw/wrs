export const startTracked = <T>(run: () => Promise<T>) => {
  let isSettled = false;

  const settle = async () => {
    try {
      const value = await run();

      return value;
    } finally {
      isSettled = true;
    }
  };

  return { result: settle(), isSettled: () => isSettled };
};
