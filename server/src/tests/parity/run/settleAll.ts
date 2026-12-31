export const settleAll = async <T>(promises: readonly Promise<T>[]): Promise<T[]> => {
  const settled = await Promise.allSettled(promises);

  return settled.map((result) => {
    if (result.status === "rejected") {
      throw result.reason;
    }

    return result.value;
  });
};
