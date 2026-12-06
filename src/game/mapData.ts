import type { MapId, TeamId, Vec3 } from './types.ts';

export type ColliderMaterial =
  | 'concrete'
  | 'container_orange'
  | 'container_teal'
  | 'container_slate'
  | 'container_red'
  | 'container_green'
  | 'container_blue'
  | 'container_yellow'
  | 'sandbag'
  | 'metal'
  | 'wood'
  | 'saloon_wood'
  | 'nuketown_blue'
  | 'nuketown_yellow'
  | 'bus_yellow'
  | 'rust_metal'
  | 'brick'
  | 'hedge';

export interface ArenaBoxCollider {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  material: ColliderMaterial;
  blocksBullets?: boolean;
  climbable?: boolean;
  invisible?: boolean;
}

export interface ArenaRamp {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  axis: 'z' | 'x';
  startY: number;
  endY: number;
  material: 'metal' | 'concrete' | 'wood' | 'rust_metal';
}

export interface SpawnPoint {
  x: number;
  y: number;
  z: number;
  yaw: number;
  team: TeamId;
}

export interface MapDefinition {
  id: MapId;
  name: string;
  subtitle: string;
  halfWidth: number;
  halfLength: number;
  skyColor: number;
  fogColor: number;
  fogDensity: number;
  sunColor: number;
  groundStyle: 'asphalt' | 'dockyard' | 'desert_dust' | 'suburb_street' | 'oil_sand';
  boxes: ArenaBoxCollider[];
  ramps: ArenaRamp[];
  spawns: SpawnPoint[];
}

// 1. KILLHOUSE (CODM Classic 1v1 Sniper & Shotgun Warehouse Compound)
const KILLHOUSE_BOXES: ArenaBoxCollider[] = [
  { id: 'wall_n', minX: -29, maxX: 29, minY: 0, maxY: 4.5, minZ: -37.5, maxZ: -36, material: 'concrete', climbable: false },
  { id: 'wall_s', minX: -29, maxX: 29, minY: 0, maxY: 4.5, minZ: 36, maxZ: 37.5, material: 'concrete', climbable: false },
  { id: 'wall_w', minX: -29.5, maxX: -28, minY: 0, maxY: 4.5, minZ: -36, maxZ: 36, material: 'concrete', climbable: false },
  { id: 'wall_e', minX: 28, maxX: 29.5, minY: 0, maxY: 4.5, minZ: -36, maxZ: 36, material: 'concrete', climbable: false },

  { id: 'west_cont_s_bot', minX: -20.5, maxX: -17.5, minY: 0, maxY: 2.7, minZ: 8.5, maxZ: 15.5, material: 'container_orange' },
  { id: 'west_cont_s_top', minX: -20.5, maxX: -17.5, minY: 2.7, maxY: 5.4, minZ: 8.5, maxZ: 15.5, material: 'container_yellow' },
  { id: 'west_cont_s_step', minX: -17.5, maxX: -15.8, minY: 0, maxY: 1.45, minZ: 13.0, maxZ: 15.3, material: 'wood' },
  { id: 'west_cont_s_ledge', minX: -20.5, maxX: -18.2, minY: 2.7, maxY: 4.0, minZ: 14.2, maxZ: 15.5, material: 'wood' },
  { id: 'west_cont_n', minX: -18.5, maxX: -15.5, minY: 0, maxY: 2.75, minZ: -15.5, maxZ: -8.5, material: 'container_red' },
  { id: 'west_cont_mid', minX: -25.2, maxX: -22.2, minY: 0, maxY: 2.75, minZ: -3.5, maxZ: 3.5, material: 'container_slate' },
  { id: 'west_cont_mid_step', minX: -22.2, maxX: -20.5, minY: 0, maxY: 1.4, minZ: -1.2, maxZ: 1.2, material: 'wood' },

  { id: 'east_cont_s', minX: 16.8, maxX: 19.8, minY: 0, maxY: 2.75, minZ: 7.5, maxZ: 14.5, material: 'container_blue' },
  { id: 'east_cont_n_bot', minX: 17.2, maxX: 20.2, minY: 0, maxY: 2.7, minZ: -15.0, maxZ: -8.0, material: 'container_slate' },
  { id: 'east_cont_n_top', minX: 17.2, maxX: 20.2, minY: 2.7, maxY: 5.4, minZ: -15.0, maxZ: -8.0, material: 'container_teal' },
  { id: 'east_cont_n_step', minX: 15.5, maxX: 17.2, minY: 0, maxY: 1.45, minZ: -14.8, maxZ: -12.5, material: 'wood' },
  { id: 'east_cont_n_ledge', minX: 17.9, maxX: 20.2, minY: 2.7, maxY: 4.0, minZ: -15.0, maxZ: -13.7, material: 'wood' },
  { id: 'east_cont_green', minX: 22.2, maxX: 25.2, minY: 0, maxY: 2.75, minZ: -21.5, maxZ: -14.5, material: 'container_green' },

  { id: 'center_deck', minX: -4.2, maxX: 4.2, minY: 1.9, maxY: 2.2, minZ: -4.2, maxZ: 4.2, material: 'metal' },
  { id: 'center_pillar_nw', minX: -4.1, maxX: -3.4, minY: 0, maxY: 1.9, minZ: -4.1, maxZ: -3.4, material: 'metal' },
  { id: 'center_pillar_ne', minX: 3.4, maxX: 4.1, minY: 0, maxY: 1.9, minZ: -4.1, maxZ: -3.4, material: 'metal' },
  { id: 'center_pillar_sw', minX: -4.1, maxX: -3.4, minY: 0, maxY: 1.9, minZ: 3.4, maxZ: 4.1, material: 'metal' },
  { id: 'center_pillar_se', minX: 3.4, maxX: 4.1, minY: 0, maxY: 1.9, minZ: 3.4, maxZ: 4.1, material: 'metal' },
  { id: 'center_rail_w', minX: -4.2, maxX: -3.85, minY: 2.2, maxY: 3.15, minZ: -3.2, maxZ: 3.2, material: 'metal' },
  { id: 'center_rail_e', minX: 3.85, maxX: 4.2, minY: 2.2, maxY: 3.15, minZ: -3.2, maxZ: 3.2, material: 'metal' },

  { id: 'mid_crate_w', minX: -9.0, maxX: -6.8, minY: 0, maxY: 1.45, minZ: -1.2, maxZ: 1.2, material: 'wood' },
  { id: 'mid_crate_e', minX: 6.8, maxX: 9.0, minY: 0, maxY: 1.45, minZ: -1.2, maxZ: 1.2, material: 'wood' },
  { id: 'mid_crate_e_top', minX: 7.2, maxX: 8.6, minY: 1.45, maxY: 2.55, minZ: -0.7, maxZ: 0.7, material: 'wood' },
  { id: 'north_crate_w', minX: -14.5, maxX: -12.0, minY: 0, maxY: 1.45, minZ: -24.0, maxZ: -21.5, material: 'wood' },
  { id: 'north_crate_e', minX: 12.0, maxX: 14.5, minY: 0, maxY: 1.45, minZ: -24.0, maxZ: -21.5, material: 'wood' },
  { id: 'south_crate_w', minX: -14.5, maxX: -12.0, minY: 0, maxY: 1.45, minZ: 21.5, maxZ: 24.0, material: 'wood' },
  { id: 'south_crate_e', minX: 12.0, maxX: 14.5, minY: 0, maxY: 1.45, minZ: 21.5, maxZ: 24.0, material: 'wood' },

  { id: 'north_bunker_c', minX: -3.2, maxX: 3.2, minY: 0, maxY: 1.32, minZ: -21.5, maxZ: -20.2, material: 'sandbag' },
  { id: 'south_bunker_c', minX: -3.2, maxX: 3.2, minY: 0, maxY: 1.32, minZ: 20.2, maxZ: 21.5, material: 'sandbag' },
  { id: 'west_barrier_n', minX: -13.5, maxX: -10.5, minY: 0, maxY: 1.2, minZ: -18.5, maxZ: -17.5, material: 'concrete' },
  { id: 'west_barrier_s', minX: -13.5, maxX: -10.5, minY: 0, maxY: 1.2, minZ: 17.5, maxZ: 18.5, material: 'concrete' },
  { id: 'east_barrier_n', minX: 10.5, maxX: 13.5, minY: 0, maxY: 1.2, minZ: -18.5, maxZ: -17.5, material: 'concrete' },
  { id: 'east_barrier_s', minX: 10.5, maxX: 13.5, minY: 0, maxY: 1.2, minZ: 17.5, maxZ: 18.5, material: 'concrete' },

  // Solid colliders for rendered steel floodlight poles
  { id: 'kh_pole_nw', minX: -14.15, maxX: -13.85, minY: 0, maxY: 6.2, minZ: -22.15, maxZ: -21.85, material: 'metal', climbable: false, invisible: true },
  { id: 'kh_pole_ne', minX: 13.85, maxX: 14.15, minY: 0, maxY: 6.2, minZ: -22.15, maxZ: -21.85, material: 'metal', climbable: false, invisible: true },
  { id: 'kh_pole_sw', minX: -14.15, maxX: -13.85, minY: 0, maxY: 6.2, minZ: 21.85, maxZ: 22.15, material: 'metal', climbable: false, invisible: true },
  { id: 'kh_pole_se', minX: 13.85, maxX: 14.15, minY: 0, maxY: 6.2, minZ: 21.85, maxZ: 22.15, material: 'metal', climbable: false, invisible: true },
];

