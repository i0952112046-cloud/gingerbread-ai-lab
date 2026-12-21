// ==========================================================================
// 三分力學七分甜 — 通用多量體 3D 建築藍圖 Schema、AI 提示詞與安全正規化引擎
// 純 ES Module（無瀏覽器 DOM 依賴），同時供前端與 Netlify Functions 雲端 AI 共用！
// ==========================================================================

export const VALID_ARCHETYPES = [
  'gable', 'aframe', 'igloo', 'step_pyramid', 'lighthouse',
  'pagoda', 'castle', 'church', 'geodesic', 'steep', 'shed', 'flat'
];

export const VALID_VOLUME_KINDS = [
  'box', 'cylinder', 'dome', 'sphere', 'step_pyramid', 'aframe', 'arch_bridge'
];

export const VALID_VOLUME_ROOFS = [
  'none', 'flat', 'gable', 'steep', 'shed', 'cone', 'pyramid', 'dome', 'lantern', 'pagoda_tier', 'bell_spire'
];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function clampNum(v, min, max, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

/**
 * 建構給多模態 AI（Gemini Vision）的結構化藍圖拆解 Prompt
 */
export function buildMultimodalBlueprintPrompt() {
  return `你是「三分力學七分甜－烘焙師的糖霜建築師的藍圖」國高中生成式AI薑餅屋跨域課程的首席建築結構 AI 助教。
課程實體規範：
1. 牆體、塔身、山牆皆以統一規格薑餅磚（3.0 × 1.5 × 1.0 cm）逐塊砌築；大面積屋頂板、尖帽、飛簷由學生自製餅片覆蓋（不計磚數）。
2. 成品必須完全放進 19.5 × 19.5 × 30.0 cm（長×寬×高）的保護盒內。
3. 底板左右（X 軸兩側）各內縮 3.0 cm 為 ZH-VB60S 機械振動測試系統的夾具禁建區，因此整體建築物在 X 軸寬度必須控制在 -6.0 cm ～ +6.0 cm（總寬 ≤ 12.0 cm），Z 軸深度在 -7.5 cm ～ +7.5 cm（總深 ≤ 15.0 cm），總高度（含屋頂）≤ 28.0 cm！

【核心任務：任意造型多量體 3D 拆解】
請仔細觀察學生上傳的薑餅屋手繪稿或 AI 概念圖，不論它是多塔城堡、東方飛簷紀念堂、海港燈塔加小屋、太空基地、樹屋、雙塔天橋、L型別墅、金字塔或任何天馬行空的創意造型，請將圖中主要建築主體拆解成 1～8 個可精準組合的 3D 基本結構量體（customBlueprint.volumes），讓 3D 逐磚引擎能用真實 3×1.5×1 cm 磚塊拼出神似原圖的立體模型！

請回傳嚴格的 JSON 格式（不要包含 markdown 程式碼圍欄）：
{
  "title": "為作品取一個有創意的簡短中文名稱（10字內）",
  "width": 數字(6到12之間的1.5倍數，整體建築最大寬度cm),
  "depth": 數字(6到15之間的1.5倍數，整體建築最大深度cm),
  "wallHeight": 整數(7到21之間，主要牆體參考高度cm),
  "roofType": "從以下12種挑選最接近的大類代碼：gable, aframe, igloo, step_pyramid, lighthouse, pagoda, castle, church, geodesic, steep, shed, flat",
  "roofReason": "18字內簡短說明造型特徵",
  "roofWeight": "light" 或 "medium" 或 "heavy",
  "bondType": "running" 或 "stack",
  "openingRatio": 整數(15到50，正面門窗開孔率%),
  "symmetry": "symmetric" 或 "asymmetric",
  "customBlueprint": {
    "summary": "用25字內概述拆解出的3D量體組成，例如：底座台階＋主殿＋雙層藍瓦飛簷、或中央大廳＋四角圓塔＋前門廊",
    "volumes": [
      {
        "label": "量體中文名稱（如：中央主殿、左前圓塔、入口拱門）",
        "kind": "box | cylinder | dome | sphere | step_pyramid | aframe | arch_bridge",
        "x": 數字(-5.5到5.5，中心X座標cm，左負右正),
        "y": 數字(0到18，底部起始高度cm，貼地為0，疊加在別的量體上方則填下層頂部高度),
        "z": 數字(-6.5到6.5，中心Z座標cm，前正後負),
        "w": 數字(2.2到12，X向寬度cm；適用 box/step_pyramid/aframe/arch_bridge),
        "d": 數字(2.2到15，Z向深度cm；適用 box/step_pyramid/aframe/arch_bridge),
        "h": 數字(1.5到20，牆體或主體高度cm，不含屋頂),
        "rBottom": 數字(1.3到5.8，底部半徑cm；適用 cylinder/dome/sphere),
        "rTop": 數字(1.0到5.5，頂部半徑cm；適用 cylinder，可做出下寬上窄錐柱),
        "tiers": 整數(3到5；僅 step_pyramid 使用),
        "roof": "none | flat | gable | steep | shed | cone | pyramid | dome | lantern | pagoda_tier | bell_spire",
        "roofHeight": 數字(0到8，該量體屋頂高度cm；若 roof 為 none 則填 0),
        "roofColor": "6碼HEX色碼，依圖中屋頂真實顏色填寫（如藍瓦 #1B4E89、金頂 #F4C44E、紅綠燈塔頂 #C94A38、餅乾原色 #C97B42、威化尖塔 #DCA05A、白雪 #F6F1E7）",
        "hasDoor": 布林值(此量體正面是否開門),
        "windows": 整數(0到3，此量體正面或側面窗戶數量)
      }
    ]
  },
  "aiNote": "用繁體中文給國高中生一段 65~110 字的具體評析：先肯定設計亮點與多量體特色，再指出用 3×1.5×1cm 磚塊砌築、放進 19.5×19.5×30cm 限界（左右內縮 3cm 夾具區）並上 ZH-VB60S 振動台測試時最關鍵的抗震弱點與改良方向。"
}

拆解黃金準則：
- 務必忽略背景的聖誕樹、餐桌、裝飾小雪人或散景，只拆解「薑餅屋建築本體」的主要量體！
- 底座台階、主廳、側翼、圓塔、鐘樓、拱門入口、天橋都可以各自作為一個 volume，確保它們在空間上彼此相鄰或正確堆疊（不要懸空浮在半空）。
- 多塔城堡請用 1 個中央 box 主殿 ＋ 2~4 個角落 cylinder（配 cone 尖頂）；燈塔請用下寬上窄 cylinder（配 lantern 燈室）＋ 若旁有小屋可加 1 個 box；東方亭台請用底座 box ＋ 收斂主殿 box（配 pagoda_tier 雙層飛簷與藍瓦色碼）；冰屋請用 dome ＋ 前方 arch_bridge 隧道；球屋請用小 cylinder 底座 ＋ 上方 sphere。`;
}

/**
 * 嚴格驗證並正規化 AI 產生的多量體藍圖，確保：
 * 1. 所有欄位數值安全合法（絕不會讓 Three.js 出現 NaN 或無限大）
 * 2. 自動居中並等比縮放進課程規範空間（W ≤ 12 cm, D ≤ 15 cm, H ≤ 27.5 cm）
 */
export function sanitizeCustomBlueprint(rawBp) {
  if (!rawBp || !Array.isArray(rawBp.volumes) || rawBp.volumes.length === 0) {
    return null;
  }

  const cleaned = [];
  for (const raw of rawBp.volumes.slice(0, 8)) {
    if (!raw || typeof raw !== 'object') continue;
    const kind = VALID_VOLUME_KINDS.includes(raw.kind) ? raw.kind : 'box';
    const roof = VALID_VOLUME_ROOFS.includes(raw.roof) ? raw.roof : (kind === 'box' ? 'gable' : 'none');

    const isRadial = kind === 'cylinder' || kind === 'dome' || kind === 'sphere';
    const rBottom = clampNum(raw.rBottom ?? (Number(raw.w) / 2), 1.3, 6.0, 2.5);
    const rTop = kind === 'cylinder'
      ? clampNum(raw.rTop ?? rBottom * 0.85, 1.0, rBottom * 1.15, rBottom * 0.85)
      : rBottom;

    const w = isRadial ? rBottom * 2 : clampNum(raw.w, 2.2, 12.0, 6.0);
    const d = isRadial ? rBottom * 2 : clampNum(raw.d, 2.2, 15.0, 6.0);
    const h = clampNum(raw.h, 1.5, 22.0, 8.0);
    const roofHeight = roof === 'none'
      ? 0
      : clampNum(raw.roofHeight, 0.5, 9.0, roof === 'flat' ? 0.8 : 3.5);
    const roofColor = typeof raw.roofColor === 'string' && HEX_COLOR_RE.test(raw.roofColor.trim())
      ? raw.roofColor.trim()
      : (roof === 'pagoda_tier' ? '#1B4E89' : (roof === 'lantern' ? '#C94A38' : '#C97B42'));

    cleaned.push({
      label: String(raw.label || '建築量體').slice(0, 16),
      kind,
      x: clampNum(raw.x, -8, 8, 0),
      y: clampNum(raw.y, 0, 22, 0),
      z: clampNum(raw.z, -9, 9, 0),
      w: Math.round(w * 10) / 10,
      d: Math.round(d * 10) / 10,
      h: Math.round(h * 10) / 10,
      rBottom: Math.round(rBottom * 10) / 10,
      rTop: Math.round(rTop * 10) / 10,
      tiers: Math.round(clampNum(raw.tiers, 2, 6, 4)),
      roof,
      roofHeight: Math.round(roofHeight * 10) / 10,
      roofColor,
      hasDoor: Boolean(raw.hasDoor),
      windows: Math.round(clampNum(raw.windows, 0, 3, 0))
    });
  }

  if (cleaned.length === 0) return null;

  // 計算包絡盒，並對 X/Z 居中、必要時等比縮小以確保符合 12 × 15 × 27.5 cm 安全建築包絡！
  let minX = Infinity, maxX = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  let minY = Infinity, maxY = 0;

  for (const v of cleaned) {
    const halfX = (v.kind === 'cylinder' || v.kind === 'dome' || v.kind === 'sphere')
      ? Math.max(v.rBottom, v.rTop)
      : v.w * 0.5;
    const halfZ = (v.kind === 'cylinder' || v.kind === 'dome' || v.kind === 'sphere')
      ? Math.max(v.rBottom, v.rTop)
      : v.d * 0.5;
    minX = Math.min(minX, v.x - halfX);
    maxX = Math.max(maxX, v.x + halfX);
    minZ = Math.min(minZ, v.z - halfZ);
    maxZ = Math.max(maxZ, v.z + halfZ);
    minY = Math.min(minY, v.y);
    maxY = Math.max(maxY, v.y + v.h + v.roofHeight);
  }

  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const spanX = Math.max(2, maxX - minX);
  const spanZ = Math.max(2, maxZ - minZ);
  const spanY = Math.max(3, maxY - Math.max(0, minY));

  const scaleX = spanX > 12.0 ? (11.8 / spanX) : 1.0;
  const scaleZ = spanZ > 15.0 ? (14.6 / spanZ) : 1.0;
  const scaleXZ = Math.min(scaleX, scaleZ);
  const scaleY = spanY > 26.5 ? (26.0 / spanY) : 1.0;
  const yShift = minY > 0.2 ? minY : 0;

  const normalized = cleaned.map((v) => {
    const isRadial = v.kind === 'cylinder' || v.kind === 'dome' || v.kind === 'sphere';
    const nextRBot = Math.max(1.25, Math.round(v.rBottom * scaleXZ * 10) / 10);
    const nextRTop = Math.max(1.0, Math.round(v.rTop * scaleXZ * 10) / 10);
    return {
      ...v,
      x: Math.round((v.x - cx) * scaleXZ * 10) / 10,
      z: Math.round((v.z - cz) * scaleXZ * 10) / 10,
      y: Math.max(0, Math.round((v.y - yShift) * scaleY * 10) / 10),
      w: isRadial ? nextRBot * 2 : Math.max(2.0, Math.round(v.w * scaleXZ * 10) / 10),
      d: isRadial ? nextRBot * 2 : Math.max(2.0, Math.round(v.d * scaleXZ * 10) / 10),
      h: Math.max(1.5, Math.round(v.h * scaleY * 10) / 10),
      rBottom: nextRBot,
      rTop: nextRTop,
      roofHeight: v.roof === 'none' ? 0 : Math.max(0.5, Math.round(v.roofHeight * scaleY * 10) / 10)
    };
  });

  // 重算正規化後的基準寬深高（供前端滑桿等比縮放使用！）
  let fMinX = Infinity, fMaxX = -Infinity, fMinZ = Infinity, fMaxZ = -Infinity, fMaxWallY = 6;
  for (const v of normalized) {
    const hx = (v.kind === 'cylinder' || v.kind === 'dome' || v.kind === 'sphere') ? Math.max(v.rBottom, v.rTop) : v.w * 0.5;
    const hz = (v.kind === 'cylinder' || v.kind === 'dome' || v.kind === 'sphere') ? Math.max(v.rBottom, v.rTop) : v.d * 0.5;
    fMinX = Math.min(fMinX, v.x - hx);
    fMaxX = Math.max(fMaxX, v.x + hx);
    fMinZ = Math.min(fMinZ, v.z - hz);
    fMaxZ = Math.max(fMaxZ, v.z + hz);
    fMaxWallY = Math.max(fMaxWallY, v.y + v.h);
  }

  const baseW = Math.max(6, Math.min(12, Math.round(((fMaxX - fMinX) / 1.5)) * 1.5 || 10.5));
  const baseD = Math.max(6, Math.min(15, Math.round(((fMaxZ - fMinZ) / 1.5)) * 1.5 || 12));
  const baseH = Math.max(6, Math.min(24, Math.round(fMaxWallY)));

  return {
    summary: String(rawBp.summary || `AI 自由拆解 ${normalized.length} 個 3D 建築量體`).slice(0, 60),
    baseW,
    baseD,
    baseH,
    volumes: normalized
  };
}

/**
 * 統一解析並清理 Gemini 回傳的完整 JSON（同時供 Netlify Function 與前端直連 Gemini 共用）
 */
export function parseAndNormalizeAiResponse(rawText) {
  const cleaned = String(rawText || '').replace(/```json|```/gi, '').trim();
  const parsed = JSON.parse(cleaned);

  const customBlueprint = sanitizeCustomBlueprint(parsed.customBlueprint);
  const roofType = VALID_ARCHETYPES.includes(parsed.roofType) ? parsed.roofType : 'gable';

  const width = customBlueprint
    ? customBlueprint.baseW
    : Math.round(clampNum(parsed.width, 6, 12, 12) / 1.5) * 1.5;
  const depth = customBlueprint
    ? customBlueprint.baseD
    : Math.round(clampNum(parsed.depth, 6, 15, 15) / 1.5) * 1.5;
  const wallHeight = customBlueprint
    ? customBlueprint.baseH
    : Math.round(clampNum(parsed.wallHeight, 6, 24, 11));

  return {
    title: String(parsed.title || 'AI 辨識創意薑餅屋').slice(0, 18),
    width,
    depth,
    wallHeight,
    roofType,
    roofReason: String(parsed.roofReason || (customBlueprint ? customBlueprint.summary : '依圖稿輪廓自動判別')),
    roofWeight: ['light', 'medium', 'heavy'].includes(parsed.roofWeight) ? parsed.roofWeight : 'medium',
    bondType: parsed.bondType === 'stack' ? 'stack' : 'running',
    openingRatio: Math.round(clampNum(parsed.openingRatio, 10, 55, 25) / 5) * 5,
    symmetry: parsed.symmetry === 'asymmetric' ? 'asymmetric' : 'symmetric',
    orientation: 'auto',
    reinforcements: {
      buttresses: false,
      shearWall: false,
      basePlinth: false
    },
    customBlueprint,
    aiNote: String(parsed.aiNote || '已完成多模態 AI 3D 藍圖拆解與 3×1.5×1 cm 磚塊用量精算。')
  };
}
