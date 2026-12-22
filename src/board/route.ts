import { useEffect, useState } from 'react';
import { roadKm, roadMinutes } from './geo';

/** Fahrstrecke über Azure Maps „Route Directions“, wie in der Besuchsbericht-App. Ohne Schlüssel oder bei Fehlern wird geschätzt. */
export interface Point { lat: number; lon: number }
export interface Route { path: [number, number][][]; km: number; minutes: number; legs: { km: number; minutes: number }[]; /** nur geschätzt, nicht über Straßen gerechnet */ estimated: boolean }

export function estimate(points: Point[]): Route {
  const legs = points.slice(1).map((p, i) => ({ km: roadKm(points[i], p), minutes: roadMinutes(points[i], p) }));
  return { legs, path: [points.map((p) => [p.lat, p.lon])], km: legs.reduce((s, l) => s + l.km, 0), minutes: legs.reduce((s, l) => s + l.minutes, 0), estimated: true };
}

async function drive(key: string, points: Point[], signal: AbortSignal): Promise<Route> {
  const res = await fetch(`https://atlas.microsoft.com/route/directions?api-version=2025-01-01&subscription-key=${encodeURIComponent(key)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/geo+json', 'Accept-Language': 'de-DE' }, signal,
    body: JSON.stringify({
      type: 'FeatureCollection',
      features: points.map((p, i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: { pointIndex: i, pointType: 'waypoint' } })),
      travelMode: 'driving', optimizeRoute: 'fastestWithTraffic', routeOutputOptions: ['routePath'],
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as { features?: { geometry: { type: string; coordinates: number[][][] }; properties: { distanceInMeters?: number; legs?: { distanceInMeters: number; durationInSeconds: number }[] } }[] };
  const line = data.features?.find((f) => f.geometry.type === 'MultiLineString');
  const legs = line?.properties.legs?.map((l) => ({ km: l.distanceInMeters / 1000, minutes: l.durationInSeconds / 60 }));
  if (!line || legs?.length !== points.length - 1) throw new Error('unvollständige Route');
  return {
    legs, km: legs.reduce((s, l) => s + l.km, 0), minutes: legs.reduce((s, l) => s + l.minutes, 0), estimated: false,
    path: line.geometry.coordinates.map((part) => part.map(([lon, lat]) => [lat, lon] as [number, number])),
  };
}

/** Rechnet die Strecke durch die Punkte. Bis die Antwort da ist, gilt die Schätzung. */
export function useRoute(points: Point[], key: string | undefined) {
  const id = points.map((p) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`).join(';');
  const [state, setState] = useState<{ id: string; route?: Route; failed?: boolean }>({ id: '' });
  useEffect(() => {
    const pts = id.split(';').filter(Boolean).map((p) => { const [lat, lon] = p.split(',').map(Number); return { lat, lon }; });
    if (!key || pts.length < 2) return;
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      drive(key, pts, ctl.signal).then((route) => setState({ id, route }), (e: Error) => { if (e.name !== 'AbortError') setState({ id, failed: true }); });
    }, 350);
    return () => { clearTimeout(timer); ctl.abort(); };
  }, [id, key]);
  const own = state.id === id ? state : undefined;
  const busy = !!key && points.length > 1 && !own;
  return { route: points.length < 2 ? undefined : own?.route ?? estimate(points), busy, failed: !!own?.failed };
}

/** Navigation in Google Maps: Start, bis zu neun Zwischenstopps, Ziel */
export function navigationUrl(points: Point[]) {
  if (!points.length) return undefined;
  const t = (p: Point) => `${p.lat.toFixed(6)},${p.lon.toFixed(6)}`;
  const q = new URLSearchParams({ api: '1', destination: t(points[points.length - 1]), travelmode: 'driving' });
  if (points.length > 1) q.set('origin', t(points[0]));
  const between = points.slice(1, -1).slice(0, 9);
  if (between.length) q.set('waypoints', between.map(t).join('|'));
  return `https://www.google.com/maps/dir/?${q}`;
}
