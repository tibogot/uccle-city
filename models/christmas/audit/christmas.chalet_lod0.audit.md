# Mesh audit: christmas chalet_lod0 (needle-vs-needle overlaps exempt: 0)

15,036 triangles, 7,992 welded vertices, 0 open edges, 0 rays, 814 ms.

**0 blocking**, 1286 warnings. Clean (no blocking item).

| check | severity | count |
|---|---|---|
| sliver | warn | 1280 |
| nonmanifold | warn | 6 |
| seam | info | 231 |
| backtoback | info | 166 |

Positions: the file's scene coordinates (glTF, Y up, node transforms applied).

## sliver (warn, 1280)

| at | part | aspect | longest |
|---|---|---|---|
| -1.55, 0.00, -0.35 | chalet_lod0/chalet_trim | 186 | 2.104 |
| -1.55, 0.15, 0.35 | chalet_lod0/chalet_trim | 186 | 2.104 |
| 0.52, 0.00, -1.05 | chalet_lod0/chalet_trim | 274 | 3.104 |
| -0.52, 0.15, -1.05 | chalet_lod0/chalet_trim | 274 | 3.104 |
| 1.55, 0.00, 0.35 | chalet_lod0/chalet_trim | 186 | 2.104 |
| 1.55, 0.15, -0.35 | chalet_lod0/chalet_trim | 186 | 2.104 |
| -0.52, 0.00, 1.05 | chalet_lod0/chalet_trim | 274 | 3.104 |
| 0.52, 0.15, 1.05 | chalet_lod0/chalet_trim | 274 | 3.104 |
| -0.50, 0.15, -0.98 | chalet_lod0/chalet_trim | 50 | 3.001 |
| 0.50, 2.20, -0.98 | chalet_lod0/chalet_trim | 50 | 3.001 |
| -0.50, 0.15, 0.96 | chalet_lod0/chalet_trim | 50 | 3.001 |
| 0.50, 1.00, 0.96 | chalet_lod0/chalet_trim | 50 | 3.001 |
| -0.50, 1.85, 0.96 | chalet_lod0/chalet_trim | 50 | 3.001 |
| 0.50, 2.20, 0.96 | chalet_lod0/chalet_trim | 50 | 3.001 |
| -1.44, 2.17, 0.31 | chalet_lod0/chalet_trim | 47 | 1.876 |
| -0.48, 2.17, -0.94 | chalet_lod0/chalet_trim | 72 | 2.876 |
| 1.44, 2.17, -0.31 | chalet_lod0/chalet_trim | 47 | 1.876 |
| 0.48, 2.17, 0.94 | chalet_lod0/chalet_trim | 72 | 2.876 |
| -1.55, 0.82, 1.05 | chalet_lod0/chalet_trim | 246 | 2.088 |
| -1.55, 1.52, 0.96 | chalet_lod0/chalet_trim | 246 | 2.088 |
| -1.46, 1.52, 0.96 | chalet_lod0/chalet_trim | 246 | 2.088 |
| -1.46, 1.52, 1.05 | chalet_lod0/chalet_trim | 246 | 2.088 |
| -1.55, 0.82, -0.96 | chalet_lod0/chalet_trim | 246 | 2.088 |
| -1.55, 1.52, -1.05 | chalet_lod0/chalet_trim | 246 | 2.088 |
| -1.46, 1.52, -1.05 | chalet_lod0/chalet_trim | 246 | 2.088 |
| -1.46, 1.52, -0.96 | chalet_lod0/chalet_trim | 246 | 2.088 |
| 1.46, 0.82, 1.05 | chalet_lod0/chalet_trim | 246 | 2.088 |
| 1.46, 1.52, 0.96 | chalet_lod0/chalet_trim | 246 | 2.088 |
| 1.55, 1.52, 0.96 | chalet_lod0/chalet_trim | 246 | 2.088 |
| 1.55, 1.52, 1.05 | chalet_lod0/chalet_trim | 246 | 2.088 |
| 1.46, 0.82, -0.96 | chalet_lod0/chalet_trim | 246 | 2.088 |
| 1.46, 1.52, -1.05 | chalet_lod0/chalet_trim | 246 | 2.088 |
| 1.55, 1.52, -1.05 | chalet_lod0/chalet_trim | 246 | 2.088 |
| 1.55, 1.52, -0.96 | chalet_lod0/chalet_trim | 246 | 2.088 |
| 0.39, 1.85, 1.00 | chalet_lod0/chalet_trim | 330 | 2.33 |
| -0.39, 1.92, 1.00 | chalet_lod0/chalet_trim | 330 | 2.33 |
| -0.39, 1.85, 1.04 | chalet_lod0/chalet_trim | 330 | 2.33 |
| 0.39, 1.92, 1.04 | chalet_lod0/chalet_trim | 330 | 2.33 |
| -0.39, 1.85, 1.01 | chalet_lod0/chalet_trim | 58 | 2.33 |
| 0.39, 1.92, 1.01 | chalet_lod0/chalet_trim | 58 | 2.33 |

