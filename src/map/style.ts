import type { StyleSpecification, LayerSpecification, ExpressionSpecification } from 'maplibre-gl';

export const COLORS = {
  bg: '#090B10',
  minor: '#55627A',
  mid: '#6B7A96',
  major: '#8290AD',
  route: '#00E5FF',
  routeCasing: '#003F4A',
} as const;

const cls = (...c: string[]): ExpressionSpecification => ['in', ['get', 'class'], ['literal', c]];
const width = (z1: number, z2: number, z3: number): ExpressionSpecification =>
  ['interpolate', ['exponential', 1.4], ['zoom'], 8, z1, 13, z2, 18, z3];

/** Gaya roads-only. Skema OpenMapTiles: lapisan "transportation", medan "class".
 *  Label jalan sengaja ditinggalkan — memerlukan fail glyph (SDF) yang dibundel offline. */
export function buildStyle(sourceUrl: string | null): StyleSpecification {
  const layers: LayerSpecification[] = [
    { id: 'bg', type: 'background', paint: { 'background-color': COLORS.bg } },
  ];
  if (sourceUrl) {
    const base = { source: 'roads', 'source-layer': 'transportation' } as const;
    const line = { 'line-cap': 'round', 'line-join': 'round' } as const;
    layers.push(
      {
        id: 'roads-minor', type: 'line', ...base, minzoom: 11,
        filter: cls('tertiary', 'minor', 'service', 'residential', 'unclassified'),
        layout: line, paint: { 'line-color': COLORS.minor, 'line-width': width(0.3, 1.6, 8) },
      },
      {
        id: 'roads-mid', type: 'line', ...base, minzoom: 7,
        filter: cls('primary', 'secondary'),
        layout: line, paint: { 'line-color': COLORS.mid, 'line-width': width(0.7, 2.4, 12) },
      },
      {
        id: 'roads-major', type: 'line', ...base,
        filter: cls('motorway', 'trunk'),
        layout: line, paint: { 'line-color': COLORS.major, 'line-width': width(1.1, 3.2, 16) },
      },
    );
  }
  layers.push(
    {
      id: 'route-casing', type: 'line', source: 'route',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': COLORS.routeCasing, 'line-width': width(4, 9, 26) },
    },
    {
      id: 'route-line', type: 'line', source: 'route',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': COLORS.route, 'line-width': width(2, 5, 16) },
    },
  );

  return {
    version: 8,
    sources: {
      ...(sourceUrl
        ? { roads: { type: 'vector' as const, url: sourceUrl, attribution: '© OpenMapTiles © OpenStreetMap contributors' } }
        : {}),
      route: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    },
    layers,
  };
}