const KILLHOUSE_RAMPS: ArenaRamp[] = [
  { id: 'ramp_north', minX: -2.0, maxX: 2.0, minZ: -10.2, maxZ: -4.2, axis: 'z', startY: 0, endY: 2.2, material: 'metal' },
  { id: 'ramp_south', minX: -2.0, maxX: 2.0, minZ: 4.2, maxZ: 10.2, axis: 'z', startY: 2.2, endY: 0, material: 'metal' },
];

const KILLHOUSE_SPAWNS: SpawnPoint[] = [
  { x: 0, y: 0, z: 31.5, yaw: 0, team: 'blue' },
  { x: -12, y: 0, z: 31.0, yaw: -0.1, team: 'blue' },
  { x: 12, y: 0, z: 31.0, yaw: 0.1, team: 'blue' },
  { x: -22, y: 0, z: 29.5, yaw: -0.2, team: 'blue' },
  { x: 22, y: 0, z: 29.5, yaw: 0.2, team: 'blue' },
  { x: 0, y: 0, z: -31.5, yaw: Math.PI, team: 'red' },
  { x: -12, y: 0, z: -31.0, yaw: Math.PI + 0.1, team: 'red' },
  { x: 12, y: 0, z: -31.0, yaw: Math.PI - 0.1, team: 'red' },
  { x: -22, y: 0, z: -29.5, yaw: Math.PI + 0.2, team: 'red' },
  { x: 22, y: 0, z: -29.5, yaw: Math.PI - 0.2, team: 'red' },
];

// 2. SHIPMENT (CODM Iconic Close-Quarters 4-Quadrant Container Grid)
const SHIPMENT_BOXES: ArenaBoxCollider[] = [
  { id: 'ship_wall_n', minX: -20, maxX: 20, minY: 0, maxY: 4.8, minZ: -21.5, maxZ: -20, material: 'concrete', climbable: false },
  { id: 'ship_wall_s', minX: -20, maxX: 20, minY: 0, maxY: 4.8, minZ: 20, maxZ: 21.5, material: 'concrete', climbable: false },
  { id: 'ship_wall_w', minX: -20.5, maxX: -19, minY: 0, maxY: 4.8, minZ: -20, maxZ: 20, material: 'concrete', climbable: false },
  { id: 'ship_wall_e', minX: 19, maxX: 20.5, minY: 0, maxY: 4.8, minZ: -20, maxZ: 20, material: 'concrete', climbable: false },

  // 4 Quadrant Shipping Container Clusters leaving narrow cross-lanes & central X junction
  // NW Quadrant
  { id: 'ship_nw_1', minX: -13.5, maxX: -4.5, minY: 0, maxY: 2.75, minZ: -11.5, maxZ: -8.3, material: 'container_blue' },
  { id: 'ship_nw_top', minX: -13.5, maxX: -4.5, minY: 2.75, maxY: 5.5, minZ: -11.5, maxZ: -8.3, material: 'container_slate' },
  { id: 'ship_nw_2', minX: -13.5, maxX: -10.3, minY: 0, maxY: 2.75, minZ: -7.0, maxZ: -2.2, material: 'container_red' },
  { id: 'ship_nw_step', minX: -10.3, maxX: -8.8, minY: 0, maxY: 1.45, minZ: -6.8, maxZ: -5.2, material: 'wood' },

  // NE Quadrant
  { id: 'ship_ne_1', minX: 4.5, maxX: 13.5, minY: 0, maxY: 2.75, minZ: -11.5, maxZ: -8.3, material: 'container_teal' },
  { id: 'ship_ne_top', minX: 4.5, maxX: 13.5, minY: 2.75, maxY: 5.5, minZ: -11.5, maxZ: -8.3, material: 'container_orange' },
  { id: 'ship_ne_2', minX: 10.3, maxX: 13.5, minY: 0, maxY: 2.75, minZ: -7.0, maxZ: -2.2, material: 'container_yellow' },
  { id: 'ship_ne_step', minX: 8.8, maxX: 10.3, minY: 0, maxY: 1.45, minZ: -6.8, maxZ: -5.2, material: 'wood' },

  // SW Quadrant
  { id: 'ship_sw_1', minX: -13.5, maxX: -4.5, minY: 0, maxY: 2.75, minZ: 8.3, maxZ: 11.5, material: 'container_green' },
  { id: 'ship_sw_top', minX: -13.5, maxX: -4.5, minY: 2.75, maxY: 5.5, minZ: 8.3, maxZ: 11.5, material: 'container_blue' },
  { id: 'ship_sw_2', minX: -13.5, maxX: -10.3, minY: 0, maxY: 2.75, minZ: 2.2, maxZ: 7.0, material: 'container_orange' },
  { id: 'ship_sw_step', minX: -10.3, maxX: -8.8, minY: 0, maxY: 1.45, minZ: 5.2, maxZ: 6.8, material: 'wood' },

  // SE Quadrant
  { id: 'ship_se_1', minX: 4.5, maxX: 13.5, minY: 0, maxY: 2.75, minZ: 8.3, maxZ: 11.5, material: 'container_red' },
  { id: 'ship_se_top', minX: 4.5, maxX: 13.5, minY: 2.75, maxY: 5.5, minZ: 8.3, maxZ: 11.5, material: 'container_yellow' },
  { id: 'ship_se_2', minX: 10.3, maxX: 13.5, minY: 0, maxY: 2.75, minZ: 2.2, maxZ: 7.0, material: 'container_slate' },
  { id: 'ship_se_step', minX: 8.8, maxX: 10.3, minY: 0, maxY: 1.45, minZ: 5.2, maxZ: 6.8, material: 'wood' },

  // Central Container Island (open sightlines around all 4 sides + crates for headglitch)
  { id: 'ship_mid_crate_w', minX: -2.2, maxX: -0.6, minY: 0, maxY: 1.35, minZ: -1.4, maxZ: 1.4, material: 'wood' },
  { id: 'ship_mid_crate_e', minX: 0.6, maxX: 2.2, minY: 0, maxY: 1.35, minZ: -1.4, maxZ: 1.4, material: 'wood' },
  { id: 'ship_mid_top_box', minX: -0.8, maxX: 0.8, minY: 0, maxY: 1.1, minZ: -2.6, maxZ: -1.6, material: 'metal' },
  { id: 'ship_mid_bot_box', minX: -0.8, maxX: 0.8, minY: 0, maxY: 1.1, minZ: 1.6, maxZ: 2.6, material: 'metal' },

  // Corner Pallet & Barrel Headglitches
  { id: 'ship_crate_nw', minX: -16.8, maxX: -15.0, minY: 0, maxY: 1.3, minZ: -15.5, maxZ: -13.5, material: 'wood' },
  { id: 'ship_crate_ne', minX: 15.0, maxX: 16.8, minY: 0, maxY: 1.3, minZ: -15.5, maxZ: -13.5, material: 'wood' },
  { id: 'ship_crate_sw', minX: -16.8, maxX: -15.0, minY: 0, maxY: 1.3, minZ: 13.5, maxZ: 15.5, material: 'wood' },
  { id: 'ship_crate_se', minX: 15.0, maxX: 16.8, minY: 0, maxY: 1.3, minZ: 13.5, maxZ: 15.5, material: 'wood' },

  // North & South Dockside Forklift / Sandbag Cover
  { id: 'ship_sb_n', minX: -2.4, maxX: 2.4, minY: 0, maxY: 1.2, minZ: -15.2, maxZ: -14.0, material: 'sandbag' },
  { id: 'ship_sb_s', minX: -2.4, maxX: 2.4, minY: 0, maxY: 1.2, minZ: 14.0, maxZ: 15.2, material: 'sandbag' },
];

