import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const checkRemote = process.argv.includes("--check-remote");

function fail(msg) {
  console.error("FAIL:", msg);
  process.exitCode = 1;
}

function isHttpsUrl(u) {
  return typeof u === "string" && /^https:\/\/[^\s]+$/i.test(u.trim());
}

const indexPath = path.resolve(root, "index.json");
const idx = JSON.parse(fs.readFileSync(indexPath, "utf8"));
if (idx.format !== 1) fail("index.json format must be 1");
if (!Array.isArray(idx.packs) || idx.packs.length === 0) fail("index.json packs must be non-empty");
if (idx.mirrors && typeof idx.mirrors === "object") {
  for (const [mk, mv] of Object.entries(idx.mirrors)) {
    if (!isHttpsUrl(mv)) fail(`index.json mirrors.${mk} must be an https:// URL`);
  }
}

const seenIds = new Set();
for (const p of idx.packs || []) {
  if (!p.id || !/^[a-z0-9][a-z0-9_-]{0,60}$/.test(p.id)) fail(`invalid pack id: ${p.id}`);
  if (seenIds.has(p.id)) fail(`duplicate pack id: ${p.id}`);
  seenIds.add(p.id);
  if (!p.name) fail(`missing name for ${p.id}`);
  if (!p.source?.url || !isHttpsUrl(p.source.url)) fail(`missing or invalid https:// source.url for ${p.id}`);
  if (p.source?.mirrors && typeof p.source.mirrors === "object") {
    for (const [mk, mv] of Object.entries(p.source.mirrors)) {
      if (!isHttpsUrl(mv)) fail(`invalid https:// source.mirrors.${mk} for ${p.id}`);
    }
  }

  const localManifest = path.resolve(root, "packs", `${p.id}.json`);
  if (fs.existsSync(localManifest)) {
    const raw = fs.readFileSync(localManifest, "utf8");
    const size = Buffer.byteLength(raw, "utf8");
    const m = JSON.parse(raw);
    if (m.format !== 1 || m.id !== p.id) fail(`manifest id/format mismatch in ${localManifest}`);
    if (!Array.isArray(m.items) || m.items.length === 0) fail(`empty items in ${localManifest}`);
    if (m.sensitive !== undefined && typeof m.sensitive !== "boolean") {
      fail(`invalid non-boolean top-level "sensitive" in ${localManifest}`);
    }
    if (typeof m.attribution !== "string" || !m.attribution.trim()) {
      console.warn(`WARN: ${p.id} manifest is missing top-level "attribution" header`);
    }
    if (Array.isArray(m.items)) {
      for (let i = 0; i < m.items.length; i++) {
        const it = m.items[i];
        if (it && typeof it === "object" && it.sensitive !== undefined && typeof it.sensitive !== "boolean") {
          fail(`invalid non-boolean "sensitive" on item ${it.id ?? i} in ${localManifest}`);
        }
      }
    }
    if (size > 1000 * 1024) {
      console.warn(`WARN: ${localManifest} is ${(size / 1024).toFixed(1)} KB (> 1000 KB may trigger Gitee raw login wall)`);
    } else {
      console.log(`OK: ${p.id} (${m.items.length} items, ${(size / 1024).toFixed(1)} KB)`);
    }
  }
}

let rateLimitedCount = 0;
if (checkRemote) {
  for (const p of idx.packs || []) {
    const seenUrls = new Set();
    const urls = [p.source.url, ...Object.values(p.source.mirrors || {})]
      .filter(Boolean)
      .filter((u) => {
        if (seenUrls.has(u)) return false;
        seenUrls.add(u);
        return true;
      });
    for (const u of urls) {
      try {
        // Use GET rather than HEAD because AtomGit /raw/ API returns 404 on HEAD.
        const res = await fetch(u, {
          method: "GET",
          headers: { "User-Agent": "handraw-prompt-packs-validator" },
          signal: AbortSignal.timeout(30_000),
        });
        await res.body?.cancel().catch(() => {});
        if (res.ok) {
          console.log(`REMOTE OK ${res.status}: ${u}`);
        } else if (res.status === 429) {
          rateLimitedCount++;
          console.warn(`RATE_LIMITED ${res.status}: ${u} (anonymous API rate limit, not treated as dead source)`);
        } else {
          fail(`REMOTE FAIL ${res.status}: ${u}`);
        }
      } catch (e) {
        fail(`REMOTE ERR: ${u} -> ${e.message}`);
      }
    }
  }
}

if (!process.exitCode) {
  const note = rateLimitedCount > 0 ? ` (${rateLimitedCount} RATE_LIMITED warning(s))` : "";
  console.log(`ALL PROMPT PACK VALIDATIONS PASSED${note}.`);
} else {
  console.error("PROMPT PACK VALIDATION FAILED.");
}
