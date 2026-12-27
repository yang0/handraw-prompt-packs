import fs from "node:fs";
import path from "node:path";

const UPSTREAM_OWNER = "VigoZhao";
const UPSTREAM_REPO = "AI-Visual-Prompt-Cookbook";
const UPSTREAM_BRANCH = "main";
const RAW_BASE = `https://raw.githubusercontent.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}/${UPSTREAM_BRANCH}`;
const SITE_BASE = "https://prompts.vigocreativeai.com/site";
const CONCURRENCY = 16;

const CATEGORY_MAP = {
  "Photo + Doodle": { id: "photo-doodle", name: "摄影与涂鸦" },
  "Zine + Collage": { id: "zine-collage", name: "杂志与拼贴" },
  "Type Posters": { id: "type-posters", name: "字体海报" },
  "Travel + City": { id: "travel-city", name: "旅行与城市" },
  "Editorial + Minimal": { id: "editorial-minimal", name: "极简与编辑排版" },
  "Product + Campaign": { id: "product-campaign", name: "产品与商业海报" },
};

const NSFW_RE =
  /\b(nsfw|nude|nudity|naked|topless|nipple|lingerie|bikini|underwear|panties|erotic|fetish|bdsm|porn|hentai|ecchi|r18|18\+|cleavage|boudoir|lewd|gore|gory|decapitat\w*|suicide|self-harm|dismember\w*)\b/i;

function slugifyCategory(raw) {
  return (
    String(raw || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "other"
  );
}

const META_TOKEN =
  "(?:\\{STYLE_FIDELITY_ANCHORS\\}|\\{SOURCE_CONTENT_TO_AVOID\\}|\\{NEGATIVE_PROMPT\\})";

function cleanPromptTemplate(tpl) {
  let p = String(tpl || "").replace(/\r\n/g, "\n").trim();
  // 1. Inline list continuation: "Avoid: {SOURCE_CONTENT_TO_AVOID}; no logos" -> "Avoid: no logos".
  p = p.replace(new RegExp(`${META_TOKEN}\\s*[;,]\\s*`, "g"), "");
  // 2. Bullet item under an Avoid heading.
  p = p.replace(
    new RegExp(`^[ \\t]*Avoid:\\s*\\n[ \\t]*-[ \\t]*${META_TOKEN}[ \\t]*\\n?`, "gim"),
    "",
  );
  p = p.replace(new RegExp(`^[ \\t]*-[ \\t]*${META_TOKEN}[ \\t]*\\n?`, "gm"), "");
  // 3. Lead-in sentence/header ending with ":" (same line or preceding line) before a meta token.
  //    Loop so adjacent clauses (e.g. "Style anchors: {A} Exclude: {B}") are both removed cleanly.
  const leadColonRe = new RegExp(
    `(^|[.!?][ \\t]+|\\n)([^\\n.!?\\{\\}]*?:)[ \\t]*(?:\\n[ \\t]*)?${META_TOKEN}[ \\t]*\\.?(?=[ \\t]*(?:\\n|$|[A-Z]))`,
    "g",
  );
  let prev;
  do {
    prev = p;
    p = p.replace(leadColonRe, (_m, prefix) => prefix);
  } while (p !== prev);
  // 4. Same-line clause without colon like "Preserve these {STYLE_FIDELITY_ANCHORS}."
  const leadNoColonRe = new RegExp(
    `(^|[.!?][ \\t]+|\\n)([^\\n.!?\\{\\}]*?)[ \\t]+${META_TOKEN}[ \\t]*\\.`,
    "g",
  );
  do {
    prev = p;
    p = p.replace(leadNoColonRe, (_m, prefix) => prefix);
  } while (p !== prev);
  // 5. Standalone meta token on its own line, then any remaining bare fallback.
  p = p.replace(new RegExp(`^[ \\t]*${META_TOKEN}[ \\t]*\\.?[ \\t]*\\n?`, "gm"), "");
  p = p.replace(new RegExp(`[ \\t]*${META_TOKEN}[ \\t]*`, "g"), " ");
  // 6. Drop standalone meta-heading sentences left empty after removing their body.
  p = p.replace(
    /^[ \t]*(?:STYLE FIDELITY (?:IS THE FIRST PRIORITY|TAKES PRIORITY OVER NOVELTY)|(?:LITERAL )?SOURCE CONTENT MUST CHANGE)\.?[ \t]*$/gim,
    "",
  );
  p = p
    .replace(/[ \t]+\./g, ".")
    .replace(/\.{2,}/g, ".")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/^[ \t]+/gm, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return p;
}

async function fetchText(relPath) {
  const url = `${RAW_BASE}/${relPath}`;
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "handraw-prompt-packs-sync" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
      return (await res.text()).replace(/^\uFEFF/, "");
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }
  throw lastErr;
}

