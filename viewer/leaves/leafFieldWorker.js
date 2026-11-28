// the leaf field off the main thread (viewer/leaves/leafFieldCore.js): one job a bake of the overhead map
import { computeLeafField } from "./leafFieldCore.js";
self.onmessage = (e) => {
  const r = computeLeafField(e.data);
  self.postMessage(r, [r.data.buffer]);
};
