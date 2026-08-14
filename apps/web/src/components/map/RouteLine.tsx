import { useEffect } from 'react';
import maplibregl, { type GeoJSONSource } from 'maplibre-gl';
import type { Feature, LineString } from 'geojson';
import { decodePolyline, type LatLng } from '@my-ride/shared';

import { palette } from '@/theme/tokens';
import { useMap } from './MapCanvas';

const SOURCE_ID = 'route';
const CASING_ID = 'route-casing';
const LINE_ID = 'route-line';

interface RouteLineProps {
  /** OSRM polyline6 string. Empty renders nothing. */
  polyline: string;
  color?: string;
  /** Zoom the camera to the whole route once it appears. */
  fit?: boolean;
}

export function RouteLine({ polyline, color = palette.primary, fit = true }: RouteLineProps) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;

    const points: LatLng[] = polyline ? decodePolyline(polyline, 6) : [];
    const coordinates = points.map((p) => [p.lng, p.lat] as [number, number]);

    const geojson: Feature<LineString> = {
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates },
    };

    const existing = map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
    if (existing) {
      existing.setData(geojson);
    } else {
      map.addSource(SOURCE_ID, { type: 'geojson', data: geojson });
      // Two layers: a dark casing underneath makes the route readable over any
      // basemap colour, which a single stroke never manages.
      map.addLayer({
        id: CASING_ID,
        type: 'line',
        source: SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#05070A', 'line-width': 9, 'line-opacity': 0.9 },
      });
      map.addLayer({
        id: LINE_ID,
        type: 'line',
        source: SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': color, 'line-width': 5 },
      });
    }

    if (map.getLayer(LINE_ID)) map.setPaintProperty(LINE_ID, 'line-color', color);

    const first = coordinates[0];
    if (fit && first && coordinates.length > 1) {
      const bounds = coordinates.reduce(
        (acc, coord) => acc.extend(coord),
        new maplibregl.LngLatBounds(first, first),
      );
      map.fitBounds(bounds, { duration: 900, maxZoom: 16 });
    }

    return () => {
      if (!map.getStyle()) return;
      for (const id of [LINE_ID, CASING_ID]) {
        if (map.getLayer(id)) map.removeLayer(id);
      }
      if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID);
    };
  }, [map, polyline, color, fit]);

  return null;
}
