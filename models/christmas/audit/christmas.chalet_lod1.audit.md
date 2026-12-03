# Mesh audit: christmas chalet_lod1 (needle-vs-needle overlaps exempt: 1)

6,340 triangles, 3,642 welded vertices, 0 open edges, 0 rays, 309 ms.

**0 blocking**, 1187 warnings. Clean (no blocking item).

| check | severity | count |
|---|---|---|
| sliver | warn | 1181 |
| nonmanifold | warn | 6 |
| seam | info | 190 |
| backtoback | info | 179 |

Positions: the file's scene coordinates (glTF, Y up, node transforms applied).

## sliver (warn, 1181)

| at | part | aspect | longest |
|---|---|---|---|
| -1.55, 0.00, -0.35 | chalet_lod1/chalet_trim | 186 | 2.104 |
| -1.55, 0.15, 0.35 | chalet_lod1/chalet_trim | 186 | 2.104 |
| 0.52, 0.00, -1.05 | chalet_lod1/chalet_trim | 274 | 3.104 |
| -0.52, 0.15, -1.05 | chalet_lod1/chalet_trim | 274 | 3.104 |
| 1.55, 0.00, 0.35 | chalet_lod1/chalet_trim | 186 | 2.104 |
| 1.55, 0.15, -0.35 | chalet_lod1/chalet_trim | 186 | 2.104 |
| -0.52, 0.00, 1.05 | chalet_lod1/chalet_trim | 274 | 3.104 |
| 0.52, 0.15, 1.05 | chalet_lod1/chalet_trim | 274 | 3.104 |
| -0.50, 0.15, -0.98 | chalet_lod1/chalet_trim | 50 | 3.001 |
| 0.50, 2.20, -0.98 | chalet_lod1/chalet_trim | 50 | 3.001 |
| -0.50, 0.15, 0.96 | chalet_lod1/chalet_trim | 50 | 3.001 |
| 0.50, 1.00, 0.96 | chalet_lod1/chalet_trim | 50 | 3.001 |
| -0.50, 1.85, 0.96 | chalet_lod1/chalet_trim | 50 | 3.001 |
| 0.50, 2.20, 0.96 | chalet_lod1/chalet_trim | 50 | 3.001 |
| -1.44, 2.17, 0.31 | chalet_lod1/chalet_trim | 47 | 1.876 |
| -0.48, 2.17, -0.94 | chalet_lod1/chalet_trim | 72 | 2.876 |
| 1.44, 2.17, -0.31 | chalet_lod1/chalet_trim | 47 | 1.876 |
| 0.48, 2.17, 0.94 | chalet_lod1/chalet_trim | 72 | 2.876 |
| -1.55, 0.82, 1.05 | chalet_lod1/chalet_trim | 246 | 2.088 |
| -1.55, 1.52, 0.96 | chalet_lod1/chalet_trim | 246 | 2.088 |
| -1.46, 1.52, 0.96 | chalet_lod1/chalet_trim | 246 | 2.088 |
| -1.46, 1.52, 1.05 | chalet_lod1/chalet_trim | 246 | 2.088 |
| -1.55, 0.82, -0.96 | chalet_lod1/chalet_trim | 246 | 2.088 |
| -1.55, 1.52, -1.05 | chalet_lod1/chalet_trim | 246 | 2.088 |
| -1.46, 1.52, -1.05 | chalet_lod1/chalet_trim | 246 | 2.088 |
| -1.46, 1.52, -0.96 | chalet_lod1/chalet_trim | 246 | 2.088 |
| 1.46, 0.82, 1.05 | chalet_lod1/chalet_trim | 246 | 2.088 |
| 1.46, 1.52, 0.96 | chalet_lod1/chalet_trim | 246 | 2.088 |
| 1.55, 1.52, 0.96 | chalet_lod1/chalet_trim | 246 | 2.088 |
| 1.55, 1.52, 1.05 | chalet_lod1/chalet_trim | 246 | 2.088 |
| 1.46, 0.82, -0.96 | chalet_lod1/chalet_trim | 246 | 2.088 |
| 1.46, 1.52, -1.05 | chalet_lod1/chalet_trim | 246 | 2.088 |
| 1.55, 1.52, -1.05 | chalet_lod1/chalet_trim | 246 | 2.088 |
| 1.55, 1.52, -0.96 | chalet_lod1/chalet_trim | 246 | 2.088 |
| 0.39, 1.85, 1.00 | chalet_lod1/chalet_trim | 330 | 2.33 |
| -0.39, 1.92, 1.00 | chalet_lod1/chalet_trim | 330 | 2.33 |
| -0.39, 1.85, 1.04 | chalet_lod1/chalet_trim | 330 | 2.33 |
| 0.39, 1.92, 1.04 | chalet_lod1/chalet_trim | 330 | 2.33 |
| -0.39, 1.85, 1.01 | chalet_lod1/chalet_trim | 58 | 2.33 |
| 0.39, 1.92, 1.01 | chalet_lod1/chalet_trim | 58 | 2.33 |

