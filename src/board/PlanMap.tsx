import { useEffect, useMemo } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LayerGroup, LayersControl, MapContainer, Marker, Polyline, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet';

export interface Pin {
  id: string; lat: number; lon: number; color: string; title: string; sub?: string;
  /** Nummer in der Tour */
  label?: string; home?: boolean; /** noch nicht eingeplant */ open?: boolean; /** offene Serviceaktivität statt Arbeitsauftrag */ service?: boolean; muted?: boolean; focus?: boolean; onClick?: () => void;
}
export interface Line { id: string; path: [number, number][][]; color: string; dashed?: boolean }

const icon = (p: Pin, count: number) => L.divIcon({
  className: `pin-host${p.muted ? ' muted' : ''}${p.focus ? ' focus' : ''}`, iconSize: [30, 30], iconAnchor: p.home ? [15, 15] : [15, 34], popupAnchor: [0, -32], tooltipAnchor: [0, -30],
  html: p.home ? `<span class="pin-home" style="border-color:${p.color}"></span>` : `<span class="pin${p.open ? ' open' : ''}${p.service ? ' service' : ''}" style="background:${p.color}"><b>${p.label ?? (count > 1 ? count : '')}</b></span>`,
});

/** Azure Maps mit dem Schlüssel der Umgebung, sonst OpenStreetMap */
function Tiles({ mapKey }: { mapKey?: string }) {
  const azure = (set: string) => `https://atlas.microsoft.com/map/tile?${new URLSearchParams({ 'api-version': '2024-04-01', tilesetId: set, tileSize: '512', language: 'de-DE', view: 'Auto', 'subscription-key': mapKey! })}&zoom={z}&x={x}&y={y}`;
  if (!mapKey) return <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap-Mitwirkende" maxZoom={19} />;
  const big = { tileSize: 512, zoomOffset: -1, minZoom: 1, maxZoom: 19, attribution: `&copy; ${new Date().getFullYear()} Microsoft, &copy; TomTom` };
  return (
    <LayersControl position="bottomleft">
      <LayersControl.BaseLayer name="Karte" checked><TileLayer url={azure('microsoft.base.road')} {...big} /></LayersControl.BaseLayer>
      <LayersControl.BaseLayer name="Satellit"><LayerGroup><TileLayer url={azure('microsoft.imagery')} {...big} /><TileLayer url={azure('microsoft.base.labels.road')} {...big} /></LayerGroup></LayersControl.BaseLayer>
    </LayersControl>
  );
}

/** Passt den Ausschnitt nur an, wenn sich `fitKey` ändert, und misst die Karte neu, wenn sich ihre Fläche ändert. */
function Fit({ points, fitKey }: { points: [number, number][]; fitKey: string }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 1) map.setView(points[0], 12, { animate: false });
    else if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [50, 50], maxZoom: 14, animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, fitKey]);
  useEffect(() => {
    const ro = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    ro.observe(map.getContainer());
    return () => ro.disconnect();
  }, [map]);
  return null;
}

export function PlanMap({ pins, lines, fitKey, mapKey }: { pins: Pin[]; lines: Line[]; fitKey: string; mapKey?: string }) {
  // Mehrere Aufträge an derselben Adresse teilen sich eine Nadel
  const groups = useMemo(() => {
    const m = new Map<string, Pin[]>();
    for (const p of pins) { const k = p.home ? p.id : `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`; m.set(k, [...(m.get(k) ?? []), p]); }
    return [...m.entries()].map(([key, items]) => ({ key, items: items.sort((a, b) => Number(!!b.label) - Number(!!a.label) || Number(a.label) - Number(b.label)) }));
  }, [pins]);
  return (
    <MapContainer center={[51.2, 10.2]} zoom={6} className="map">
      <Tiles key={mapKey ? 'azure' : 'osm'} mapKey={mapKey} />
      <Fit points={pins.filter((p) => !p.muted).map((p) => [p.lat, p.lon])} fitKey={fitKey} />
      {lines.map((l) => <Polyline key={`${l.id}-bg`} positions={l.path} pathOptions={{ color: '#fff', weight: l.dashed ? 5 : 8, opacity: 0.85 }} interactive={false} />)}
      {lines.map((l) => <Polyline key={l.id} positions={l.path} pathOptions={{ color: l.color, weight: l.dashed ? 3 : 5, dashArray: l.dashed ? '7 8' : undefined }} interactive={false} />)}
      {groups.map(({ key, items }) => <Spot key={key} items={items} />)}
    </MapContainer>
  );
}

function Spot({ items }: { items: Pin[] }) {
  const map = useMap();
  const [top] = items;
  const all = { ...top, muted: items.every((p) => p.muted), focus: items.some((p) => p.focus) };
  const single = items.length === 1;
  return (
    <Marker position={[top.lat, top.lon]} icon={icon(all, items.length)} alt={items.map((p) => p.title).join(', ')} zIndexOffset={top.label ? 1000 : top.home ? 500 : 0} interactive={!single || !!top.onClick || top.home}
      eventHandlers={single && top.onClick ? { click: () => top.onClick!() } : {}}>
      <Tooltip direction="top">{single ? <><strong>{top.title}</strong>{top.sub && <><br />{top.sub}</>}</> : `${items.length} Aufträge an diesem Ort`}</Tooltip>
      {!single && <Popup><ul className="spot">{items.map((p) => <li key={p.id}><button onClick={() => { map.closePopup(); p.onClick?.(); }}><strong>{p.label && `${p.label}. `}{p.title}</strong><small>{p.sub}</small></button></li>)}</ul></Popup>}
    </Marker>
  );
}
