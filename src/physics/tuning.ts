export type CheatTuning = {
  drop_height: number;
  launch_force: number;
  spin_force: number;
  upward_force: number;
  com_offset: number;
  extra_mass: number;
  magnetic_force: number;
  corrective_torque: number;
  settle_damping: number;
  lock_in: number;
};

export const DEFAULT_CHEAT_TUNING: CheatTuning = {
  drop_height: 4.2,
  launch_force: 1,
  spin_force: 1,
  upward_force: 1,
  com_offset: 1,
  extra_mass: 1,
  magnetic_force: 1,
  corrective_torque: 1,
  settle_damping: 1,
  lock_in: 1,
};
