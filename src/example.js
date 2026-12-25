import { summarize } from "./check.js";

export const exampleConditions = [
  { id: "cafe", label: "Example café", times: [32, 48, 70], tls: "TLSv1.3" },
  { id: "partial", label: "Fictional busy WiFi", times: [96, null, 140], tls: "TLSv1.2" },
  { id: "failed", label: "Fictional unreachable service", times: [null, null, null], tls: null },
];

export function getExampleCondition(id) {
  const condition = exampleConditions.find((option) => option.id === id);
  if (!condition) throw Error("Unknown fictional scenario.");
  const samples = condition.times.map((elapsedMs) => elapsedMs === null
    ? { ok: false, reason: "Request timed out" }
    : { ok: true, elapsedMs, tls: condition.tls });
  return { ...condition, samples, summary: summarize(samples) };
}