(1141 more in the JSON)

## nonmanifold (warn, 6)

| at | part | uses |
|---|---|---|
| -1.50, 1.18, -0.94 | chalet_lod1/chalet_trim | 4 |
| 1.50, 1.18, -0.94 | chalet_lod1/chalet_trim | 4 |
| 1.50, 1.00, 0.97 | chalet_lod1/chalet_trim | 4 |
| -1.50, 1.85, 0.97 | chalet_lod1/chalet_trim | 4 |
| 1.50, 1.85, 0.97 | chalet_lod1/chalet_trim | 4 |
| -1.50, 1.00, 0.97 | chalet_lod1/chalet_trim | 4 |

## seam (info, 190)

| at | parts | length_m | pieces | min_angle_deg |
|---|---|---|---|---|
| -1.59, 1.70, 1.30 | chalet_lod1/fir_needles + chalet_lod1/fir_needles | 0.35 | 39 | 25.2 |
| -1.16, 1.99, 1.26 | chalet_lod1/chalet_wood + chalet_lod1/roof_felt | 9.44 | 36 | 58.7 |
| 0.94, 1.69, 1.38 | chalet_lod1/metal_frame + chalet_lod1/fir_needles | 0.15 | 36 | 60.9 |
| -1.25, 0.97, 1.00 | chalet_lod1/chalet_trim + chalet_lod1/chalet_wood | 5.08 | 34 | 90 |
| -0.96, 1.68, 1.38 | chalet_lod1/metal_frame + chalet_lod1/fir_needles | 0.15 | 33 | 43.2 |
| 0.05, 1.68, 1.38 | chalet_lod1/fir_needles + chalet_lod1/fir_needles | 0.3 | 27 | 19.4 |
| -1.25, 1.00, 0.94 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 5.23 | 24 | 90 |
| -0.75, 1.97, 1.02 | chalet_lod1/chalet_wood + chalet_lod1/sign_board | 3.26 | 24 | 76 |
| -0.95, 1.67, 1.37 | chalet_lod1/metal_frame + chalet_lod1/fir_needles | 0.14 | 20 | 17.3 |
| -0.88, 1.60, 1.28 | chalet_lod1/fir_needles + chalet_lod1/fir_needles | 0.22 | 19 | 25 |
| -1.54, 0.15, -1.05 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.35 | 18 | 90 |
| 1.47, 0.15, 0.96 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.35 | 18 | 90 |
| -1.73, 1.97, 1.35 | chalet_lod1/chalet_trim + chalet_lod1/roof_felt | 7 | 18 | 56.5 |
| -1.73, 1.97, -1.35 | chalet_lod1/chalet_trim + chalet_lod1/roof_felt | 7 | 18 | 56.5 |
| -0.75, 2.11, 1.02 | chalet_lod1/chalet_wood + chalet_lod1/sign_board | 3.05 | 18 | 76 |
| 1.50, 1.68, 1.36 | chalet_lod1/fir_needles + chalet_lod1/fir_needles | 0.13 | 18 | 47.1 |
| 0.90, 1.66, 1.29 | chalet_lod1/fir_needles + chalet_lod1/fir_needles | 0.18 | 18 | 29.6 |
| -1.50, 0.73, -0.96 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 4.25 | 17 | 90 |
| 1.46, 0.16, -1.00 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 4.25 | 17 | 90 |
| -1.50, 1.02, 0.96 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 1.85 | 17 | 90 |
| 1.50, 1.15, 0.96 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 1.85 | 17 | 90 |
| -0.75, 1.71, 1.38 | chalet_lod1/fir_needles + chalet_lod1/fir_needles | 0.11 | 17 | 32.1 |
| 0.32, 1.68, 1.30 | chalet_lod1/fir_needles + chalet_lod1/fir_needles | 0.12 | 17 | 37 |
| 0.85, 1.68, 1.31 | chalet_lod1/fir_needles + chalet_lod1/fir_needles | 0.13 | 17 | 38 |
| 1.00, 1.63, 1.34 | chalet_lod1/fir_needles + chalet_lod1/fir_needles | 0.12 | 17 | 37.2 |
| 1.18, 1.67, 1.30 | chalet_lod1/fir_needles + chalet_lod1/fir_needles | 0.16 | 17 | 26.1 |
| 1.46, 0.15, -0.96 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.35 | 16 | 90 |
| -1.55, 0.15, 1.05 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.35 | 16 | 90 |
| -1.16, 1.01, 1.04 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.19 | 16 | 90 |
| 1.11, 1.01, 1.04 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.19 | 16 | 90 |
| -1.25, 1.01, 1.02 | chalet_lod1/chalet_trim + chalet_lod1/chalet_wood | 0.22 | 16 | 88.2 |
| 1.25, 1.01, 1.02 | chalet_lod1/chalet_trim + chalet_lod1/chalet_wood | 0.22 | 16 | 88.2 |
| -1.66, 1.74, 1.34 | chalet_lod1/fir_needles + chalet_lod1/fir_needles | 0.13 | 16 | 49.1 |
| 0.21, 1.68, 1.38 | chalet_lod1/fir_needles + chalet_lod1/fir_needles | 0.11 | 16 | 40.2 |
| 0.70, 1.70, 1.37 | chalet_lod1/fir_needles + chalet_lod1/fir_needles | 0.11 | 16 | 48.7 |
| 1.67, 1.76, 1.36 | chalet_lod1/fir_needles + chalet_lod1/fir_needles | 0.14 | 16 | 38.8 |
| 0.12, 1.66, 1.37 | chalet_lod1/fir_needles + chalet_lod1/fir_needles | 0.18 | 16 | 36.1 |
| -1.50, 0.29, 0.96 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 1.85 | 15 | 90 |
| 1.50, 0.43, 0.96 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 1.85 | 15 | 90 |
| -1.50, 1.91, 0.96 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.85 | 15 | 90 |

