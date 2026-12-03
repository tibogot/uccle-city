// gate row `tourpins` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "tourpins",
  script: "tools/tour/tourPins.mjs",
  args: ["--quiet"],
  guards: "the visual tour does not follow the date it runs on (rule tour-pins-date, claude/seasoncovers: a Sunday baseline vs a Wednesday run flagged stjob-shops / ham-terrace / lycee-front twice in a week, the crowds' weekend density): every view URL of every tools/tour/views*.json (common + q, as debug/tour.js builds it) pins day / xmas / weekday / pedhour / time / still and peds=0 (claude/tourpeds: no city crowd, whose positions followed the boot's length; the crowd keeps its own rows pedsgraph / pedssim), and the city's date resolvers (seasonMode, xmasActive, snowSchedule, leavesMode, crownsMode, calendarMonth, cityWeekday) start the same on 29 instants across the year, the week and the clock; cityPeds + trafMix read ?weekday= through cityWeekday (the Brussels day otherwise); ?peds=0 is the switch viewer/main.js + cityPeds.js read; self-test: views without weekday / day / pedhour, or without peds=0, are caught",
  timeout: 30,
  deps: ["tools/tour/", "debug/tour.js", "viewer/seasons/", "viewer/christmas/xmasDate.js", "viewer/leaves/leafSeason.js", "viewer/leaves/crownSeason.js", "viewer/pedestrians/cityPeds.js", "viewer/traffic/trafMix.js", "viewer/main.js"],
};
