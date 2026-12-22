import NetInfo from '@react-native-community/netinfo';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { API_BASE_URL } from '../config/api';

export interface NetworkContextValue {
  isOnline: boolean;
  isOffline: boolean;
  isChecking: boolean;
  reconnectGeneration: number;
  validatedGpsGeneration: number | null;
  needsFreshGps: boolean;
  lastOfflineAt: number | null;
  checkConnection: () => Promise<boolean>;
  markGpsValidated: (generation: number) => void;
}

const NetworkContext = createContext<NetworkContextValue>({
  isOnline: true,
  isOffline: false,
  isChecking: false,
  reconnectGeneration: 0,
  validatedGpsGeneration: null,
  needsFreshGps: false,
  lastOfflineAt: null,
  checkConnection: async () => true,
  markGpsValidated: () => {},
});

export function NetworkProvider({ children }: { children: React.ReactNode }) {
  const initialOnline =
    typeof navigator !== 'undefined' && navigator.onLine === false ? false : true;
  const [isOnline, setIsOnline] = useState(initialOnline);
  const [isChecking, setIsChecking] = useState(false);
  const [reconnectGeneration, setReconnectGeneration] = useState(0);
  const [validatedGpsGeneration, setValidatedGpsGeneration] = useState<number | null>(null);
  const [lastOfflineAt, setLastOfflineAt] = useState<number | null>(null);
  const prevOnlineRef = useRef(initialOnline);
  const reconnectGenRef = useRef(0);

  const applyConnectivity = useCallback((nextOnline: boolean) => {
    const prev = prevOnlineRef.current;
    prevOnlineRef.current = nextOnline;
    setIsOnline(nextOnline);
    if (!nextOnline) {
      setLastOfflineAt(Date.now());
      setValidatedGpsGeneration(null);
    } else if (!prev && nextOnline) {
      setReconnectGeneration((g) => {
        const nextGen = g + 1;
        reconnectGenRef.current = nextGen;
        return nextGen;
      });
    }
  }, []);

  const markGpsValidated = useCallback((generation: number) => {
    if (!prevOnlineRef.current || generation !== reconnectGenRef.current) {
      return;
    }
    setValidatedGpsGeneration(generation);
  }, []);

  useEffect(() => {
    let active = true;
    const unsubscribeNetInfo = NetInfo.addEventListener((state) => {
      if (!active) return;
      if (state.isConnected === null || state.isConnected === undefined) return;
      const reachable = state.isInternetReachable !== false;
      applyConnectivity(Boolean(state.isConnected && reachable));
    });

    const onBrowserOnline = () => {
      if (active) applyConnectivity(true);
    };
    const onBrowserOffline = () => {
      if (active) applyConnectivity(false);
    };

    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('online', onBrowserOnline);
      window.addEventListener('offline', onBrowserOffline);
    }

    return () => {
      active = false;
      unsubscribeNetInfo();
      if (typeof window !== 'undefined' && window.removeEventListener) {
        window.removeEventListener('online', onBrowserOnline);
        window.removeEventListener('offline', onBrowserOffline);
      }
    };
  }, [applyConnectivity]);

  const checkConnection = useCallback(async (): Promise<boolean> => {
    setIsChecking(true);
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(`${API_BASE_URL}/health/live`, {
          method: 'GET',
          signal: controller.signal,
        });
        const ok = res.ok;
        applyConnectivity(ok);
        return ok;
      } finally {
        clearTimeout(timer);
      }
    } catch {
      applyConnectivity(false);
      return false;
    } finally {
      setIsChecking(false);
    }
  }, [applyConnectivity]);

  const needsFreshGps =
    reconnectGeneration > 0 && validatedGpsGeneration !== reconnectGeneration;

  const value = useMemo<NetworkContextValue>(
    () => ({
      isOnline,
      isOffline: !isOnline,
      isChecking,
      reconnectGeneration,
      validatedGpsGeneration,
      needsFreshGps,
      lastOfflineAt,
      checkConnection,
      markGpsValidated,
    }),
    [
      isOnline,
      isChecking,
      reconnectGeneration,
      validatedGpsGeneration,
      needsFreshGps,
      lastOfflineAt,
      checkConnection,
      markGpsValidated,
    ]
  );

  return (
    <NetworkContext.Provider value={value}>{children}</NetworkContext.Provider>
  );
}

export function useNetwork(): NetworkContextValue {
  return useContext(NetworkContext);
}
