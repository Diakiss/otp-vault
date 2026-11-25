import { useEffect, useState } from 'preact/hooks';

/** Heure courante, actualisée au début de chaque seconde : tous les comptes à rebours changent en même temps. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer = setTimeout(tick, 1000 - (Date.now() % 1000));
    function tick(): void {
      const current = Date.now();
      setNow(current);
      timer = setTimeout(tick, 1000 - (current % 1000));
    }
    return () => {
      clearTimeout(timer);
    };
  }, []);
  return now;
}
