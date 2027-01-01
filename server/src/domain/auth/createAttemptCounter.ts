type TAttemptCounterOptions = { points: number; windowMs?: number };

type TWindow = { held: number; timer: NodeJS.Timeout | undefined };

export const createAttemptCounter = ({ points, windowMs }: TAttemptCounterOptions) => {
  const windows = new Map<string, TWindow>();

  const startTimer = (key: string) => (windowMs == null ? undefined : setTimeout(() => windows.delete(key), windowMs).unref());

  const openWindow = (key: string) => {
    const window = { held: 0, timer: startTimer(key) };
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