const SHIPMENT_RAMPS: ArenaRamp[] = [
  { id: 'ship_ramp_w', minX: -13.5, maxX: -10.3, minZ: -2.2, maxZ: 2.2, axis: 'z', startY: 0, endY: 2.75, material: 'metal' },
  { id: 'ship_ramp_e', minX: 10.3, maxX: 13.5, minZ: -2.2, maxZ: 2.2, axis: 'z', startY: 2.75, endY: 0, material: 'metal' },
];

const SHIPMENT_SPAWNS: SpawnPoint[] = [
  { x: -16.2, y: 0, z: 16.5, yaw: 0.4, team: 'blue' },
  { x: 0, y: 0, z: 17.5, yaw: 0, team: 'blue' },
  { x: 16.2, y: 0, z: 16.5, yaw: -0.4, team: 'blue' },
  { x: -16.2, y: 0, z: -16.5, yaw: Math.PI - 0.4, team: 'red' },
  { x: 0, y: 0, z: -17.5, yaw: Math.PI, team: 'red' },
  { x: 16.2, y: 0, z: -16.5, yaw: Math.PI + 0.4, team: 'red' },
];

// 3. SALOON (CODM Official 1v1 Duel Wild West Map)
const SALOON_BOXES: ArenaBoxCollider[] = [
  // Dusty Timber & Adobe Canyon Perimeter
  { id: 'sal_wall_n', minX: -23, maxX: 23, minY: 0, maxY: 4.5, minZ: -27.5, maxZ: -26, material: 'brick', climbable: false },
  { id: 'sal_wall_s', minX: -23, maxX: 23, minY: 0, maxY: 4.5, minZ: 26, maxZ: 27.5, material: 'brick', climbable: false },
  { id: 'sal_wall_w', minX: -23.5, maxX: -22, minY: 0, maxY: 4.5, minZ: -26, maxZ: 26, material: 'saloon_wood', climbable: false },
  { id: 'sal_wall_e', minX: 22, maxX: 23.5, minY: 0, maxY: 4.5, minZ: -26, maxZ: 26, material: 'saloon_wood', climbable: false },

  // West Two-Story Saloon Building (walkable upper balcony y=2.55m + climbable roof ledge)
  { id: 'sal_west_core', minX: -22.0, maxX: -15.0, minY: 0, maxY: 5.0, minZ: -11.0, maxZ: 11.0, material: 'saloon_wood' },
  { id: 'sal_west_roof_step', minX: -16.8, maxX: -15.0, minY: 2.55, maxY: 3.7, minZ: -8.5, maxZ: -6.5, material: 'wood' },
  { id: 'sal_west_balcony', minX: -15.0, maxX: -11.4, minY: 2.25, maxY: 2.55, minZ: -10.5, maxZ: 10.5, material: 'saloon_wood' },
  { id: 'sal_west_rail_c', minX: -11.75, maxX: -11.4, minY: 2.55, maxY: 3.45, minZ: -7.5, maxZ: 7.5, material: 'wood' },
  { id: 'sal_west_post_n', minX: -12.0, maxX: -11.5, minY: 0, maxY: 2.25, minZ: -9.8, maxZ: -9.3, material: 'wood' },
  { id: 'sal_west_post_s', minX: -12.0, maxX: -11.5, minY: 0, maxY: 2.25, minZ: 9.3, maxZ: 9.8, material: 'wood' },
  { id: 'sal_west_post_m1', minX: -12.0, maxX: -11.5, minY: 0, maxY: 2.25, minZ: -3.5, maxZ: -3.0, material: 'wood' },
  { id: 'sal_west_post_m2', minX: -12.0, maxX: -11.5, minY: 0, maxY: 2.25, minZ: 3.0, maxZ: 3.5, material: 'wood' },
  { id: 'sal_west_porch_crate', minX: -14.5, maxX: -12.5, minY: 0, maxY: 1.25, minZ: -1.5, maxZ: 1.5, material: 'wood' },

  // East Sheriff & General Store Building with Covered Porch
  { id: 'sal_east_core', minX: 15.0, maxX: 22.0, minY: 0, maxY: 5.5, minZ: -10.0, maxZ: 10.0, material: 'brick' },
  { id: 'sal_east_awning', minX: 11.8, maxX: 15.0, minY: 2.6, maxY: 2.9, minZ: -9.5, maxZ: 9.5, material: 'saloon_wood' },
  { id: 'sal_east_post_n', minX: 11.9, maxX: 12.4, minY: 0, maxY: 2.6, minZ: -8.8, maxZ: -8.3, material: 'wood' },
  { id: 'sal_east_post_s', minX: 11.9, maxX: 12.4, minY: 0, maxY: 2.6, minZ: 8.3, maxZ: 8.8, material: 'wood' },
  { id: 'sal_east_crates', minX: 12.6, maxX: 14.5, minY: 0, maxY: 1.35, minZ: -4.0, maxZ: -1.5, material: 'wood' },
  { id: 'sal_east_crates2', minX: 12.6, maxX: 14.5, minY: 0, maxY: 1.35, minZ: 2.0, maxZ: 4.5, material: 'wood' },

  // Center Main Street Stagecoach Wagon & Duel Cover
  { id: 'sal_wagon_body', minX: -2.8, maxX: 2.8, minY: 0, maxY: 1.75, minZ: -1.5, maxZ: 1.5, material: 'saloon_wood' },
  { id: 'sal_wagon_top', minX: -2.4, maxX: 2.4, minY: 1.75, maxY: 2.6, minZ: -1.2, maxZ: 1.2, material: 'sandbag' },
  { id: 'sal_street_bale_w', minX: -7.5, maxX: -5.5, minY: 0, maxY: 1.25, minZ: -6.5, maxZ: -4.5, material: 'wood' },
  { id: 'sal_street_bale_e', minX: 5.5, maxX: 7.5, minY: 0, maxY: 1.25, minZ: 4.5, maxZ: 6.5, material: 'wood' },
  { id: 'sal_trough_n', minX: -2.5, maxX: 2.5, minY: 0, maxY: 1.15, minZ: -14.5, maxZ: -13.2, material: 'saloon_wood' },
  { id: 'sal_trough_s', minX: -2.5, maxX: 2.5, minY: 0, maxY: 1.15, minZ: 13.2, maxZ: 14.5, material: 'saloon_wood' },

  // North & South Corral Stables Flanks
  { id: 'sal_corral_nw', minX: -14.0, maxX: -9.5, minY: 0, maxY: 1.4, minZ: -19.5, maxZ: -18.2, material: 'wood' },
  { id: 'sal_corral_ne', minX: 9.5, maxX: 14.0, minY: 0, maxY: 1.4, minZ: -19.5, maxZ: -18.2, material: 'wood' },
  { id: 'sal_corral_sw', minX: -14.0, maxX: -9.5, minY: 0, maxY: 1.4, minZ: 18.2, maxZ: 19.5, material: 'wood' },
  { id: 'sal_corral_se', minX: 9.5, maxX: 14.0, minY: 0, maxY: 1.4, minZ: 18.2, maxZ: 19.5, material: 'wood' },
];

