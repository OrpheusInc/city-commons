// Shared contracts. Changing this file needs the lead: every builder depends on it.
export type V3 = [number, number, number];
export type P2 = [number, number]; // [x east, z south] metres
export type Rgb = [number, number, number]; // linear 0..1 multiplier on the material's albedo

export interface Building {
  id: number; desc: string; height: number | null; median: number; /** scene y of the building's reference ground */ ground: number; groundMin: number;
  rings: P2[][]; area: number; c: P2; tile: string; /** source solid, 9 numbers per triangle: x, height above `ground`, z */ solid: number[];
  tags?: Record<string, string>; osm?: number; landmark?: string;
}
export type WallKind = 'street' | 'side' | 'rear' | 'party';
/** One straight stretch of outside wall with a constant-ish top. Seen from outside, `a` is the left end. */
export interface Wall {
  a: P2; b: P2; len: number; /** unit vector a to b */ u: P2; /** unit outward normal */ n: P2;
  /** scene y: bottom of the wall (below ground), ground line at the middle, lowest top along the span */
  y0: number; g: number; top: number; kind: WallKind; index: number; /** name of the street faced, when known */ street?: string;
}
export type FacadeType = 'rowhouse-brick' | 'rowhouse-stone' | 'mansion' | 'apartment' | 'office-mid' | 'office-modern' | 'custom';
/** Rectangular hole in a wall. x is metres from `a`, y is metres above wall.g */
export interface Opening { x: number; y: number; w: number; h: number; /** draw glass and reveals automatically (default true) */ fill?: boolean; depth?: number; glass?: string }
export interface FacadeContext { b: Building; walls: Wall[]; mb: any; rand: () => number; /** tallest wall top, scene y */ top: number; floors: number; surfaceY: (x: number, z: number) => number; override: Record<string, any> }
/**
 * A facade file exports:
 *   modules: Record<string, (m: MeshBuilder) => void>   repeated parts, modelled once around a local origin
 *   build(ctx: FacadeContext): void                     walls, openings and placed modules for one building
 * Module space: x right along the wall, y up, z out of the wall. Origin at the wall plane.
 * The core draws roofs, internal step walls and anything above wall.top. build() must cover every wall from y0 to top.
 */
export interface FacadeModule { modules: Record<string, (m: any) => void>; build(ctx: FacadeContext): void }
export interface LandmarkContext { id: string; b?: Building; walls: Wall[]; mb: any; rand: () => number; surfaceY: (x: number, z: number) => number; area: any; emitRoof: () => void }
export interface LandmarkModule { modules?: Record<string, (m: any) => void>; build(ctx: LandmarkContext): void }
export interface Camera { id: string; group: 'landmark' | 'street' | 'circle' | 'air'; title: string; pos: V3; look: V3; fov: number }
