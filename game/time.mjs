// Convert gameplay durations only. Timestamps and network timeouts use real milliseconds.
export const GAME_SPEED = 2;
export const gameDurationMs = ms=>Math.round(ms/GAME_SPEED);