const SALOON_RAMPS: ArenaRamp[] = [
  { id: 'sal_balcony_ramp_n', minX: -14.8, maxX: -11.6, minZ: -16.0, maxZ: -10.5, axis: 'z', startY: 0, endY: 2.55, material: 'wood' },
  { id: 'sal_balcony_ramp_s', minX: -14.8, maxX: -11.6, minZ: 10.5, maxZ: 16.0, axis: 'z', startY: 2.55, endY: 0, material: 'wood' },
];

const SALOON_SPAWNS: SpawnPoint[] = [
  { x: 0, y: 0, z: 22.5, yaw: 0, team: 'blue' },
  { x: -8, y: 0, z: 22.0, yaw: -0.15, team: 'blue' },
  { x: 8, y: 0, z: 22.0, yaw: 0.15, team: 'blue' },
  { x: 0, y: 0, z: -22.5, yaw: Math.PI, team: 'red' },
  { x: -8, y: 0, z: -22.0, yaw: Math.PI + 0.15, team: 'red' },
  { x: 8, y: 0, z: -22.0, yaw: Math.PI - 0.15, team: 'red' },
];

// 4. NUKETOWN (CODM Legendary 1950s Cul-de-Sac Bus & Two-Story Houses)
const NUKETOWN_BOXES: ArenaBoxCollider[] = [
  // Perimeter Wooden Backyard Fences & Concrete Borders
  { id: 'nuke_wall_n', minX: -24, maxX: 24, minY: 0, maxY: 4.0, minZ: -32.5, maxZ: -31, material: 'wood', climbable: false },
  { id: 'nuke_wall_s', minX: -24, maxX: 24, minY: 0, maxY: 4.0, minZ: 31, maxZ: 32.5, material: 'wood', climbable: false },
  { id: 'nuke_wall_w', minX: -24.5, maxX: -23, minY: 0, maxY: 4.0, minZ: -31, maxZ: 31, material: 'concrete', climbable: false },
  { id: 'nuke_wall_e', minX: 23, maxX: 24.5, minY: 0, maxY: 4.0, minZ: -31, maxZ: 31, material: 'concrete', climbable: false },

  // North Blue House (Left & Right Wings + Open Center Porch + Upper Sniper Window Deck y=2.5m)
  { id: 'nuke_nb_w', minX: -14.5, maxX: -4.2, minY: 0, maxY: 5.0, minZ: -23.5, maxZ: -16.5, material: 'nuketown_blue' },
  { id: 'nuke_nb_e', minX: 4.2, maxX: 14.5, minY: 0, maxY: 5.0, minZ: -23.5, maxZ: -16.5, material: 'nuketown_blue' },
  { id: 'nuke_nb_deck', minX: -4.2, maxX: 4.2, minY: 2.2, maxY: 2.5, minZ: -21.5, maxZ: -16.0, material: 'nuketown_blue' },
  { id: 'nuke_nb_window_rail', minX: -3.2, maxX: 3.2, minY: 2.5, maxY: 3.45, minZ: -16.3, maxZ: -16.0, material: 'wood' },
  { id: 'nuke_nb_ac_step', minX: 4.2, maxX: 5.8, minY: 2.5, maxY: 3.7, minZ: -21.2, maxZ: -19.2, material: 'metal' },
  { id: 'nuke_nb_roof', minX: -15.0, maxX: 15.0, minY: 5.0, maxY: 5.7, minZ: -24.0, maxZ: -16.0, material: 'brick' },

  // South Yellow House (Mirrored Two-Story Sniper Balcony)
  { id: 'nuke_sy_w', minX: -14.5, maxX: -4.2, minY: 0, maxY: 5.0, minZ: 16.5, maxZ: 23.5, material: 'nuketown_yellow' },
  { id: 'nuke_sy_e', minX: 4.2, maxX: 14.5, minY: 0, maxY: 5.0, minZ: 16.5, maxZ: 23.5, material: 'nuketown_yellow' },
  { id: 'nuke_sy_deck', minX: -4.2, maxX: 4.2, minY: 2.2, maxY: 2.5, minZ: 16.0, maxZ: 21.5, material: 'nuketown_yellow' },
  { id: 'nuke_sy_window_rail', minX: -3.2, maxX: 3.2, minY: 2.5, maxY: 3.45, minZ: 16.0, maxZ: 16.3, material: 'wood' },
  { id: 'nuke_sy_ac_step', minX: -5.8, maxX: -4.2, minY: 2.5, maxY: 3.7, minZ: 19.2, maxZ: 21.2, material: 'metal' },
  { id: 'nuke_sy_roof', minX: -15.0, maxX: 15.0, minY: 5.0, maxY: 5.7, minZ: 16.0, maxZ: 24.0, material: 'brick' },

  // Iconic Center Yellow School Bus & Moving Truck
  { id: 'nuke_bus_body', minX: -9.5, maxX: -1.5, minY: 0, maxY: 2.65, minZ: -2.1, maxZ: 1.6, material: 'bus_yellow' },
  { id: 'nuke_truck_cab', minX: 2.0, maxX: 4.8, minY: 0, maxY: 2.2, minZ: -3.0, maxZ: 0.4, material: 'container_teal' },
  { id: 'nuke_truck_box', minX: 4.8, maxX: 11.2, minY: 0, maxY: 2.95, minZ: -3.2, maxZ: 0.6, material: 'container_slate' },

  // Side Cars, Planters & Nuketown Sign Cover
  { id: 'nuke_car_w', minX: -18.5, maxX: -14.8, minY: 0, maxY: 1.5, minZ: 4.2, maxZ: 8.8, material: 'container_red' },
  { id: 'nuke_car_e', minX: 14.8, maxX: 18.5, minY: 0, maxY: 1.5, minZ: -8.8, maxZ: -4.2, material: 'container_blue' },
  { id: 'nuke_hedge_w', minX: -21.0, maxX: -16.5, minY: 0, maxY: 1.3, minZ: -11.5, maxZ: -10.2, material: 'hedge' },
  { id: 'nuke_hedge_e', minX: 16.5, maxX: 21.0, minY: 0, maxY: 1.3, minZ: 10.2, maxZ: 11.5, material: 'hedge' },
  { id: 'nuke_sign_mid', minX: -1.0, maxX: 1.0, minY: 0, maxY: 1.4, minZ: 4.0, maxZ: 4.6, material: 'wood' },
];

