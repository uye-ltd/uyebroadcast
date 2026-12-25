import { useSyncExternalStore } from 'react';

const SECOND = 1000;

function subscribe(onTick: () => void): () => void {
  let timer: ReturnType<typeof setTimeout>;
  // Each tick is planned anew from the clock, so ticks stay on whole seconds.
  const plan = (): void => {
    timer = setTimeout(
      () => {
        onTick();
        plan();
      },
      SECOND - (Date.now() % SECOND),
    );
  };
  plan();
  return () => {
    clearTimeout(timer);
  };
}

const currentSecond = (): number => Math.floor(Date.now() / SECOND) * SECOND;

/** Current time in milliseconds, updated every second. */
export function useNow(): number {
  return useSyncExternalStore(subscribe, currentSecond);
}