(1240 more in the JSON)

## nonmanifold (warn, 6)

| at | part | uses |
|---|---|---|
| -1.50, 1.18, -0.94 | chalet_lod0/chalet_trim | 4 |
| 1.50, 1.18, -0.94 | chalet_lod0/chalet_trim | 4 |
| 1.50, 1.00, 0.97 | chalet_lod0/chalet_trim | 4 |
| -1.50, 1.85, 0.97 | chalet_lod0/chalet_trim | 4 |
| 1.50, 1.85, 0.97 | chalet_lod0/chalet_trim | 4 |
| -1.50, 1.00, 0.97 | chalet_lod0/chalet_trim | 4 |

## seam (info, 231)

| at | parts | length_m | pieces | min_angle_deg |
|---|---|---|---|---|
| -1.60, 1.73, 1.31 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.36 | 58 | 18.3 |
| 0.05, 1.68, 1.36 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.31 | 56 | 14.6 |
| -0.87, 1.67, 1.31 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.26 | 49 | 21 |
| 0.49, 1.76, 1.28 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.27 | 49 | 25 |
| 0.12, 1.67, 1.36 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.24 | 47 | 24.2 |
| 0.90, 1.67, 1.30 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.22 | 41 | 25.9 |
| -0.96, 1.64, 1.33 | chalet_lod0/metal_frame + chalet_lod0/fir_needles | 0.16 | 40 | 30.7 |
| -0.96, 1.69, 1.38 | chalet_lod0/metal_frame + chalet_lod0/fir_needles | 0.21 | 40 | 17.3 |
| 0.94, 1.64, 1.32 | chalet_lod0/metal_frame + chalet_lod0/fir_needles | 0.15 | 38 | 58.9 |
| -0.33, 1.69, 1.32 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.21 | 37 | 39.9 |
| 0.69, 1.69, 1.42 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.19 | 37 | 17.7 |
| 1.18, 1.67, 1.30 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.22 | 37 | 25.5 |
| -1.16, 1.99, 1.26 | chalet_lod0/chalet_wood + chalet_lod0/roof_felt | 9.44 | 36 | 58.7 |
| -1.25, 0.97, 1.00 | chalet_lod0/chalet_trim + chalet_lod0/chalet_wood | 5.08 | 34 | 90 |
| -1.28, 1.68, 1.31 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.21 | 33 | 17.4 |
| -1.10, 1.67, 1.38 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.14 | 30 | 47.9 |
| -1.04, 1.66, 1.30 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.14 | 30 | 59.1 |
| -0.17, 1.65, 1.36 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.14 | 30 | 43.4 |
| 1.65, 1.76, 1.37 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.17 | 30 | 32.3 |
| -1.28, 1.68, 1.30 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.14 | 29 | 54 |
| 0.88, 1.67, 1.38 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.14 | 29 | 52.1 |
| 1.19, 1.65, 1.30 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.15 | 29 | 46.6 |
| -0.75, 1.97, 1.02 | chalet_lod0/chalet_wood + chalet_lod0/sign_board | 3.27 | 28 | 60 |
| -1.66, 1.75, 1.37 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.15 | 28 | 49.5 |
| -1.32, 1.65, 1.36 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.15 | 28 | 53 |
| -1.16, 1.63, 1.32 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.15 | 28 | 46.2 |
| -0.95, 1.68, 1.38 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.14 | 28 | 42.5 |
| -0.38, 1.68, 1.33 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.16 | 28 | 37.8 |
| 0.10, 1.65, 1.37 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.14 | 28 | 50.9 |
| 0.47, 1.73, 1.31 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.15 | 28 | 54.4 |
| 1.29, 1.66, 1.37 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.14 | 28 | 54.3 |
| -0.18, 1.62, 1.37 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.14 | 28 | 12.9 |
| -0.59, 1.73, 1.36 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.16 | 27 | 21.9 |
| -0.24, 1.65, 1.36 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.14 | 27 | 58 |
| 1.27, 1.65, 1.32 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.15 | 27 | 62.3 |
| 0.99, 1.65, 1.35 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.17 | 27 | 19 |
| -1.46, 1.70, 1.38 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.14 | 26 | 50.8 |
| -0.98, 1.65, 1.31 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.13 | 26 | 56.3 |
| -0.20, 1.68, 1.38 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.14 | 26 | 45.6 |
| -0.08, 1.63, 1.32 | chalet_lod0/fir_needles + chalet_lod0/fir_needles | 0.13 | 26 | 57.7 |