const NUKETOWN_RAMPS: ArenaRamp[] = [
  { id: 'nuke_ramp_n', minX: -2.2, maxX: 2.2, minZ: -27.2, maxZ: -21.5, axis: 'z', startY: 0, endY: 2.5, material: 'wood' },
  { id: 'nuke_ramp_s', minX: -2.2, maxX: 2.2, minZ: 21.5, maxZ: 27.2, axis: 'z', startY: 2.5, endY: 0, material: 'wood' },
];

const NUKETOWN_SPAWNS: SpawnPoint[] = [
  { x: 0, y: 0, z: 28.5, yaw: 0, team: 'blue' },
  { x: -16, y: 0, z: 26.5, yaw: -0.15, team: 'blue' },
  { x: 16, y: 0, z: 26.5, yaw: 0.15, team: 'blue' },
  { x: 0, y: 0, z: -28.5, yaw: Math.PI, team: 'red' },
  { x: -16, y: 0, z: -26.5, yaw: Math.PI + 0.15, team: 'red' },
  { x: 16, y: 0, z: -26.5, yaw: Math.PI - 0.15, team: 'red' },
];

// 5. RUST (CODM Iconic Central Oil Derrick Tower & Desert Refinery)
const RUST_BOXES: ArenaBoxCollider[] = [
  // Dusty Corrugated Perimeter
  { id: 'rust_wall_n', minX: -27, maxX: 27, minY: 0, maxY: 4.5, minZ: -28.5, maxZ: -27, material: 'rust_metal', climbable: false },
  { id: 'rust_wall_s', minX: -27, maxX: 27, minY: 0, maxY: 4.5, minZ: 27, maxZ: 28.5, material: 'rust_metal', climbable: false },
  { id: 'rust_wall_w', minX: -27.5, maxX: -26, minY: 0, maxY: 4.5, minZ: -27, maxZ: 27, material: 'rust_metal', climbable: false },
  { id: 'rust_wall_e', minX: 26, maxX: 27.5, minY: 0, maxY: 4.5, minZ: -27, maxZ: 27, material: 'rust_metal', climbable: false },

  // Iconic Central Multi-Tier Oil Derrick Tower (Tier 1 y=2.2m, Tier 2 Crow's Nest y=4.2m, Central Mast y=10.5m)
  { id: 'rust_tower_tier1', minX: -4.8, maxX: 4.8, minY: 1.9, maxY: 2.2, minZ: -4.8, maxZ: 4.8, material: 'rust_metal' },
  { id: 'rust_tower_tier2', minX: -2.8, maxX: 2.8, minY: 3.9, maxY: 4.2, minZ: -2.8, maxZ: 2.8, material: 'metal' },
  { id: 'rust_tower_mast', minX: -0.75, maxX: 0.75, minY: 0, maxY: 10.5, minZ: -0.75, maxZ: 0.75, material: 'rust_metal', climbable: false },
  { id: 'rust_leg_nw', minX: -4.6, maxX: -3.9, minY: 0, maxY: 4.2, minZ: -4.6, maxZ: -3.9, material: 'rust_metal' },
  { id: 'rust_leg_ne', minX: 3.9, maxX: 4.6, minY: 0, maxY: 4.2, minZ: -4.6, maxZ: -3.9, material: 'rust_metal' },
  { id: 'rust_leg_sw', minX: -4.6, maxX: -3.9, minY: 0, maxY: 4.2, minZ: 3.9, maxZ: 4.6, material: 'rust_metal' },
  { id: 'rust_leg_se', minX: 3.9, maxX: 4.6, minY: 0, maxY: 4.2, minZ: 3.9, maxZ: 4.6, material: 'rust_metal' },
  { id: 'rust_top_rail_n', minX: -2.8, maxX: 2.8, minY: 4.2, maxY: 5.05, minZ: -2.8, maxZ: -2.55, material: 'metal' },
  { id: 'rust_top_rail_s', minX: -2.8, maxX: 2.8, minY: 4.2, maxY: 5.05, minZ: 2.55, maxZ: 2.8, material: 'metal' },

  // NW Fuel Silo Tank & Elevated Catwalk
  { id: 'rust_silo_nw', minX: -19.5, maxX: -13.5, minY: 0, maxY: 4.2, minZ: -19.5, maxZ: -13.5, material: 'container_slate' },
  { id: 'rust_silo_catwalk', minX: -13.5, maxX: -11.4, minY: 1.9, maxY: 2.2, minZ: -18.0, maxZ: -14.2, material: 'rust_metal' },
  { id: 'rust_pipe_w', minX: -18.0, maxX: -16.5, minY: 0, maxY: 1.35, minZ: -9.0, maxZ: 7.5, material: 'rust_metal' },

  // SE Corrugated Pipe-House & Blue Container
  { id: 'rust_pipe_house', minX: 12.5, maxX: 19.5, minY: 0, maxY: 3.1, minZ: 11.5, maxZ: 18.5, material: 'rust_metal' },
  { id: 'rust_cont_ne', minX: 13.5, maxX: 19.5, minY: 0, maxY: 2.75, minZ: -16.5, maxZ: -13.3, material: 'container_orange' },
  { id: 'rust_cont_sw', minX: -19.5, maxX: -13.5, minY: 0, maxY: 2.75, minZ: 12.5, maxZ: 15.7, material: 'container_blue' },

  // Ground Pipeline & Sandbag / Jersey Barriers
  { id: 'rust_pipe_e', minX: 10.5, maxX: 12.0, minY: 0, maxY: 1.3, minZ: -8.0, maxZ: 6.5, material: 'rust_metal' },
  { id: 'rust_sb_n', minX: -4.0, maxX: 4.0, minY: 0, maxY: 1.25, minZ: -15.5, maxZ: -14.2, material: 'sandbag' },
  { id: 'rust_sb_s', minX: -4.0, maxX: 4.0, minY: 0, maxY: 1.25, minZ: 14.2, maxZ: 15.5, material: 'sandbag' },
  { id: 'rust_crate_w', minX: -9.5, maxX: -7.5, minY: 0, maxY: 1.4, minZ: -1.5, maxZ: 1.5, material: 'wood' },
  { id: 'rust_crate_e', minX: 7.5, maxX: 9.5, minY: 0, maxY: 1.4, minZ: -1.5, maxZ: 1.5, material: 'wood' },
];

