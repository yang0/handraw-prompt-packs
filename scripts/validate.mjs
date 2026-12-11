import fs from "node:fs";
import path from "node:path";

const checkRemote = process.argv.includes("--check-remote");

function fail(msg) {
  console.error("FAIL:", msg);
  process.exitCode = 1;
}

const indexPath = path.resolve("index.json");
const idx = JSON.parse(fs.readFileSync(indexPath, "utf8"));
if (idx.format !== 1) fail("index.json format must be 1");
if (!Array.isArray(idx.packs) || idx.packs.length === 0) fail("index.json packs must be non-empty");

const seenIds = new Set();
for (const p of idx.packs || []) {
  if (!p.id || !/^[a-z0-9][a-z0-9_-]{0,60}$/.test(p.id)) fail(`invalid pack id: ${p.id}`);
  if (seenIds.has(p.id)) fail(`duplicate pack id: ${p.id}`);
  seenIds.add(p.id);
  if (!p.name) fail(`missing name for ${p.id}`);
  if (!p.source?.url) fail(`missing source.url for ${p.id}`);

  const localManifest = path.resolve("packs", `${p.id}.json`);
  if (fs.existsSync(localManifest)) {
    const raw = fs.readFileSync(localManifest, "utf8");
    const size = Buffer.byteLength(raw, "utf8");
    const m = JSON.parse(raw);
    if (m.format !== 1 || m.id !== p.id) fail(`manifest id/format mismatch in ${localManifest}`);
    if (!Array.isArray(m.items) || m.items.length === 0) fail(`empty items in ${localManifest}`);
    if (size > 1000 * 1024) {
      console.warn(`WARN: ${localManifest} is ${(size / 1024).toFixed(1)} KB (> 1000 KB may trigger Gitee raw login wall)`);
    } else {
      console.log(`OK: ${p.id} (${m.items.length} items, ${(size / 1024).toFixed(1)} KB)`);
    }
  }
}

if (checkRemote) {
  for (const p of idx.packs || []) {
    const urls = [p.source.url, ...Object.values(p.source.mirrors || {})].filter(Boolean);
    for (const u of urls) {
      try {
        const res = await fetch(u, { method: "HEAD", headers: { "User-Agent": "handraw-prompt-packs-validator" } });
        console.log(`REMOTE ${res.status}: ${u}`);
      } catch (e) {
        console.warn(`REMOTE ERR: ${u} -> ${e.message}`);
      }
    }
  }
}

if (!process.exitCode) {
  console.log("ALL PROMPT PACK VALIDATIONS PASSED.");
}
