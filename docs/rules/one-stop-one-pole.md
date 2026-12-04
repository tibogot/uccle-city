---
status: provisional
added: 2026-12-04
check: `heros` (tools/audit/herosCheck.mjs: census of stops drawn twice on data/stops, 0 shipped, 20 as built; Square des Heros; the files are the merge pass's output; synthetic real pairs)
---
**Rule.** One physical stop is ONE pole, whatever the data's records. The STIB stops layer has a record per mode and
code, so a stop served by trams and buses is two (or more) records; records are one stop when the data says so: one OSM
platform lists both codes in `ref:STIB_MIVB`, or they are one STIB code family (the same digits, another letter: 5722 /
5722F, 1926B / 1926G), with the same name, poles within 25 m, facing the same way. They are drawn as one pole (the one on
the tram platform, else the one OSM names, else the tram record) carrying every code and every line, in STIB order
(tools/stops/mergeStops.mjs, run by tools/stops/build_stops.py; viewer/stops/stopMerge.js). Distance alone is never
evidence (two lines' real kerb stops can stand side by side), and the two directions of a street (opposite facing) are
a real pair. A layer built record by record from a source with one record per mode / operator / code is deduplicated
against the physical object before it is drawn. `?herostops=old`: every record its own pole.

**Why.** The owner (2026-12-04): "Square des Heros, where the tram goes, looks wrong: it's like there are two bus/tram
stops at the same place". On Av. Brugmann the tram runs between two side islands; the east island's one pole (Street
View: "T B", lines 4, 43, 75, 92; the buses set down there, no boarding) is two WFS records, tram 5058F and bus 5058.
build_stops.py put the tram record on the island and walked the bus record to the nearest sidewalk, across the car lane
onto the square's kerb, 0.63 m from bus 37's own pole (1643): two stop signs side by side, a third on the island
opposite. City-wide 20 stops were drawn twice (Merlo 0.12 m apart, Carrefour Stalle 0.33 m, Jeanne Herreman 0.44 m,
Globe, Rittweger, Uccle Calevoet, Wagon, Egide Van Ophem ...): nothing checked a stop against the stops beside it.