const RUST_RAMPS: ArenaRamp[] = [
  { id: 'rust_ramp_tier1', minX: -2.0, maxX: 2.0, minZ: 4.8, maxZ: 10.8, axis: 'z', startY: 2.2, endY: 0, material: 'rust_metal' },
  { id: 'rust_ramp_tier2', minX: -4.6, maxX: -2.8, minZ: -4.5, maxZ: 1.5, axis: 'z', startY: 2.2, endY: 4.2, material: 'metal' },
];

const RUST_SPAWNS: SpawnPoint[] = [
  { x: 0, y: 0, z: 23.0, yaw: 0, team: 'blue' },
  { x: -16, y: 0, z: 22.0, yaw: -0.2, team: 'blue' },
  { x: 16, y: 0, z: 22.0, yaw: 0.2, team: 'blue' },
  { x: 0, y: 0, z: -23.0, yaw: Math.PI, team: 'red' },
  { x: -16, y: 0, z: -22.0, yaw: Math.PI + 0.2, team: 'red' },
  { x: 16, y: 0, z: -22.0, yaw: Math.PI - 0.2, team: 'red' },
];

export const MAPS: Record<MapId, MapDefinition> = {
  killhouse: {
    id: 'killhouse',
    name: 'Killhouse',
    subtitle: 'CODM Classic Sniper & Shotgun Arena',
    halfWidth: 28,
    halfLength: 36,
    skyColor: 0x7093bd,
    fogColor: 0x7093bd,
    fogDensity: 0.0068,
    sunColor: 0xfff7e6,
    groundStyle: 'asphalt',
    boxes: KILLHOUSE_BOXES,
    ramps: KILLHOUSE_RAMPS,
    spawns: KILLHOUSE_SPAWNS,
  },
  shipment: {
    id: 'shipment',
    name: 'Shipment',
    subtitle: 'Close-Quarters 4-Quadrant Container Grid',
    halfWidth: 19,
    halfLength: 20,
    skyColor: 0x84a5c7,
    fogColor: 0x84a5c7,
    fogDensity: 0.008,
    sunColor: 0xfff8eb,
    groundStyle: 'dockyard',
    boxes: SHIPMENT_BOXES,
    ramps: SHIPMENT_RAMPS,
    spawns: SHIPMENT_SPAWNS,
  },
  saloon: {
    id: 'saloon',
    name: 'Saloon',
    subtitle: 'Official 1v1 Wild West Duel Street',
    halfWidth: 22,
    halfLength: 26,
    skyColor: 0xc9895b,
    fogColor: 0xc9895b,
    fogDensity: 0.0075,
    sunColor: 0xffd7ad,
    groundStyle: 'desert_dust',
    boxes: SALOON_BOXES,
    ramps: SALOON_RAMPS,
    spawns: SALOON_SPAWNS,
  },
  nuketown: {
    id: 'nuketown',
    name: 'Nuketown',
    subtitle: '1950s Cul-de-Sac Bus & Two-Story Houses',
    halfWidth: 23,
    halfLength: 31,
    skyColor: 0x7db7eb,
    fogColor: 0x7db7eb,
    fogDensity: 0.006,
    sunColor: 0xfff5db,
    groundStyle: 'suburb_street',
    boxes: NUKETOWN_BOXES,
    ramps: NUKETOWN_RAMPS,
    spawns: NUKETOWN_SPAWNS,
  },
  rust: {
    id: 'rust',
    name: 'Rust',
    subtitle: 'Central Oil Derrick Tower Desert Refinery',
    halfWidth: 26,
    halfLength: 27,
    skyColor: 0xd0a272,
    fogColor: 0xd0a272,
    fogDensity: 0.0085,
    sunColor: 0xffe2ba,
    groundStyle: 'oil_sand',
    boxes: RUST_BOXES,
    ramps: RUST_RAMPS,
    spawns: RUST_SPAWNS,
  },
};

export const MAP_LIST: MapDefinition[] = [
  MAPS.killhouse,
  MAPS.shipment,
  MAPS.saloon,
  MAPS.nuketown,
  MAPS.rust,
];

export function getMapDefinition(mapId: MapId = 'killhouse'): MapDefinition {
  return MAPS[mapId] || MAPS.killhouse;
}

// Legacy compatibility defaults
export const ARENA_HALF_WIDTH = MAPS.killhouse.halfWidth;
export const ARENA_HALF_LENGTH = MAPS.killhouse.halfLength;
export const ARENA_BOXES = MAPS.killhouse.boxes;
export const ARENA_RAMPS = MAPS.killhouse.ramps;
export const SPAWN_POINTS = MAPS.killhouse.spawns;

export interface ActorObstacle {
  id?: string;
  x: number;
  y: number;
  z: number;
  radius?: number;
  height?: number;
}

export interface MovementResolveResult {
  x: number;
  y: number;
  z: number;
  grounded: boolean;
  hitCeiling: boolean;
}

function getRampSurfaceYAt(ramp: ArenaRamp, x: number, z: number): number {
  const t =
    ramp.axis === 'z'
      ? (z - ramp.minZ) / Math.max(1e-5, ramp.maxZ - ramp.minZ)
      : (x - ramp.minX) / Math.max(1e-5, ramp.maxX - ramp.minX);
  return ramp.startY + (ramp.endY - ramp.startY) * Math.max(0, Math.min(1, t));
}

export function getGroundHeightAt(
  x: number,
  z: number,
  currentFeetY: number,
  mapId: MapId = 'killhouse',
): number {
  const map = getMapDefinition(mapId);
  let maxGround = 0;

  for (const ramp of map.ramps) {
    if (x >= ramp.minX - 0.12 && x <= ramp.maxX + 0.12 && z >= ramp.minZ - 0.12 && z <= ramp.maxZ + 0.12) {
      const cx = Math.max(ramp.minX, Math.min(x, ramp.maxX));
      const cz = Math.max(ramp.minZ, Math.min(z, ramp.maxZ));
      const y = getRampSurfaceYAt(ramp, cx, cz);
      if (y <= currentFeetY + 0.45 && y > maxGround) {
        maxGround = y;
      }
    }
  }

  for (const box of map.boxes) {
    if (
      x >= box.minX - 0.15 &&
      x <= box.maxX + 0.15 &&
      z >= box.minZ - 0.15 &&
      z <= box.maxZ + 0.15
    ) {
      if (box.maxY <= currentFeetY + 0.36 && box.maxY > maxGround) {
        maxGround = box.maxY;
      }
    }
  }

  return maxGround;
}

