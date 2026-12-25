import test from "node:test";
import assert from "node:assert/strict";
import { getExampleCondition } from "../src/example.js";

test("fictional example contrasts success, partial completion and no information", () => {
  assert.deepEqual(getExampleCondition("cafe").summary, { successful: 3, medianMs: 48, ipChangedDuringCheck: false });
  assert.deepEqual(getExampleCondition("partial").summary, { successful: 2, medianMs: 118, ipChangedDuringCheck: false });
  assert.deepEqual(getExampleCondition("failed").summary, { successful: 0, medianMs: null, ipChangedDuringCheck: false });
  assert.throws(() => getExampleCondition("unknown"), /Unknown/);
});
