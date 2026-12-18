const memoryFallback = new Map<string, string>();

export class PlatformAdapter {
  async loadJson<T>(key: string, fallback: T): Promise<T> {
    const pfStorage = window.pillowfort?.storage;
    if (pfStorage) {
      try {
        const result = await Promise.race([
          pfStorage.get<T>(key, fallback),
          new Promise<T>((resolve) => setTimeout(() => resolve(fallback), 800)),
        ]);
        return result ?? fallback;
      } catch {
        return fallback;
      }
    }

    try {
      const raw = window.localStorage.getItem(key);
      if (raw !== null) {
        return JSON.parse(raw) as T;
      }
    } catch {
      const mem = memoryFallback.get(key);
      if (mem !== undefined) {
        try {
          return JSON.parse(mem) as T;
        } catch {
          return fallback;
        }
      }
    }
    return fallback;
  }

  async saveJson<T>(key: string, value: T): Promise<void> {
    const pfStorage = window.pillowfort?.storage;
    if (pfStorage) {
      try {
        await pfStorage.set(key, value);
        return;
      } catch {
        // Fall through to local/memory fallback
      }
    }

    const serialized = JSON.stringify(value);
    try {
      window.localStorage.setItem(key, serialized);
    } catch {
      memoryFallback.set(key, serialized);
    }
  }

  setTouchControls(controls: Record<string, unknown> | null): void {
    try {
      window.pillowfort?.gamepad?.setControls(controls);
    } catch {
      // Ignore outside platform host
    }
  }

  isTouchDevice(): boolean {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia?.('(pointer: coarse)').matches ||
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0
    );
  }
}
