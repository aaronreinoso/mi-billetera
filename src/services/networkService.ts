import { AppState, Platform, type AppStateStatus } from 'react-native';

type NetworkListener = (online: boolean) => void;

let currentOnline = true;
const listeners = new Set<NetworkListener>();
let initialized = false;

function notify(nextOnline: boolean) {
  if (currentOnline === nextOnline) {
    return;
  }
  currentOnline = nextOnline;
  listeners.forEach((listener) => {
    try {
      listener(currentOnline);
    } catch {
      // Ignore listener errors
    }
  });
}

export function reportNetworkStatus(online: boolean): void {
  notify(online);
}

export function isCurrentlyOnline(): boolean {
  return currentOnline;
}

export function isNetworkError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /network request failed|failed to fetch|networkerror|load failed|timed out|offline/i.test(
    message,
  );
}

export function initNetworkMonitoring(onReconnect?: () => void): () => void {
  if (!initialized) {
    initialized = true;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      currentOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
      window.addEventListener('online', () => notify(true));
      window.addEventListener('offline', () => notify(false));
    }
  }

  const appStateSub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
    if (nextState === 'active' && onReconnect) {
      onReconnect();
    }
  });

  const listener: NetworkListener = (online) => {
    if (online && onReconnect) {
      onReconnect();
    }
  };
  listeners.add(listener);

  return () => {
    appStateSub.remove();
    listeners.delete(listener);
  };
}

export function subscribeToNetworkStatus(listener: NetworkListener): () => void {
  listeners.add(listener);
  listener(currentOnline);
  return () => {
    listeners.delete(listener);
  };
}
