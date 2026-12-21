import { distanceKm } from "./delivery-pricing.js";

/** Stops closer than this to a group's first stop join that group. Walking or a short ride between them. */
export const GROUP_RADIUS_KM = 1.5;

export type Point = { latitude: number; longitude: number };

export type RouteStopInput = Point | null;

export type PlannedStop = {
  /** Index of the stop in the input list. */
  index: number;
  /** 1-based order to visit: nearest-first from the store, then stops without a location. */
  sequence: number;
  /** Letter of the group of nearby stops. Null when the stop has no location. */
  groupLabel: string | null;
};

const groupLetter = (group: number) => (group < 26 ? String.fromCharCode(65 + group) : String(group + 1));

/**
 * Groups nearby stops and orders them for a delivery boy. No paid routing service: straight-line distance only.
 * Groups: a stop joins the first group whose first stop is within GROUP_RADIUS_KM, else starts a new one.
 * Order: nearest-first from the store (or from the first located stop when the store has no location).
 */
export function planRouteStops(stops: RouteStopInput[], pickup: Point | null): PlannedStop[] {
  const anchors: Point[] = [];
  const groupOf = stops.map((stop) => {
    if (!stop) return null;
    const existing = anchors.findIndex((anchor) => distanceKm(anchor, stop) <= GROUP_RADIUS_KM);
    if (existing >= 0) return existing;
    anchors.push(stop);
    return anchors.length - 1;
  });

  const located = stops.map((stop, index) => ({ stop, index })).filter((item): item is { stop: Point; index: number } => item.stop !== null);
  const remaining = [...located];
  const ordered: number[] = [];
  let current: Point | null = pickup ?? remaining[0]?.stop ?? null;
  while (remaining.length && current) {
    let nearest = 0;
    for (let i = 1; i < remaining.length; i += 1) {
      if (distanceKm(current, remaining[i]!.stop) < distanceKm(current, remaining[nearest]!.stop)) nearest = i;
    }
    const [next] = remaining.splice(nearest, 1);
    ordered.push(next!.index);
    current = next!.stop;
  }
  const unlocated = stops.map((stop, index) => (stop === null ? index : -1)).filter((index) => index >= 0);

  const sequenceOf = new Map<number, number>();
  [...ordered, ...unlocated].forEach((index, position) => sequenceOf.set(index, position + 1));

  return stops.map((_, index) => ({
    index,
    sequence: sequenceOf.get(index)!,
    groupLabel: groupOf[index] === null ? null : groupLetter(groupOf[index]!),
  })).sort((a, b) => a.sequence - b.sequence);
}
