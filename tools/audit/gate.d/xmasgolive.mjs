// gate row `xmasgolive` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "xmasgolive",
  script: "tools/christmas/goLiveCheck.mjs",
  node: ["--import", "./tools/christmas/hook.mjs"],
  args: ["--quiet"],
  guards: "the Christmas go-live with NO URL switch (claude/xmaslive 2026-11-28, rule xmas-season-date: one calendar): on the same instant the layer (xmasActive), the December windows (xmasWinOn), the season (seasonMode), the start weather (snowSchedule) and the people's / sounds' month (calendarMonth) agree over the go-live calendar (30 Nov off, 1 Dec 00:00 Brussels on + dry, 15-26 Dec cover by day / snowfall at 20:00, 27 Dec - 6 Jan dry, 7 Jan 00:00 off), round the Brussels midnights (UTC instants), with the visitor's local Date getters poisoned to Tokyo / Montreal / UTC (same answers); ?day= decides against the real date; no viewer code reads getMonth / getDate outside the resolvers (cityPeds' clothes and citySound's birds read the local month before)",
  timeout: 60,
  deps: ["viewer/christmas/xmasDate.js", "viewer/christmas/xmasWindows.js", "viewer/seasons/", "viewer/weather/cityWeather.js", "viewer/main.js", "viewer/pedestrians/", "viewer/audio/", "tools/christmas/goLiveCheck.mjs"],
};