(150 more in the JSON)

## backtoback (info, 179)

| at | parts | area |
|---|---|---|
| -0.46, 0.15, -0.98 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.08599 |
| 0.06, 0.15, -0.96 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.08988 |
| -0.48, 0.15, -1.02 | chalet_lod1/chalet_trim + chalet_lod1/chalet_wood | 0.02024 |
| 0.48, 0.15, -1.01 | chalet_lod1/chalet_trim + chalet_lod1/chalet_wood | 0.02024 |
| 1.43, 0.15, 0.94 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.00012 |
| 1.47, 0.15, 0.97 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.00401 |
| 1.46, 0.15, -0.31 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.0564 |
| 1.48, 0.15, 0.31 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.0564 |
| 1.51, 0.15, -0.75 | chalet_lod1/chalet_trim + chalet_lod1/chalet_wood | 0.00414 |
| 1.52, 0.15, -0.55 | chalet_lod1/chalet_trim + chalet_lod1/chalet_wood | 0.00414 |
| 1.53, 0.15, -0.08 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.00906 |
| 1.54, 0.15, 0.18 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.00906 |
| 1.52, 0.15, 0.78 | chalet_lod1/chalet_trim + chalet_lod1/chalet_wood | 0.00344 |
| -1.48, 0.16, -0.94 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.00121 |
| 1.46, 1.16, -0.94 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.06148 |
| 1.49, 1.68, -0.94 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.06029 |
| -1.47, 0.15, -0.97 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.00401 |
| 1.48, 2.20, -0.98 | chalet_lod1/chalet_trim + chalet_lod1/chalet_wood | 0.00351 |
| 1.50, 2.20, -0.96 | chalet_lod1/chalet_trim + chalet_lod1/chalet_wood | 0.00005 |
| -1.49, 1.19, -0.94 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.06029 |
| -1.48, 0.43, 0.94 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.04 |
| -1.46, 0.99, 0.94 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.00042 |
| -1.45, 1.37, 0.94 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.01793 |
| -1.45, 1.79, 0.94 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.00135 |
| -1.44, 2.02, 0.94 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.00179 |
| -1.48, 0.15, -0.31 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.0564 |
| -1.48, 2.20, -0.70 | chalet_lod1/chalet_trim + chalet_lod1/chalet_wood | 0.02735 |
| -1.45, 2.20, -0.23 | chalet_lod1/chalet_trim + chalet_lod1/chalet_wood | 0.02905 |
| 1.46, 0.16, 0.94 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.00051 |
| 1.48, 0.58, 0.94 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.03992 |
| 1.48, 1.02, 0.94 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.00123 |
| 1.49, 1.44, 0.94 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.01805 |
| 1.50, 2.02, 0.94 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.00179 |
| 1.46, 2.20, -0.70 | chalet_lod1/chalet_trim + chalet_lod1/chalet_wood | 0.02735 |
| 1.49, 2.20, -0.23 | chalet_lod1/chalet_trim + chalet_lod1/chalet_wood | 0.02905 |
| -1.49, 0.71, 0.94 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.01049 |
| -0.06, 0.15, 0.96 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.08988 |
| -1.31, 1.00, 0.94 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.00141 |
| -1.12, 1.00, 0.94 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.00019 |
| 1.21, 1.00, 0.97 | chalet_lod1/chalet_trim + chalet_lod1/chalet_trim | 0.01181 |

(139 more in the JSON)
