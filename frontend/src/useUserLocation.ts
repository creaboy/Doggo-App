import { useEffect, useState } from "react";
import { Platform } from "react-native";
import * as Location from "expo-location";

export type UserLoc = { lat: number; lng: number };

export async function requestUserLocation(): Promise<UserLoc | null> {
  try {
    if (Platform.OS === "web") {
      if (typeof navigator === "undefined" || !navigator.geolocation) return null;
      return await new Promise(resolve => navigator.geolocation.getCurrentPosition(
        p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }), () => resolve(null),
        { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 },
      ));
    }
    const permission = await Location.getForegroundPermissionsAsync();
    const allowed = permission.granted || (permission.canAskAgain && (await Location.requestForegroundPermissionsAsync()).granted);
    if (!allowed) return null;
    const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return { lat: position.coords.latitude, lng: position.coords.longitude };
  } catch {
    return null;
  }
}

export function approximateZone({ lat, lng }: UserLoc): UserLoc {
  return { lat: Math.round(lat * 20) / 20, lng: Math.round(lng * 20) / 20 };
}

export function useUserLocation(enabled: boolean) {
  const [loc, setLoc] = useState<UserLoc | null>(null);
  const [status, setStatus] = useState<"idle" | "requesting" | "granted" | "denied">("idle");

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setStatus("requesting");
    void requestUserLocation().then(value => {
      if (cancelled) return;
      setLoc(value);
      setStatus(value ? "granted" : "denied");
    });
    return () => { cancelled = true; };
  }, [enabled]);

  return { loc, status };
}

export function distanceKm(a: UserLoc, b: { lat: number; lng: number }) {
  const R = 6371;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}