function pushOutOfRectXZ(
  x: number,
  z: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  radius: number,
): { x: number; z: number } {
  const closestX = Math.max(minX, Math.min(x, maxX));
  const closestZ = Math.max(minZ, Math.min(z, maxZ));
  const dx = x - closestX;
  const dz = z - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= radius * radius) {
    return { x, z };
  }
  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const overlap = radius - dist;
    return {
      x: x + (dx / dist) * overlap,
      z: z + (dz / dist) * overlap,
    };
  }
  const penLeft = Math.abs(x - minX);
  const penRight = Math.abs(maxX - x);
  const penFront = Math.abs(z - minZ);
  const penBack = Math.abs(maxZ - z);
  const minPen = Math.min(penLeft, penRight, penFront, penBack);
  if (minPen === penLeft) return { x: minX - radius, z };
  if (minPen === penRight) return { x: maxX + radius, z };
  if (minPen === penFront) return { x, z: minZ - radius };
  return { x, z: maxZ + radius };
}

export function hasStandingHeadroom(
  x: number,
  y: number,
  z: number,
  radius: number,
  targetBodyHeight: number,
  mapId: MapId = 'killhouse',
): boolean {
  const map = getMapDefinition(mapId);
  const rCheck = Math.max(0.18, radius * 0.85);
  for (const box of map.boxes) {
    if (box.maxY <= y + 0.35 || box.minY >= y + targetBodyHeight) {
      continue;
    }
    const cx = Math.max(box.minX, Math.min(x, box.maxX));
    const cz = Math.max(box.minZ, Math.min(z, box.maxZ));
    if (Math.hypot(x - cx, z - cz) < rCheck) {
      return false;
    }
  }
  for (const ramp of map.ramps) {
    const cx = Math.max(ramp.minX, Math.min(x, ramp.maxX));
    const cz = Math.max(ramp.minZ, Math.min(z, ramp.maxZ));
    if (Math.hypot(x - cx, z - cz) < rCheck) {
      const rampY = getRampSurfaceYAt(ramp, cx, cz);
      if (rampY > y + 0.5 && y + targetBodyHeight > rampY - 0.18 && y < rampY - 0.35) {
        return false;
      }
    }
  }
  return true;
}

export function resolvePlayerCollisions(
  pos: Vec3,
  radius: number,
  bodyHeight: number,
  mapId: MapId = 'killhouse',
): Vec3 {
  const res = resolvePlayerMovementStep(pos, pos, 0, radius, bodyHeight, mapId);
  return { x: res.x, y: res.y, z: res.z };
}

export function resolvePlayerMovementStep(
  prevPos: Vec3,
  nextPos: Vec3,
  velY: number,
  radius: number,
  bodyHeight: number,
  mapId: MapId = 'killhouse',
  otherActors?: ActorObstacle[],
): MovementResolveResult {
  const map = getMapDefinition(mapId);
  const totalDx = nextPos.x - prevPos.x;
  const totalDy = nextPos.y - prevPos.y;
  const totalDz = nextPos.z - prevPos.z;
  const maxTravel = Math.max(Math.hypot(totalDx, totalDz), Math.abs(totalDy));
  const steps = Math.min(12, Math.max(1, Math.ceil(maxTravel / 0.12)));

  let x = prevPos.x;
  let y = prevPos.y;
  let z = prevPos.z;
  let hitCeiling = false;
  let grounded = false;

  for (let s = 0; s < steps; s++) {
    const prevSubY = y;
    x += totalDx / steps;
    y += totalDy / steps;
    z += totalDz / steps;

    // Ceiling check before horizontal pushes when rising into overhangs/decks
    if (totalDy > 0) {
      const headCheckR = Math.max(0.14, radius * 0.72);
      for (const box of map.boxes) {
        const cx = Math.max(box.minX, Math.min(x, box.maxX));
        const cz = Math.max(box.minZ, Math.min(z, box.maxZ));
        if (Math.hypot(x - cx, z - cz) < headCheckR) {
          if (prevSubY + bodyHeight <= box.minY + 0.18 && y + bodyHeight > box.minY) {
            y = Math.max(0, box.minY - bodyHeight);
            hitCeiling = true;
          }
        }
      }
    }

    // Multi-pass solid horizontal resolution (boxes, ramp sides/undersides, actors, arena perimeter)
    for (let pass = 0; pass < 4; pass++) {
      for (const box of map.boxes) {
        if (box.maxY <= y + 0.32 || box.minY >= y + bodyHeight - 0.02) {
          continue;
        }
        const pushed = pushOutOfRectXZ(x, z, box.minX, box.maxX, box.minZ, box.maxZ, radius);
        x = pushed.x;
        z = pushed.z;
      }

      for (const ramp of map.ramps) {
        const cx = Math.max(ramp.minX, Math.min(x, ramp.maxX));
        const cz = Math.max(ramp.minZ, Math.min(z, ramp.maxZ));
        const distSq = (x - cx) * (x - cx) + (z - cz) * (z - cz);
        if (distSq < radius * radius) {
          const rampY = getRampSurfaceYAt(ramp, cx, cz);
          // Block players from entering the tall back/side underside wedge of a ramp
          if (rampY > y + 0.42 && y < rampY) {
            const pushed = pushOutOfRectXZ(x, z, ramp.minX, ramp.maxX, ramp.minZ, ramp.maxZ, radius);
            x = pushed.x;
            z = pushed.z;
          }
        }
      }

      if (otherActors && otherActors.length > 0) {
        for (const actor of otherActors) {
          const otherH = actor.height ?? 1.78;
          if (actor.y >= y + bodyHeight - 0.08 || actor.y + otherH <= y + 0.08) {
            continue;
          }
          const minSep = radius + (actor.radius ?? radius) * 0.92;
          const adx = x - actor.x;
          const adz = z - actor.z;
          const dSq = adx * adx + adz * adz;
          if (dSq < minSep * minSep) {
            if (dSq > 1e-6) {
              const dist = Math.sqrt(dSq);
              const push = minSep - dist;
              x += (adx / dist) * push;
              z += (adz / dist) * push;
            } else {
              x += minSep * 0.7;
            }
          }
        }
      }

      x = Math.max(-map.halfWidth + radius, Math.min(map.halfWidth - radius, x));
      z = Math.max(-map.halfLength + radius, Math.min(map.halfLength - radius, z));
    }

    const groundY = getGroundHeightAt(x, z, y, mapId);
    if (y <= groundY + 0.015 && velY <= 0.05) {
      y = groundY;
      grounded = true;
    } else if (y < groundY) {
      y = groundY;
      grounded = velY <= 0;
    } else {
      grounded = false;
    }
  }

  return { x, y, z, grounded, hitCeiling };
}

export interface ClimbLedgeCandidate {
  boxId: string;
  topY: number;
  landX: number;
  landZ: number;
  deltaY: number;
}

