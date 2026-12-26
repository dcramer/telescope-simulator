/**
 * How bright the night is. Everything that depends on darkness (the colour of the sky, how many stars show, the Milky Way,
 * the light on the lawn) comes from here. Brightness is in nanolamberts: a very dark sky overhead is about 65.
 */
import { clamp, DEG } from '../core/noise';

export interface NightLight {
  /** overhead sky brightness by source */
  natural: number; town: number; moon: number; twilight: number; total: number;
  /** the same as astronomers quote it, in magnitudes per square arcsecond */
  sqm: number;
  /** faintest star for a rested eye */
  faintest: number;
  /** light falling on the ground, 1 = a high full Moon */
  moonlight: number;
  /** moon strength used by the per-direction formula in the sky shader */
  moonI: number; moonX: number;
}
export const toSqm = (b: number) => (20.7233 - Math.log(b / 34.08)) / 0.92104;
/** Faintest star visible to the eye under a sky this bright (Schaefer 1990, as simplified by Olmsted). */
export const faintest = (sqm: number) => {
  const dark = 7.93 - 5 * Math.log10(10 ** (4.316 - sqm / 5) + 1), nl = 34.08 * Math.exp(20.7233 - 0.92104 * sqm);
  // in a bright sky you see with the day part of your eye, which copes far better (Schaefer 1993, bright branch)
  const day = -16.57 - 2.5 * Math.log10(4.4668e-9 * (1 + Math.sqrt(1.2589e-6 * nl)) ** 2) - 0.9;
  return Math.log(Math.exp(dark * 4) + Math.exp(Math.min(day, 3.1) * 4)) / 4;
};
/** A star has to outshine the blue of dusk to be seen, so it is drawn brighter there, just as your eye picks it out. */
export const againstSky = (sqm: number) => 1 + 3.2 * clamp((17.5 - sqm) / 5.5);
const K = 0.172; // haze in the air, magnitudes per air mass
const air = (sinAlt: number) => 1 / Math.sqrt(1 - 0.96 * (1 - Math.max(0, sinAlt) ** 2));
/** Sky glow from the Moon in one direction (Krisciunas and Schaefer 1991). `sep` in degrees. */
export const moonGlow = (I: number, X: number, sep: number, sinAlt: number) => { const c = Math.cos(sep * DEG), f = 10 ** 5.36 * (1.06 + c * c) + 10 ** (6.15 - Math.max(8, sep) / 40); return f * I * 10 ** (-0.4 * K * X) * (1 - 10 ** (-0.4 * K * air(sinAlt))); };

/** Light left in the sky overhead after sunset, in nanolamberts. Measured from sunset to full night (Patat, Ugolnikov and Postylyakov 2006, green light). */
export function dusk(sunAlt: number) {
  const s = -sunAlt, nl = (m: number) => 34.08 * Math.exp(20.7233 - 0.92104 * m), fit = (x: number) => 11.84 + 1.518 * x - 0.057 * x * x;
  if (s <= 0) return nl(7.3) * 10 ** (0.12 * Math.min(-s, 12)); if (s < 5) return nl(7.3 + 0.908 * s); if (s < 13) return nl(fit(s - 5)) - 65 * clamp((s - 5) / 8);
  return s < 19 ? (nl(fit(8)) - 65) * Math.exp(-0.95 * (s - 13)) * clamp(19 - s) : 0;
}

/** @param sunAlt degrees @param moonAlt degrees @param phase lit fraction of the Moon, 0..1 @param lamps 0..1 stray light in the yard @param sunlit less than 1 while the Moon is eclipsed */
export function nightLight(sunAlt: number, moonAlt: number, phase: number, lamps = 0, sunlit = 1): NightLight {
  const natural = 65, town = 62, a = Math.acos(clamp(phase * 2 - 1, -1, 1)) / DEG, sinM = Math.sin(moonAlt * DEG), up = clamp((moonAlt + 0.6) / 2.5), moonI = 10 ** (-0.4 * (3.84 + 0.026 * a + 4e-9 * a ** 4)) * up * sunlit, moonX = air(sinM), moon = up ? moonGlow(moonI, moonX, 90 - moonAlt, 1) : 0;
  const twilight = dusk(sunAlt), total = natural + town + moon + Math.max(0, twilight) + lamps * 420, sqm = toSqm(total);
  return { natural, town, moon, twilight: Math.max(0, twilight), total, sqm, faintest: faintest(sqm), moonlight: moonI / 10 ** (-0.4 * 3.84) * 10 ** (-0.4 * K * (moonX - 1)) * Math.max(0, sinM) ** 0.4, moonI, moonX };
}
/** Your eyes, or a camera, even out most of the difference between dusk and midnight. Turns nanolamberts into a picture value. */
export const EYE = { base: 0.0029, power: 0.42, ref: 130 };
export const seen = (b: number) => { const x = EYE.base * (b / EYE.ref) ** EYE.power; return x / (1 + x / 0.3); };
/** Multiplier that maps brightness to the picture when the whole sky averages `total`. */
export const eyeGain = (total: number) => seen(total) / total;
