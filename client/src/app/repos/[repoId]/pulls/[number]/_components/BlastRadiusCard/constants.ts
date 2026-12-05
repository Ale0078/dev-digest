/* Graph geometry only. Caller/depth limits come from the API response (`limits`). */
export const GRAPH_GEOMETRY = {
  colX: [16, 276, 536] as const,
  nodeW: 224,
  nodeH: 28,
  gapY: 10,
  padY: 14,
  padX: 16,
};
export type GraphGeometry = typeof GRAPH_GEOMETRY;
