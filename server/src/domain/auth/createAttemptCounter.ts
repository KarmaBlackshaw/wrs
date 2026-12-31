type TAttemptCounterOptions = { points: number; windowMs: number };

type TWindow = { held: number; timer: NodeJS.Timeout };

export const createAttemptCounter = ({ points, windowMs }: TAttemptCounterOptions) => {
  const windows = new Map<string, TWindow>();

  const openWindow = (key: string) => {
    const window = { held: 0, timer: setTimeout(() => windows.delete(key), windowMs).unref() };
    windows.set(key, window);

    return window;
  };

  return (key: string) => {
    const window = windows.get(key) ?? openWindow(key);

    if (window.held >= points) {
      return undefined;
    }

    window.held += 1;

    return () => {
      window.held -= 1;

      if (window.held === 0 && windows.get(key) === window) {
        clearTimeout(window.timer);
        windows.delete(key);
      }
    };
  };
};
