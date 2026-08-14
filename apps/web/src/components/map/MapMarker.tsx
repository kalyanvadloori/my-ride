import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import maplibregl, { type Marker } from 'maplibre-gl';
import type { LatLng } from '@my-ride/shared';

import { useMap } from './MapCanvas';

interface MapMarkerProps {
  at: LatLng;
  children: ReactNode;
  /** Rotation in degrees; the marker keeps its rotation as the map moves. */
  rotation?: number;
  /** Higher sits on top. Driver > pins > everything else. */
  zIndex?: number;
  /** Smoothly glide to a new position instead of snapping. */
  animate?: boolean;
  anchor?: maplibregl.PositionAnchor;
}

const GLIDE_MS = 1_000;

/**
 * Renders arbitrary React into a MapLibre marker via a portal — so markers are
 * real components (MUI, motion, state) rather than stringified HTML.
 */
export function MapMarker({
  at,
  children,
  rotation = 0,
  zIndex = 1,
  animate = false,
  anchor = 'center',
}: MapMarkerProps) {
  const map = useMap();
  const element = useMemo(() => {
    const el = document.createElement('div');
    el.style.willChange = 'transform';
    return el;
  }, []);
  const markerRef = useRef<Marker | null>(null);
  const frameRef = useRef<number>();

  useEffect(() => {
    if (!map) return;
    element.style.zIndex = String(zIndex);

    const marker = new maplibregl.Marker({ element, anchor, rotationAlignment: 'map' })
      .setLngLat([at.lng, at.lat])
      .addTo(map);
    markerRef.current = marker;

    return () => {
      marker.remove();
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, element]);

  /**
   * GPS lands every ~4s. Snapping the marker each time looks like teleporting, so
   * interpolate across the gap — this is most of what makes tracking feel "live".
   */
  useEffect(() => {
    const marker = markerRef.current;
    if (!marker) return;

    if (!animate) {
      marker.setLngLat([at.lng, at.lat]);
      return;
    }

    const from = marker.getLngLat();
    const start = performance.now();
    if (frameRef.current) cancelAnimationFrame(frameRef.current);

    const step = (now: number) => {
      const t = Math.min(1, (now - start) / GLIDE_MS);
      // easeOutQuad: quick off the mark, settles gently.
      const eased = 1 - (1 - t) * (1 - t);
      marker.setLngLat([
        from.lng + (at.lng - from.lng) * eased,
        from.lat + (at.lat - from.lat) * eased,
      ]);
      if (t < 1) frameRef.current = requestAnimationFrame(step);
    };
    frameRef.current = requestAnimationFrame(step);

    return () => {
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
    };
  }, [at.lat, at.lng, animate]);

  useEffect(() => {
    markerRef.current?.setRotation(rotation);
  }, [rotation]);

  return createPortal(children, element);
}
