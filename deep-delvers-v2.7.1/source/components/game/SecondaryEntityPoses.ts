/** Static display poses for original Mojang Bedrock geometry.
 *
 * Sources are the unmodified files already bundled with the site:
 *   /assets/minecraft/animations/spider.animation.json
 *     animation.spider.default_leg_pose
 *   /assets/minecraft/animations/blaze.animation.json
 *     animation.blaze.move at query.life_time = 0
 *
 * The imported JSON bones are never mutated. Cube dimensions, UV rectangles,
 * mirror flags and bone names/parents are retained. Only the spider's neutral
 * leg rotations and the blaze rods' prescribed translations are supplied here.
 */

type Vec3 = [number, number, number];

// These are the official absolute Molang target angles, in degrees. The source
// expressions subtract `this` so a runtime applies the target once, not per frame.
const SPIDER_MOLANG_ROTATIONS: Record<string, Vec3> = {
  leg0: [0, 45, -45],
  leg1: [0, -45, 45],
  leg2: [0, 22.5, -33.3],
  leg3: [0, -22.5, 33.3],
  leg4: [0, -22.5, -33.3],
  leg5: [0, 22.5, 33.3],
  leg6: [0, -45, -45],
  leg7: [0, 45, 45],
};

const spiderCache = new WeakMap<any[], any[]>();
const blazeCache = new WeakMap<any[], any[]>();
const radians = (degrees: number) => degrees * Math.PI / 180;
const clean = (value: number) => Math.round(value * 1e12) / 1e12;
const translate = (point: number[] | undefined, offset: Vec3): Vec3 => [
  clean((point?.[0] || 0) + offset[0]),
  clean((point?.[1] || 0) + offset[1]),
  clean((point?.[2] || 0) + offset[2]),
];

function blazeOffset(index: number): Vec3 {
  // Molang trigonometry uses degrees. These are additive bone offsets, not
  // absolute cube positions; the original rods start at [0, 16, 0].
  const radius = index < 4 ? 9 : index < 8 ? 7 : 5;
  const angle = index < 4 ? index * 90 : index < 8 ? 45 + (index - 4) * 90 : 27 + (index - 8) * 90;
  const y = index < 4
    ? 2 + Math.cos(radians(index * 2 * 14.32))
    : index < 8
      ? -2 + Math.cos(radians(index * 2 * 14.32))
      : -11 + Math.cos(radians(index * 1.5 * 14.32));
  return [clean(Math.cos(radians(angle)) * radius), clean(y), clean(Math.sin(radians(angle)) * radius)];
}

export function assembleSecondaryPose(key: string, bones: any[]): any[] {
  if (key !== 'spider' && key !== 'blaze') return bones;
  const cache = key === 'spider' ? spiderCache : blazeCache;
  const existing = cache.get(bones);
  if (existing) return existing;

  const posed = bones.map((bone: any) => {
    const name = String(bone.name || '').toLowerCase();
    if (key === 'spider') {
      const official = SPIDER_MOLANG_ROTATIONS[name];
      if (!official) return bone;
      // MinecraftVisuals.rotate uses the ordinary right-hand Rz in a Y-up model.
      // Its left leg points along -X, so +Z lowers that leg; Bedrock's supplied
      // negative Z target denotes the same outward/downward stance. Convert Z
      // for this renderer while keeping the original yaw and angle magnitudes.
      // No bind pose, pivot, parent or cube/UV is rewritten.
      return { ...bone, rotation: [official[0], official[1], -official[2]] };
    }

    // Animation keys are lowercase upperbodyparts; original geometry uses
    // upperBodyParts. Match case-insensitively without renaming original bones.
    const match = /^upperbodyparts(\d+)$/.exec(name);
    if (!match) return bone;
    const index = Number(match[1]);
    if (index < 0 || index > 11) return bone;
    const offset = blazeOffset(index);
    return {
      ...bone,
      pivot: translate(bone.pivot, offset),
      cubes: (bone.cubes || []).map((cube: any) => ({
        ...cube,
        origin: translate(cube.origin, offset),
        ...(cube.pivot ? { pivot: translate(cube.pivot, offset) } : {}),
      })),
    };
  });

  // Repeated draws, or applying the helper to its own output, cannot accumulate
  // another translation. Caches are weak and do not keep removed models alive.
  cache.set(bones, posed);
  cache.set(posed, posed);
  return posed;
}