export function findClimbableLedge(
  pos: Vec3,
  yaw: number,
  radius: number,
  clearanceHeight: number,
  mapId: MapId = 'killhouse',
): ClimbLedgeCandidate | null {
  const map = getMapDefinition(mapId);
  const angleOffsets = [0, -0.32, 0.32];
  const probeDists = [0.55, 0.88, 1.2];

  let best: ClimbLedgeCandidate | null = null;
  let bestScore = Infinity;

  for (const ang of angleOffsets) {
    const testYaw = yaw + ang;
    const fx = -Math.sin(testYaw);
    const fz = -Math.cos(testYaw);

    for (const dist of probeDists) {
      const px = pos.x + fx * dist;
      const pz = pos.z + fz * dist;

      for (const box of map.boxes) {
        if (box.climbable === false) continue;
        const deltaY = box.maxY - pos.y;
        // Reachable manual ledge grab / mantle height (0.38m crates up to 2.95m containers/balconies)
        if (deltaY < 0.38 || deltaY > 2.95) continue;

        if (
          px < box.minX - radius * 0.65 ||
          px > box.maxX + radius * 0.65 ||
          pz < box.minZ - radius * 0.65 ||
          pz > box.maxZ + radius * 0.65
        ) {
          continue;
        }

        // Compute clean landing spot on top of the surface
        const landX = Math.max(
          box.minX + Math.min(0.32, (box.maxX - box.minX) * 0.45),
          Math.min(box.maxX - Math.min(0.32, (box.maxX - box.minX) * 0.45), pos.x + fx * (dist + 0.32)),
        );
        const landZ = Math.max(
          box.minZ + Math.min(0.32, (box.maxZ - box.minZ) * 0.45),
          Math.min(box.maxZ - Math.min(0.32, (box.maxZ - box.minZ) * 0.45), pos.z + fz * (dist + 0.32)),
        );

        // Keep within arena walls
        if (
          Math.abs(landX) > map.halfWidth - radius ||
          Math.abs(landZ) > map.halfLength - radius
        ) {
          continue;
        }

        // Ensure headroom above the target top surface and climb arc are not blocked by another solid box
        let blocked = false;
        const midX = (pos.x + landX) * 0.5;
        const midZ = (pos.z + landZ) * 0.5;
        for (const other of map.boxes) {
          if (other.id === box.id) continue;
          if (other.maxY <= box.maxY + 0.25 || other.minY >= box.maxY + clearanceHeight) {
            continue;
          }
          const cx = Math.max(other.minX, Math.min(landX, other.maxX));
          const cz = Math.max(other.minZ, Math.min(landZ, other.maxZ));
          const mx = Math.max(other.minX, Math.min(midX, other.maxX));
          const mz = Math.max(other.minZ, Math.min(midZ, other.maxZ));
          if (
            Math.hypot(landX - cx, landZ - cz) < radius * 0.96 ||
            (other.minY < box.maxY + 0.9 && Math.hypot(midX - mx, midZ - mz) < radius * 0.72)
          ) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;

        const score = Math.abs(ang) * 2.0 + dist + Math.abs(deltaY - 1.3) * 0.15;
        if (score < bestScore) {
          bestScore = score;
          best = { boxId: box.id, topY: box.maxY, landX, landZ, deltaY };
        }
      }
    }
  }

  return best;
}

export function raycastArenaBoxes(
  origin: Vec3,
  dir: Vec3,
  maxDist: number,
  mapId: MapId = 'killhouse',
): { dist: number; point: Vec3; normal: Vec3 } | null {
  const map = getMapDefinition(mapId);
  let closestDist = maxDist;
  let hitNormal: Vec3 = { x: 0, y: 1, z: 0 };
  let didHit = false;

  for (const box of map.boxes) {
    if (box.blocksBullets === false) continue;

    let tmin = 0;
    let tmax = closestDist;
    let nx = 0;
    let ny = 0;
    let nz = 0;

    if (Math.abs(dir.x) < 1e-8) {
      if (origin.x < box.minX || origin.x > box.maxX) continue;
    } else {
      const invD = 1 / dir.x;
      let t1 = (box.minX - origin.x) * invD;
      let t2 = (box.maxX - origin.x) * invD;
      let sign = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        sign = 1;
      }
      if (t1 > tmin) {
        tmin = t1;
        nx = sign;
        ny = 0;
        nz = 0;
      }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) continue;
    }

    if (Math.abs(dir.y) < 1e-8) {
      if (origin.y < box.minY || origin.y > box.maxY) continue;
    } else {
      const invD = 1 / dir.y;
      let t1 = (box.minY - origin.y) * invD;
      let t2 = (box.maxY - origin.y) * invD;
      let sign = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        sign = 1;
      }
      if (t1 > tmin) {
        tmin = t1;
        nx = 0;
        ny = sign;
        nz = 0;
      }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) continue;
    }

    if (Math.abs(dir.z) < 1e-8) {
      if (origin.z < box.minZ || origin.z > box.maxZ) continue;
    } else {
      const invD = 1 / dir.z;
      let t1 = (box.minZ - origin.z) * invD;
      let t2 = (box.maxZ - origin.z) * invD;
      let sign = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        sign = 1;
      }
      if (t1 > tmin) {
        tmin = t1;
        nx = 0;
        ny = 0;
        nz = sign;
      }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) continue;
    }

    if (tmin > 0 && tmin < closestDist) {
      closestDist = tmin;
      hitNormal = { x: nx, y: ny, z: nz };
      didHit = true;
    }
  }

  if (dir.y < -1e-6 && origin.y > 0) {
    const tFloor = -origin.y / dir.y;
    if (tFloor > 0 && tFloor < closestDist) {
      closestDist = tFloor;
      hitNormal = { x: 0, y: 1, z: 0 };
      didHit = true;
    }
  }

  if (!didHit) return null;

  return {
    dist: closestDist,
    point: {
      x: origin.x + dir.x * closestDist,
      y: origin.y + dir.y * closestDist,
      z: origin.z + dir.z * closestDist,
    },
    normal: hitNormal,
  };
}

export function pickRandomGroundSpot(
  mapId: MapId = 'killhouse',
  avoidPos?: Vec3,
  minDist = 7,
): Vec3 {
  const map = getMapDefinition(mapId);
  const pad = 2.0;
  const maxX = Math.max(2, map.halfWidth - pad);
  const maxZ = Math.max(2, map.halfLength - pad);
  const clearance = 0.95;

  const isGroundClear = (x: number, z: number): boolean => {
    for (const box of map.boxes) {
      if (box.minY >= 1.8 || box.maxY <= 0.05) continue;
      if (
        x >= box.minX - clearance &&
        x <= box.maxX + clearance &&
        z >= box.minZ - clearance &&
        z <= box.maxZ + clearance
      ) {
        return false;
      }
    }
    for (const ramp of map.ramps) {
      if (
        x >= ramp.minX - 0.8 &&
        x <= ramp.maxX + 0.8 &&
        z >= ramp.minZ - 0.8 &&
        z <= ramp.maxZ + 0.8
      ) {
        return false;
      }
    }
    return getGroundHeightAt(x, z, 0.1, mapId) <= 0.05;
  };

  let bestFallback: Vec3 | null = null;
  let bestFallbackDist = -1;

  for (let i = 0; i < 90; i++) {
    const x = (Math.random() * 2 - 1) * maxX;
    const z = (Math.random() * 2 - 1) * maxZ;
    if (!isGroundClear(x, z)) continue;

    const dist = avoidPos ? Math.hypot(x - avoidPos.x, z - avoidPos.z) : minDist;
    if (dist >= minDist) {
      return { x, y: 0, z };
    }
    if (dist > bestFallbackDist) {
      bestFallbackDist = dist;
      bestFallback = { x, y: 0, z };
    }
  }

  if (bestFallback) return bestFallback;

  let farSpawn = map.spawns[0] || { x: 0, y: 0, z: 0 };
  let farDist = -1;
  for (const sp of map.spawns) {
    const d = avoidPos ? Math.hypot(sp.x - avoidPos.x, sp.z - avoidPos.z) : 0;
    if (d > farDist) {
      farDist = d;
      farSpawn = sp;
    }
  }
  return { x: farSpawn.x, y: 0, z: farSpawn.z };
}

