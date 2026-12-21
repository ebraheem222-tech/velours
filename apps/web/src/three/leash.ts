/*
 * The film shows its last finished picture moved to where the camera is by now (darkroom.ts). That works
 * for a short way only: farther off, the sides of things would have to show that are not on the picture,
 * and it smears. So the view is kept on a leash. It goes as far as the picture carries, and waits there
 * for the next one.
 */

/** How far things may move on the screen from their place on the picture, in parts of its height. */
export const LEASH = 0.03;
/** From here on the next picture is finished at once. Ordinary scrolling does not come this far. */
export const RUSH = 0.06;

/**
 * Finds how much of the way the view can go, from its picture (0) to where the film is (1). `look` puts
 * it there and tells how far things have moved; it is called last with the part that is kept. True when
 * the camera has run so far ahead that the next picture is urgent.
 */
export function keepNear(look: (part: number) => number): boolean {
  let part = 1;
  let away = look(part);
  const urgent = away > RUSH;
  // The camera's path is curved, so the first guess may still be too far.
  for (let tries = 0; away > LEASH; tries++) {
    part = tries < 3 ? part * (LEASH / away) * 0.95 : 0;
    away = look(part);
    if (part === 0) break;
  }
  return urgent;
}
