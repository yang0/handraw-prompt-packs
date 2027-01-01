import fs from "node:fs";
import path from "node:path";

const UPSTREAM_OWNER = "paipiange2";
const UPSTREAM_REPO = "motion-prompt-zh";
const UPSTREAM_BRANCH = "main";
const RAW_BASE = `https://raw.githubusercontent.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}/${UPSTREAM_BRANCH}`;
const SITE_BASE = "https://paipiange2.github.io/motion-prompt-zh";

const PACKS = [
  "motion",
  "camera",
  "ui",
  "lp",
  "photo",
  "motion2",
  "lp2",
  "camera2",
  "artstyle",
  "diagram",
  "lp3",
];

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

function modelHintForPack(packId) {
  if (packId === "artstyle") return "AI 绘图画风";
  if (packId === "photo") return "摄影与布光";
  if (packId === "diagram") return "信息图与图表";
  if (packId === "camera" || packId === "camera2") return "运镜与视频转场";
  return "动效 / UI / 视频提示词";
}

function buildPrompt(globalId, packId, zhName, enName, meaningZh, specZh, useZh) {
  const lines = [
    `请参考 Motion Prompt #${globalId}，为我的项目制作「${zhName}」（${enName}）。`,
  ];
  if (meaningZh) lines.push(`效果：${meaningZh}`);
  if (specZh.length) {
    lines.push("参考示例的实现步骤：", ...specZh.map((s) => `- ${s}`));
  }
  if (useZh) lines.push(`适用场景：${useZh}`);
  lines.push(
    "",
    "保留参考实现中的形态、节奏和缓动参数，文字、配色和素材按我的项目调整。",
    `动态示例：${SITE_BASE}/#${globalId}`,
    `参考代码：${SITE_BASE}/api/v1/zh-Hans/e/${globalId}.txt`,
  );
  if (packId !== "artstyle") {
    lines.push(`共用函数：${SITE_BASE}/api/v1/kit/${packId}.js`);
  }
  return lines.join("\n");
}

async function fetchText(relPath) {
  const url = `${RAW_BASE}/${relPath}`;
  const res = await fetch(url, { headers: { "User-Agent": "handraw-prompt-packs-sync" } });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  return (await res.text()).replace(/^\uFEFF/, "");
}

async function main() {
  const catalogTsv = await fetchText("api/v1/zh-Hans/catalog.tsv");
  const packMetas = await Promise.all(
    PACKS.map(async (packId) => JSON.parse(await fetchText(`packs/${packId}/meta.json`))),
  );

  // Map pack:title/index from upstream catalog.tsv to preserve exact #001..#264 IDs.
  const idByPackOrder = new Map();
  const packCounter = new Map();
  for (const rawLine of catalogTsv.split(/\r?\n/)) {
    if (!rawLine || rawLine.startsWith("#")) continue;
    const cols = rawLine.split("\t");
    if (cols.length < 4) continue;
    const [globalId, packId] = cols;
    const idx = packCounter.get(packId) || 0;
    packCounter.set(packId, idx + 1);
    idByPackOrder.set(`${packId}:${idx}`, globalId.trim());
  }

  const categories = [];
  const items = [];
  for (const meta of packMetas) {
    const packId = meta.pack;
    const packTitleZh = meta.title?.["zh-Hans"] || meta.title?.en || packId;
    const packTitleEn = meta.title?.en || packId;
    const subCatMap = new Map();
    for (const sc of meta.categories || []) {
      subCatMap.set(sc.slug, sc["zh-Hans"] || sc.en || sc.slug);
    }

    categories.push({
      id: packId,
      name: packTitleZh,
      nameEn: packTitleEn,
    });

    (meta.elements || []).forEach((el, idx) => {
      const globalId = idByPackOrder.get(`${packId}:${idx}`);
      if (!globalId) {
        throw new Error(`Missing global ID for ${packId}:${idx} (${el.slug})`);
      }
      const zhName = String(el.name?.["zh-Hans"] || el.name?.en || el.slug).trim();
      const enName = String(el.name?.en || "").trim();
      const meaningZh = String(el.meaning?.["zh-Hans"] || el.meaning?.en || "").trim();
      const summaryZh = String(el.summary?.["zh-Hans"] || el.summary?.en || meaningZh).trim();
      const useZh = String(el.use?.["zh-Hans"] || el.use?.en || "").trim();
      const specZh = Array.isArray(el.spec?.["zh-Hans"]) && el.spec["zh-Hans"].length
        ? el.spec["zh-Hans"].map((s) => String(s).trim()).filter(Boolean)
        : [];
      const subCatZh = subCatMap.get(el.category) || "";
      const tags = mergeUnique([subCatZh], el.tags);

      const item = {
        id: `mp-${globalId}`,
        type: "template",
        title: zhName,
        titleEn: enName,
        category: packId,
        categoryName: packTitleZh,
        prompt: buildPrompt(globalId, packId, zhName, enName, meaningZh, specZh, useZh),
        promptPreview: summaryZh || meaningZh,
        author: "Shohei Ohtaki / paipiange2",
        sourceUrl: `${SITE_BASE}/#${globalId}`,
        modelHint: modelHintForPack(packId),
        meta: {
          description: meaningZh,
          useWhen: useZh,
          guidance: specZh,
          anchor: String(el.slug || "").trim(),
        },
      };
      if (tags.length) item.tags = tags;
      if (packId === "artstyle" && el.no) {
        item.image = `packs/artstyle/img/style-${String(el.no).padStart(2, "0")}.webp`;
      }
      items.push(item);
    });
  }

  const manifest = {
    format: 1,
    kind: "prompt-pack",
    id: "motion-prompt-zh",
    version: new Date().toISOString().slice(0, 10).replace(/-/g, "."),
    name: "Motion Prompt 中文动效与视觉提示词库",
    nameEn: "Motion Prompt ZH",
    description: `基于 Shohei Ohtaki 开源 motion-prompt（MIT）整理汉化的 ${items.length} 条视觉与动效提示词，覆盖 11 个专题（动态图形、运镜转场、UI、网页动效、摄影布光、绘画画风与图表图解），含 24 张画风实拍预览图与实时示例外链。`,
    badge: `${items.length} 条中文提示词`,
    author: "Shohei Ohtaki / paipiange2",
    license: "MIT",
    homepage: `https://github.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}`,
    upstreamUrl: `https://github.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}`,
    attribution: `${UPSTREAM_REPO} by Shohei Ohtaki / ${UPSTREAM_OWNER} (https://github.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}, based on https://github.com/showheyohtaki/motion-prompt) — MIT License.`,
    localOnly: true,
    modelTags: ["中文提示词", "动效与视频", "运镜转场", "UI 设计", "绘画画风", "图表图解"],
    imageMirrors: {
      jsdelivr: `https://cdn.jsdelivr.net/gh/${UPSTREAM_OWNER}/${UPSTREAM_REPO}@${UPSTREAM_BRANCH}/`,
      github: `https://raw.githubusercontent.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}/${UPSTREAM_BRANCH}/`,
    },
    categories,
    items,
  };

  const outDir = path.resolve("packs");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "motion-prompt-zh.json");
  const encoded = JSON.stringify(manifest);
  fs.writeFileSync(outPath, encoded, "utf8");
  const sizeKB = (Buffer.byteLength(encoded, "utf8") / 1024).toFixed(1);
  console.log(`Wrote ${outPath}: ${items.length} items across ${categories.length} packs (${sizeKB} KB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
