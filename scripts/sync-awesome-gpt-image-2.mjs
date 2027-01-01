import fs from "node:fs";
import path from "node:path";

const UPSTREAM_OWNER = "freestylefly";
const UPSTREAM_REPO = "awesome-gpt-image-2";
const UPSTREAM_BRANCH = "main";
const RAW_BASE = `https://raw.githubusercontent.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}/${UPSTREAM_BRANCH}`;

function slugifyCategory(raw) {
  const s = String(raw || "").trim().toLowerCase().replace(/^cat-/, "");
  const out = s.replace(/[^a-z0-9\u4e00-\u9fff]+/g, "-").replace(/^-+|-+$/g, "");
  return out || "other";
}

function mergeUnique(...lists) {
  const seen = new Set();
  const out = [];
  for (const list of lists) {
    for (const raw of list || []) {
      const s = String(raw || "").trim();
      if (!s) continue;
      const k = s.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(s);
    }
  }
  return out;
}

function buildTemplatePrompt(title, desc, useWhen, guidance, pitfalls) {
  const lines = [`【模板主题】${title}`, "【画面目标】[SUBJECT]"];
  if (desc) lines.push(`【定位】${desc}`);
  if (useWhen) lines.push(`【适用场景】${useWhen}`);
  if (guidance?.length) {
    lines.push("", "【核心规范】", ...guidance.map((g) => `- ${g}`));
  }
  if (pitfalls?.length) {
    lines.push("", "【避坑要求】", ...pitfalls.map((p) => `- ${p}`));
  }
  return lines.join("\n").trim();
}

async function fetchJSON(relPath) {
  const url = `${RAW_BASE}/${relPath}`;
  const res = await fetch(url, { headers: { "User-Agent": "handraw-prompt-packs-sync" } });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  const text = (await res.text()).replace(/^\uFEFF/, "");
  return JSON.parse(text);
}

async function main() {
  const [casesDoc, styleDoc] = await Promise.all([
    fetchJSON("data/cases.json"),
    fetchJSON("data/style-library.json"),
  ]);

  const catByValue = new Map();
  const categories = [];
  for (const c of styleDoc.categories || []) {
    const id = slugifyCategory(c.id || c.value);
    const cat = {
      id,
      name: c.title?.zh || c.title?.en || c.value || id,
      nameEn: c.title?.en || c.value || "",
      description: c.description?.zh || c.description?.en || "",
    };
    categories.push(cat);
    if (c.value) catByValue.set(c.value.toLowerCase(), cat);
    catByValue.set(id.toLowerCase(), cat);
  }

  const resolveCat = (raw) => {
    const k = String(raw || "").trim().toLowerCase();
    if (catByValue.has(k)) return catByValue.get(k);
    const id = slugifyCategory(raw);
    return { id, name: String(raw || "其他案例").trim() || "其他案例" };
  };

  const items = [];
  for (const c of casesDoc.cases || []) {
    const cid = String(c.id ?? "").trim();
    if (!cid) continue;
    const cat = resolveCat(c.category);
    const imgRel = String(c.image || "").trim().replace(/^\/+/, "");
    const tags = mergeUnique(c.styles, c.scenes);
    const item = {
      id: `case-${cid}`,
      title: String(c.title || c.imageAlt || `Case #${cid}`).trim(),
      category: cat.id,
      prompt: String(c.prompt || "").trim(),
      image: imgRel,
    };
    if (tags.length) item.tags = tags;
    if (c.sourceLabel) item.author = String(c.sourceLabel).trim();
    if (c.sourceUrl) item.sourceUrl = String(c.sourceUrl).trim();
    if (c.featured) item.featured = true;
    items.push(item);
  }

  for (const t of styleDoc.templates || []) {
    const tid = String(t.id || "").trim();
    if (!tid) continue;
    const cat = resolveCat(t.category);
    const zhTitle = t.title?.zh || t.title?.en || tid;
    const desc = t.description?.zh || t.description?.en || "";
    const useWhen = t.useWhen?.zh || t.useWhen?.en || "";
    const guidance = t.guidance?.zh?.length ? t.guidance.zh : (t.guidance?.en || []);
    const pitfalls = t.pitfalls?.zh?.length ? t.pitfalls.zh : (t.pitfalls?.en || []);
    items.push({
      id: `tpl-${tid}`,
      type: "template",
      title: zhTitle,
      titleEn: t.title?.en || "",
      category: cat.id,
      categoryName: cat.name,
      tags: mergeUnique(t.tags, t.styles, t.scenes),
      prompt: buildTemplatePrompt(zhTitle, desc, useWhen, guidance, pitfalls),
      image: String(t.cover || "").trim().replace(/^\/+/, ""),
      author: UPSTREAM_OWNER,
      sourceUrl: `https://github.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}/blob/${UPSTREAM_BRANCH}/docs/templates.md#${encodeURIComponent(t.anchor || tid)}`,
      modelHint: "GPT Image 2 模板",
      meta: { description: desc, useWhen, guidance, pitfalls, anchor: t.anchor || "" },
    });
  }

  const caseCount = (casesDoc.cases || []).length;
  const tplCount = (styleDoc.templates || []).length;
  const manifest = {
    format: 1,
    kind: "prompt-pack",
    id: "awesome-gpt-image-2",
    version: new Date().toISOString().slice(0, 10).replace(/-/g, "."),
    name: "GPT Image 2 提示词与案例库",
    nameEn: "Awesome GPT Image 2",
    description: `开源高星 GPT Image 2 / 2.5 提示词案例与工业级模板库，共 ${caseCount} 条案例与 ${tplCount} 套结构化模板，支持变量占位符一键做同款。`,
    badge: `${caseCount} 案例 · ${tplCount} 模板`,
    author: UPSTREAM_OWNER,
    license: "MIT",
    homepage: `https://github.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}`,
    upstreamUrl: `https://github.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}`,
    attribution: `${UPSTREAM_REPO} by ${UPSTREAM_OWNER} (https://github.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}) — MIT License.`,
    localOnly: true,
    modelTags: ["GPT Image 2", "GPT Image 2.5", "通用多模态"],
    imageMirrors: {
      jsdelivr: `https://cdn.jsdelivr.net/gh/${UPSTREAM_OWNER}/${UPSTREAM_REPO}@${UPSTREAM_BRANCH}/data/`,
      github: `https://raw.githubusercontent.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}/${UPSTREAM_BRANCH}/data/`,
    },
    categories,
    items,
  };

  const outDir = path.resolve("packs");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "awesome-gpt-image-2.json");
  // Minify JSON so manifest stays comfortably under Gitee's 1 MB anonymous raw file limit.
  const encoded = JSON.stringify(manifest);
  fs.writeFileSync(outPath, encoded, "utf8");
  const sizeKB = (Buffer.byteLength(encoded, "utf8") / 1024).toFixed(1);
  console.log(`Wrote ${outPath}: ${caseCount} cases + ${tplCount} templates = ${items.length} items (${sizeKB} KB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
