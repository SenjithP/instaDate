import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { AppState, Platform } from 'react-native';
import { isApproximatePermission, type LocationGateReason } from '../utils/locationGate';

// Explore is private. Observe permission and service state without starting live discovery.
export function useExploreLocationGuard() {
  useFocusEffect(useCallback(() => {
    let active = true;
    let checking = false;
    let permission: PermissionStatus | undefined;

    function leave(reason: LocationGateReason) {
      if (!active) return;
      active = false;
      router.replace(`/location-unavailable?reason=${reason}&target=explore` as never);
    }

    async function check() {
      if (!active || checking || AppState.currentState === 'background') return;
      checking = true;
      try {
        const fg = await Location.getForegroundPermissionsAsync();
        if (fg.status !== 'granted') return leave('denied');
        if (isApproximatePermission(fg)) return leave('approximate');
        if (!(await Location.hasServicesEnabledAsync())) leave('disabled');
      } catch {
        leave('unavailable');
      } finally {
        checking = false;
      }
    }

    function permissionChanged() {
      if (permission?.state !== 'granted') leave('denied');
    }

    if (Platform.OS === 'web' && navigator.permissions?.query) {
      void navigator.permissions.query({ name: 'geolocation' }).then(status => {
        if (!active) return;
        permission = status;
        status.addEventListener('change', permissionChanged);
        permissionChanged();
      }).catch(() => void check());
    }
    void check();
    const timer = setInterval(check, 2000);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void check();
    });
    return () => {
      active = false;
      clearInterval(timer);
      permission?.removeEventListener('change', permissionChanged);
      subscription.remove();
    };
  }, []));
}
