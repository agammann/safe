import metadata from "../package.json" with { type: "json" };
import { summarize } from "./check.js";
export const VERSION = metadata.version;
export const STORAGE_KEY = "safe.checks.v1";
export const MAX_CHECKS = 20;
const MAX_STORAGE_BYTES = 100000;

export function sanitizeCheck(check) {
  if (
    !check ||
    check.schema !== 1 ||
    typeof check.id !== "string" ||
    !/^[a-z0-9-]{1,64}$/i.test(check.id) ||
    typeof check.timestamp !== "string" ||
    !Number.isFinite(Date.parse(check.timestamp)) ||
    !Array.isArray(check.samples) ||
    check.samples.length !== 3 ||
    !check.browser ||
    typeof check.browser !== "object" ||
    Array.isArray(check.browser)
  )
    return null;
  const samples = [];
  for (const sample of check.samples) {
    if (
      sample?.ok === true &&
      Number.isFinite(sample.elapsedMs) &&
      sample.elapsedMs >= 0 &&
      sample.elapsedMs < 60000 &&
      ["TLSv1.2", "TLSv1.3"].includes(sample.tls)
    ) {
      samples.push({
        ok: true,
        elapsedMs: Math.round(sample.elapsedMs),
        tls: sample.tls,
        sni: ["plaintext", "encrypted", "off"].includes(sample.sni)
          ? sample.sni
          : "unknown",
        http: ["http/1.1", "http/2", "http/3"].includes(sample.http)
          ? sample.http
          : "unknown",
      });
    } else if (sample?.ok === false) {
      samples.push({
        ok: false,
        reason:
          sample.reason === "Request timed out"
            ? sample.reason
            : "Could not verify the diagnostic response",
      });
    } else return null;
  }
  return {
    schema: 1,
    id: check.id,
    timestamp: new Date(check.timestamp).toISOString(),
    label: typeof check.label === "string" ? check.label.slice(0, 60) : "",
    browser: {
      pageHttps: check.browser.pageHttps === true,
      onlineHint: check.browser.onlineHint === true,
      connectionType: [
        "wifi",
        "ethernet",
        "cellular",
        "bluetooth",
        "none",
      ].includes(check.browser.connectionType)
        ? check.browser.connectionType
        : "unknown",
    },
    samples,
    summary: {
      ...summarize(samples),
      ipChangedDuringCheck: check.summary?.ipChangedDuringCheck === true,
    },
  };
}

export function loadChecks(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw === null) return { checks: [], error: null };
    if (raw.length > MAX_STORAGE_BYTES)
      return {
        checks: [],
        error: "Saved data is too large to load. You can clear it in Privacy.",
      };
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error();
    const ids = new Set();
    const checks = parsed
      .slice(0, MAX_CHECKS)
      .map(sanitizeCheck)
      .filter((check) => {
        if (!check || ids.has(check.id)) return false;
        ids.add(check.id);
        return true;
      });
    return {
      checks,
      error:
        checks.length !== Math.min(parsed.length, MAX_CHECKS)
          ? "Some saved checks could not be read."
          : null,
    };
  } catch {
    return {
      checks: [],
      error: "Saved checks are unavailable. New checks can still run.",
    };
  }
}

export function saveChecks(storage, checks) {
  try {
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify(
        checks.slice(0, MAX_CHECKS).map(sanitizeCheck).filter(Boolean),
      ),
    );
    return null;
  } catch {
    return "This browser could not save your results. They remain available until you reload.";
  }
}

// Reconcile saved history without sharing IPs or reviving remotely deleted checks.
// Records that failed to save remain available in their original tab.
export function reconcileChecks(current, previous, saved) {
  const known = new Set(previous.map((check) => check.id));
  const savedIds = new Set(saved.map((check) => check.id));
  const unsaved = current.filter((check) => !known.has(check.id) && !savedIds.has(check.id));
  const reconciled = saved.map((check) => {
    const local = current.find((item) => item.id === check.id);
    return local && JSON.stringify(sanitizeCheck(local)) === JSON.stringify(check)
      ? local
      : check;
  });
  return [...unsaved, ...reconciled].slice(0, MAX_CHECKS);
}

// Keep unreadable saved bytes intact until the user explicitly resets history.
export function commitChecks(storage, current, previous, update, { resetUnreadable = false } = {}) {
  const latest = loadChecks(storage);
  const checks = update(latest.error ? current : reconcileChecks(current, previous, latest.checks))
    .slice(0, MAX_CHECKS);
  const error = latest.error && !resetUnreadable
    ? "Saved data could not be read and was left unchanged. New results remain in this session. Reset saved data in Privacy to save again."
    : saveChecks(storage, checks);
  return {
    checks,
    saved: error ? (latest.error ? previous : latest.checks) : checks.map(sanitizeCheck).filter(Boolean),
    error,
  };
}

export function exportReport(check) {
  return JSON.stringify(
    {
      product: "Safe",
      version: VERSION,
      scope: "Browser connection check, not a WiFi security certification",
      provider: "Cloudflare diagnostic endpoint",
      publicIp: "Not included",
      check: sanitizeCheck(check),
    },
    null,
    2,
  );
}
