// THE BIKE LAB'S TIME OF DAY (claude/bikelight, rule docs/rules/lab-time-of-day.md). Pure JS (no three): the presets,
// the URL, and the sun they give. The lab is the city's LIGHTING TEST BENCH: a preset is the city's own Lighting preset
// (viewer/lighting.js FIRM_TIMES: the clouds, the post look, the fog) at a solar hour on a day of the year, and the
// sun comes from the city's own function (vendor/firmament/firmamentCelestial.js sunDirection, Brussels, the same
// call as Lighting.firmSunDir), so whatever is tuned here is what the city shows at that hour and date.
//
// URL (the city's convention, viewer/lighting.js + viewer/seasons/seasonMode.js): ?time=<preset> (the lab's names
// below or the city's: golden, midday, overcast, twilight, night, misty), ?hour=<solar hour> (overrides the preset's
// hour, as in the city), ?day=<day of the year> / ?season=winter|summer (the city's season resolver). Without ?day= /
// ?season= the lab takes a SUMMER day (200): the city's real date decides its season (in December the sun stands at
// 7.8 deg at "golden" and 16.5 deg at noon over Brussels, the owner's "a bit dark"); the lab is a summer park by
// default and the panel's "day" goes to any date (the "city today" button: the city's own day).
export const LAB_DAY = 200;
/** the lab's presets: the city's Lighting preset (`base`), the solar hour (null = the city preset's own hour on the
 *  day: golden / twilight keep their place against the sunset), lamps on */
export const LAB_TIMES = {
  morning: { base: "midday", hour: 8.5, label: "morning" },
  noon: { base: "midday", hour: 13.0, label: "noon" },
  afternoon: { base: "golden", hour: 16.3, label: "late afternoon" },
  golden: { base: "golden", hour: null, label: "golden hour" },
  overcast: { base: "overcast", hour: null, label: "overcast" },
  dusk: { base: "twilight", hour: null, label: "dusk (lamps)" },
};
export const LAB_TIME_DEFAULT = "afternoon";
/** the city's preset names, accepted as they are */
const CITY = ["golden", "midday", "overcast", "twilight", "night", "misty"];
export const HOUR_RANGE = [4, 23];

/** the URL -> { preset, base, hour (null: the base's own), day, pinnedDay } (params: URLSearchParams; seasonDay: the
 *  city's SEASON.day; pinned when ?day= / ?season= is given) */
export function labTimeFromUrl(params, seasonDay) {
  const t = params.get("time");
  const preset = LAB_TIMES[t] ? t : CITY.includes(t) ? t : LAB_TIME_DEFAULT;
  const P = LAB_TIMES[preset] ?? { base: preset, hour: null };
  const h = params.get("hour");
  const hour = h != null && isFinite(+h) ? Math.min(HOUR_RANGE[1], Math.max(HOUR_RANGE[0], +h)) : P.hour;
  const pinnedDay = params.has("day") || params.has("season");
  return { preset, base: P.base, hour, day: pinnedDay ? seasonDay : LAB_DAY, pinnedDay };
}

/** the Lighting calls for a lab time (lighting: viewer/lighting.js Lighting, pipe: viewer/post.js): the city preset
 *  applied on the day, the hour set as the city's own override (Lighting.hourOverride, what its dev panel sets).
 *  Uniforms and sky params only: no light is added or removed (fixed light count). */
export function applyLabTime(lighting, pipe, { base, hour, day }) {
  lighting.day = day;
  lighting.apply(base);
  lighting.hourOverride = hour;
  pipe?.look?.(base);
}