async function fetchAllStyleJsons(slugs) {
  const results = new Array(slugs.length);
  let nextIdx = 0;
  async function worker() {
    while (nextIdx < slugs.length) {
      const i = nextIdx++;
      results[i] = JSON.parse(await fetchText(`styles/${slugs[i]}/style.json`));
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  return results;
}

async function main() {
  const [catalogRaw, stylesDataRaw] = await Promise.all([
    fetchText("data/catalog.json"),
    fetchText("site/styles-data.js"),
  ]);
  const catalog = JSON.parse(catalogRaw);
  const stylesData = JSON.parse(
    stylesDataRaw
      .replace(/^window\.COOKBOOK_STYLES\s*=\s*/, "")
      .replace(/;\s*$/, ""),
  );
  const sdBySlug = new Map(
    (stylesData.styles || []).map((s) => [String(s.slug || "").trim(), s]),
  );
  const featuredSet = new Set(
    (catalog.featured || []).map((f) => (typeof f === "string" ? f : f.slug)),
  );

  const entries = (catalog.styles || []).filter((e) => e && e.slug);
  const styleDocs = await fetchAllStyleJsons(entries.map((e) => e.slug));

  const seenCats = new Map();
  const items = [];
  let droppedNsfw = 0;
  let skippedEmpty = 0;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const s = styleDocs[i];
    const slug = String(entry.slug).trim();
    const prompt = cleanPromptTemplate(s.prompt_template);
    if (!prompt) {
      skippedEmpty++;
      continue;
    }

    const meta = sdBySlug.get(slug) || {};
    const title = String(s.style_name || meta.name || slug).trim();
    const summaryZh = String(
      entry.summary_i18n?.["zh-CN"] || entry.summary || s.style_summary || "",
    ).trim();

    // Defensive SFW check over positive content only (exclude negative_prompt/avoid lists).
    const positiveText = [title, slug, summaryZh, s.style_summary, prompt].join("\n");
    if (NSFW_RE.test(positiveText)) {
      droppedNsfw++;
      console.warn(`Dropped NSFW-matched style: ${slug}`);
      continue;
    }

    const rawCat = String(s.category || meta.category || "Other").trim();
    const mappedCat = CATEGORY_MAP[rawCat] || {
      id: slugifyCategory(rawCat),
      name: rawCat,
    };
    if (!seenCats.has(mappedCat.id)) {
      seenCats.set(mappedCat.id, {
        id: mappedCat.id,
        name: mappedCat.name,
        nameEn: rawCat,
      });
    }

    const item = {
      id: slug,
      type: "template",
      title,
      category: mappedCat.id,
      prompt,
      promptPreview: summaryZh,
      image: `assets/thumbs/${slug}-16x9.webp`,
      sourceUrl: `${SITE_BASE}/styles/${slug}/`,
    };
    if (Array.isArray(meta.tags) && meta.tags.length) {
      item.tags = meta.tags.map((t) => String(t).trim()).filter(Boolean);
    }
    if (featuredSet.has(slug)) {
      item.featured = true;
    }
    items.push(item);
  }

  const orderedCatIds = Object.values(CATEGORY_MAP).map((c) => c.id);
  const categories = [...seenCats.values()].sort((a, b) => {
    const ai = orderedCatIds.indexOf(a.id);
    const bi = orderedCatIds.indexOf(b.id);
    if (ai === -1 && bi === -1) return a.id.localeCompare(b.id);
    if (ai === -1) return 1;
    if (bi === -1) return -1;
    return ai - bi;
  });

  const manifest = {
    format: 1,
    kind: "prompt-pack",
    id: "ai-visual-prompt-cookbook",
    version: new Date().toISOString().slice(0, 10).replace(/-/g, "."),
    name: "AI Visual Prompt Cookbook 视觉风格模板库",
    nameEn: "AI Visual Prompt Cookbook",
    description: `精选自 VigoZhao/AI-Visual-Prompt-Cookbook 的 ${items.length} 套结构化视觉风格提示词模板（6 大类，全部附中文摘要与变量占位符）。提示词内容遵循 CC BY 4.0（署名 @VigoCreativeAI），代码与文档遵循 MIT；预览图仅直连上游作视觉参考，不在本仓转存。`,
    badge: `${items.length} 风格模板 · 6 大类`,
    author: "VigoZhao (@VigoCreativeAI)",
    license: "CC-BY-4.0 (prompts) / MIT (code & docs)",
    attribution:
      "Prompt content from VigoZhao/AI-Visual-Prompt-Cookbook is licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/) with credit to @VigoCreativeAI (https://x.com/VigoCreativeAI). Code, scripts, and docs are MIT. Preview images are loaded directly from upstream as visual references only and are not mirrored in this repository.",
    homepage: `https://github.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}`,
    upstreamUrl: `https://github.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}`,
    localOnly: true,
    modelTags: ["GPT Image 2", "Nano Banana Pro", "Midjourney", "中文摘要", "结构化模板"],
    imageMirrors: {
      jsdelivr: `https://cdn.jsdelivr.net/gh/${UPSTREAM_OWNER}/${UPSTREAM_REPO}@${UPSTREAM_BRANCH}/`,
      github: `https://raw.githubusercontent.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}/${UPSTREAM_BRANCH}/`,
    },
    categories,
    items,
  };

  const outDir = path.resolve("packs");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "ai-visual-prompt-cookbook.json");
  // Minify JSON to stay comfortably below Gitee's 1 MB anonymous raw file limit.
  const encoded = JSON.stringify(manifest);
  fs.writeFileSync(outPath, encoded, "utf8");
  const sizeBytes = Buffer.byteLength(encoded, "utf8");
  const sizeKB = (sizeBytes / 1024).toFixed(1);
  console.log(
    `Wrote ${outPath}: ${items.length} items across ${categories.length} categories (${sizeBytes} B / ${sizeKB} KiB; droppedNsfw=${droppedNsfw}, skippedEmpty=${skippedEmpty})`,
  );
  if (sizeBytes > 1000 * 1024) {
    throw new Error(`Manifest exceeds 1000 KiB limit: ${sizeBytes} B`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