(191 more in the JSON)

## backtoback (info, 166)

| at | parts | area |
|---|---|---|
| -0.46, 0.15, -0.98 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.08599 |
| 0.06, 0.15, -0.96 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.08988 |
| -0.48, 0.15, -1.02 | chalet_lod0/chalet_trim + chalet_lod0/chalet_wood | 0.02024 |
| 0.48, 0.15, -1.01 | chalet_lod0/chalet_trim + chalet_lod0/chalet_wood | 0.02024 |
| 1.43, 0.15, 0.94 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.00012 |
| 1.47, 0.15, 0.97 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.00401 |
| 1.46, 0.15, -0.31 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.0564 |
| 1.48, 0.15, 0.31 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.0564 |
| 1.51, 0.15, -0.75 | chalet_lod0/chalet_trim + chalet_lod0/chalet_wood | 0.00414 |
| 1.52, 0.15, -0.55 | chalet_lod0/chalet_trim + chalet_lod0/chalet_wood | 0.00414 |
| 1.53, 0.15, -0.08 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.00906 |
| 1.54, 0.15, 0.18 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.00906 |
| 1.51, 0.15, 0.62 | chalet_lod0/chalet_trim + chalet_lod0/chalet_wood | 0.00344 |
| 1.52, 0.15, 0.78 | chalet_lod0/chalet_trim + chalet_lod0/chalet_wood | 0.00344 |
| -1.48, 0.16, -0.94 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.00121 |
| 1.46, 1.16, -0.94 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.06148 |
| 1.49, 1.68, -0.94 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.06029 |
| -1.47, 0.15, -0.97 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.00401 |
| 1.48, 2.20, -0.98 | chalet_lod0/chalet_trim + chalet_lod0/chalet_wood | 0.00351 |
| 1.50, 2.20, -0.96 | chalet_lod0/chalet_trim + chalet_lod0/chalet_wood | 0.00005 |
| -1.49, 1.19, -0.94 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.06029 |
| -1.48, 0.43, 0.94 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.04 |
| -1.46, 0.99, 0.94 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.00042 |
| -1.45, 1.37, 0.94 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.01793 |
| -1.45, 1.79, 0.94 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.00135 |
| -1.44, 2.02, 0.94 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.00179 |
| -1.48, 0.15, -0.31 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.0564 |
| -1.48, 2.20, -0.70 | chalet_lod0/chalet_trim + chalet_lod0/chalet_wood | 0.02735 |
| -1.45, 2.20, -0.23 | chalet_lod0/chalet_trim + chalet_lod0/chalet_wood | 0.02905 |
| 1.46, 0.16, 0.94 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.00051 |
| 1.48, 0.58, 0.94 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.03992 |
| 1.48, 1.02, 0.94 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.00123 |
| 1.49, 1.52, 0.94 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.01805 |
| 1.50, 1.97, 0.94 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.00179 |
| 1.46, 2.20, -0.70 | chalet_lod0/chalet_trim + chalet_lod0/chalet_wood | 0.02735 |
| 1.49, 2.20, -0.23 | chalet_lod0/chalet_trim + chalet_lod0/chalet_wood | 0.02905 |
| -1.49, 0.71, 0.94 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.01049 |
| -0.06, 0.15, 0.96 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.08988 |
| -1.31, 1.00, 0.94 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.00141 |
| -1.12, 1.00, 0.94 | chalet_lod0/chalet_trim + chalet_lod0/chalet_trim | 0.00019 |

(126 more in the JSON)
