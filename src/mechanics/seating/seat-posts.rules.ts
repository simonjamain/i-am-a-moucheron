// Boarding by aiming at the post itself (docs/ui-guidelines.md, « Monter dans un engin »):
// no ground circle marks the seats. The player aims at a post (cockpit, turret) and
// clicks; the server only checks that the player stands near the vehicle, from any
// side. Shared by the client and the Node server.
import type { Vec3Like } from '../../common/types.ts';
import type { SeatName } from './seat-names.rules.ts';

/** Reach beyond the vehicle's half-size, in reference metres, within which posts can be boarded. */
export const POST_REACH = 4;

/**
 * An aimable post, in the model's own units (root-local, as the Meshy rig data).
 * `seats` are the crew seats it gives access to: the first free one is boarded (a
 * passenger cabin holds several). `radius` is the generous aiming sphere; `outline`
 * names the highlighted part: `meshes` are mesh names of the model, outlined on screen
 * on hover (src/mechanics/seating/post-highlight.view.ts); `clipRadius` keeps only what lies within that
 * distance of `local` (the part of a shared hull, such as the cockpit or a glazing).
 */
export interface SeatPost {
  seats: readonly SeatName[];
  local: readonly [number, number, number];
  radius: number;
  outline: { meshes: readonly string[]; clipRadius?: number };
}

/**
 * A post of a vehicle's recipe (`posts`), placed on its model's real part (cockpit glazing,
 * turret, hatch), checked on side, top and three-quarter renders; nose towards -Z. A cockpit
 * that is part of the hull is outlined as the hull clipped around the post.
 */
export const seatPost = (
  seats: SeatName | readonly SeatName[],
  local: readonly [number, number, number],
  radius: number,
  meshes: readonly string[],
  clipRadius?: number,
): SeatPost =>
  Object.freeze({
    seats: typeof seats === 'string' ? [seats] : seats,
    local,
    radius,
    outline: clipRadius ? { meshes, clipRadius } : { meshes },
  });

/** Reach of a vehicle's posts, in reference metres from its centre. */
export const postReach = (profile: { span: number; length: number }): number =>
  Math.max(profile.span, profile.length) / 2 + POST_REACH;

/** A vehicle's crew seats, in order: those of its posts (its first is the pilot's). */
export const seatsOf = (seating: { readonly posts: readonly SeatPost[] }): readonly SeatName[] =>
  seating.posts.flatMap((post) => post.seats);
/** `seat` (a name received from a client, say) is one of these seats. */
export const hasSeat = (
  seating: { readonly posts: readonly SeatPost[] },
  seat: unknown,
): seat is SeatName => typeof seat === 'string' && seatsOf(seating).some((name) => name === seat);

/** The first free seat of a post, given the seats already taken. */
export function freeSeat(post: SeatPost, taken: readonly { seat: string }[]): string | undefined {
  return post.seats.find((seat) => !taken.some((claim) => claim.seat === seat));
}

export interface PostSphere {
  seat: string;
  centre: Vec3Like;
  radius: number;
}

/**
 * Nearest post hit by a ray (origin, normalised direction), or null. A post behind
 * the origin is never picked; when the ray starts inside a sphere, that post wins.
 */
export function pickPost(
  origin: Vec3Like,
  direction: Vec3Like,
  posts: readonly PostSphere[],
): { seat: string; distance: number } | null {
  let best: { seat: string; distance: number } | null = null;
  for (const post of posts) {
    const ox = origin[0] - post.centre[0],
      oy = origin[1] - post.centre[1],
      oz = origin[2] - post.centre[2];
    const along = ox * direction[0] + oy * direction[1] + oz * direction[2];
    const excess = ox * ox + oy * oy + oz * oz - post.radius * post.radius;
    const disc = along * along - excess;
    if (disc < 0) continue;
    const root = Math.sqrt(disc);
    const hit = -along - root >= 0 ? -along - root : -along + root;
    if (hit < 0) continue;
    if (!best || hit < best.distance) best = { seat: post.seat, distance: hit };
  }
  return best;
}

/**
 * Post aimed at along a ray, given the first point where the ray meets the vehicle's
 * own surface (`surface`, or null when it misses the model). A surface point inside
 * posts' spheres picks the post it lies deepest in (a roof gun beats the turret
 * around it). Otherwise the spheres give a generous margin around small parts, unless
 * the surface hides the post (a wing, the far side of the hull).
 */
export function aimPost(
  origin: Vec3Like,
  direction: Vec3Like,
  posts: readonly PostSphere[],
  surface: { point: Vec3Like; distance: number } | null,
): { seat: string; distance: number } | null {
  if (surface) {
    let best: PostSphere | null = null,
      depth = 1;
    for (const post of posts) {
      const distance =
        Math.hypot(
          surface.point[0] - post.centre[0],
          surface.point[1] - post.centre[1],
          surface.point[2] - post.centre[2],
        ) / post.radius;
      if (distance < depth) {
        depth = distance;
        best = post;
      }
    }
    if (best) return { seat: best.seat, distance: surface.distance };
  }
  const hit = pickPost(origin, direction, posts);
  if (!hit) return null;
  const radius = posts.find((post) => post.seat === hit.seat)!.radius;
  if (surface && surface.distance < hit.distance - radius * 0.5) return null;
  return hit;
}
