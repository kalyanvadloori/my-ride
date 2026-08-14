import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import maplibregl, { type Map as MapLibreMap } from 'maplibre-gl';
import { Box } from '@mui/material';
import type { LatLng } from '@my-ride/shared';
import 'maplibre-gl/dist/maplibre-gl.css';

import { DEFAULT_CENTER } from '@/lib/geolocation';

const MAP_STYLE =
  import.meta.env.VITE_MAP_STYLE ??
  'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';

const MapContext = createContext<MapLibreMap | null>(null);

/** Children render only once the style has loaded — layers added earlier get dropped. */
export function useMap(): MapLibreMap | null {
  return useContext(MapContext);
}

interface MapCanvasProps {
  center?: LatLng;
  zoom?: number;
  children?: ReactNode;
  /** Space reserved at the bottom for the sheet, so fitBounds doesn't hide pins behind it. */
  bottomPadding?: number;
  onMapClick?: (at: LatLng) => void;
}

export function MapCanvas({
  center = DEFAULT_CENTER,
  zoom = 14,
  children,
  bottomPadding = 0,
  onMapClick,
}: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [ready, setReady] = useState(false);

  // Keep the latest handler without re-registering the listener every render.
  const clickHandler = useRef(onMapClick);
  clickHandler.current = onMapClick;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: MAP_STYLE,
      center: [center.lng, center.lat],
      zoom,
      attributionControl: { compact: true },
      // The sheet covers the bottom half; rotation would only disorient.
      pitchWithRotate: false,
      dragRotate: false,
    });
    map.touchZoomRotate.disableRotation();

    map.on('load', () => setReady(true));
    map.on('click', (e) => clickHandler.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng }));

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      setReady(false);
    };
    // Deliberately mount-once: recentering is handled by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Reserve room for the bottom sheet in every camera calculation. */
  useEffect(() => {
    mapRef.current?.setPadding({ top: 90, bottom: bottomPadding, left: 40, right: 40 });
  }, [bottomPadding, ready]);

  return (
    <Box
      sx={{
        position: 'absolute',
        inset: 0,
        '& .maplibregl-map': { width: '100%', height: '100%' },
        // Dim the basemap slightly so white UI text always wins the contrast fight.
        '&::after': {
          content: '""',
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background:
            'linear-gradient(180deg, rgba(5,7,10,0.55) 0%, rgba(5,7,10,0) 22%, rgba(5,7,10,0) 55%, rgba(5,7,10,0.35) 100%)',
        },
      }}
    >
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
      <MapContext.Provider value={ready ? mapRef.current : null}>{children}</MapContext.Provider>
    </Box>
  );
}
