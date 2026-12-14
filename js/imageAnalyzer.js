// ==========================================================================
// 三分力學七分甜 — 雙模式圖像辨識引擎
// Mode A: 內建免 API Key 前端視覺輪廓/邊緣/對稱性分析引擎（離線可用）
// Mode B: Google Gemini Vision API 真實多模態生成式 AI 深度圖稿識別
// ==========================================================================

import { ROOF_TYPE_META } from './constants.js';

const STORAGE_KEY_API = 'gingerbread_gemini_api_key';
const STORAGE_KEY_MODEL = 'gingerbread_gemini_model';

export function getAiSettings() {
  return {
    apiKey: (localStorage.getItem(STORAGE_KEY_API) || '').trim(),
    model: localStorage.getItem(STORAGE_KEY_MODEL) || 'gemini-2.5-flash'
  };
}

export function saveAiSettings(apiKey, model) {
  const cleanKey = (apiKey || '').trim();
  if (cleanKey) localStorage.setItem(STORAGE_KEY_API, cleanKey);
  else localStorage.removeItem(STORAGE_KEY_API);
  localStorage.setItem(STORAGE_KEY_MODEL, model || 'gemini-2.5-flash');
}

/**
 * 繪製「課堂手繪範例草圖」到指定 Canvas，讓學生一鍵體驗完整辨識流程
 */
export function renderSampleSketchToCanvas(presetId, canvas) {
  const w = 520;
  const h = 360;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // 方格筆記本紙張背景
  ctx.fillStyle = '#FDFBF5';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(84, 134, 179, 0.14)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= w; x += 20) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
  }
  for (let y = 0; y <= h; y += 20) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
  }

  // 模擬鉛筆手繪線條
  ctx.strokeStyle = '#3B281E';
  ctx.fillStyle = 'rgba(196, 126, 68, 0.18)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawBrickHatch = (x, y, rw, rh, stack = false) => {
    ctx.save();
    ctx.strokeStyle = 'rgba(138, 76, 36, 0.35)';
    ctx.lineWidth = 1.2;
    const stepY = 14;
    const stepX = 28;
    for (let row = 0, yy = y + stepY; yy < y + rh; row++, yy += stepY) {
      ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + rw, yy); ctx.stroke();
      const offset = stack ? 0 : (row % 2) * (stepX / 2);
      for (let xx = x + offset; xx < x + rw; xx += stepX) {
        ctx.beginPath(); ctx.moveTo(xx, yy - stepY); ctx.lineTo(xx, yy); ctx.stroke();
      }
    }
    ctx.restore();
  };

  if (presetId === 'cottage') {
    const bx = 140, by = 165, bw = 240, bh = 140;
    ctx.fillRect(bx, by, bw, bh);
    drawBrickHatch(bx, by, bw, bh, false);
    ctx.strokeRect(bx, by, bw, bh);
    // 雙坡斜頂
    ctx.beginPath();
    ctx.moveTo(bx - 20, by);
    ctx.lineTo(w / 2, 72);
    ctx.lineTo(bx + bw + 20, by);
    ctx.closePath();
    ctx.fillStyle = 'rgba(168, 91, 42, 0.25)';
    ctx.fill();
    ctx.stroke();
    // 拱門與對稱窗
    ctx.fillStyle = '#FDFBF5';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 22, by + 65, 44, 75, [22, 22, 0, 0]);
    ctx.fill(); ctx.stroke();
    ctx.fillRect(bx + 26, by + 38, 42, 42); ctx.strokeRect(bx + 26, by + 38, 42, 42);
    ctx.fillRect(bx + bw - 68, by + 38, 42, 42); ctx.strokeRect(bx + bw - 68, by + 38, 42, 42);
  } else if (presetId === 'tower') {
    const bx = 195, by = 135, bw = 130, bh = 185;
    ctx.fillRect(bx, by, bw, bh);
    drawBrickHatch(bx, by, bw, bh, true);
    ctx.strokeRect(bx, by, bw, bh);
    // 高聳尖塔屋頂
    ctx.beginPath();
    ctx.moveTo(bx - 12, by);
    ctx.lineTo(w / 2, 34);
    ctx.lineTo(bx + bw + 12, by);
    ctx.closePath();
    ctx.fillStyle = 'rgba(168, 91, 42, 0.28)';
    ctx.fill(); ctx.stroke();
    // 門與小高窗
    ctx.fillStyle = '#FDFBF5';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 18, by + 120, 36, 65, [18, 18, 0, 0]);
    ctx.fill(); ctx.stroke();
    ctx.fillRect(w / 2 - 16, by + 40, 32, 40); ctx.strokeRect(w / 2 - 16, by + 40, 32, 40);
  } else if (presetId === 'cafe') {
    const bx = 110, by = 135, bw = 300, bh = 175;
    ctx.fillRect(bx, by, bw, bh);
    drawBrickHatch(bx, by, bw, bh, false);
    ctx.strokeRect(bx, by, bw, bh);
    // 平頂女兒牆
    ctx.fillStyle = 'rgba(168, 91, 42, 0.25)';
    ctx.fillRect(bx - 8, by - 16, bw + 16, 16);
    ctx.strokeRect(bx - 8, by - 16, bw + 16, 16);
    // 超大落地窗與寬大門
    ctx.fillStyle = 'rgba(164, 212, 245, 0.35)';
    ctx.fillRect(bx + 18, by + 46, 86, 118); ctx.strokeRect(bx + 18, by + 46, 86, 118);
    ctx.fillRect(bx + 116, by + 62, 68, 113); ctx.strokeRect(bx + 116, by + 62, 68, 113);
    ctx.fillRect(bx + 196, by + 46, 86, 118); ctx.strokeRect(bx + 196, by + 46, 86, 118);
  } else {
    // 不對稱別墅
    const bx = 125, by = 148, bw = 265, bh = 162;
    ctx.fillRect(bx, by, bw, bh);
    drawBrickHatch(bx, by, bw, bh, true);
    ctx.strokeRect(bx, by, bw, bh);
    // 四坡頂偏心感
    ctx.beginPath();
    ctx.moveTo(bx - 12, by);
    ctx.lineTo(bx + bw * 0.62, 68);
    ctx.lineTo(bx + bw + 12, by);
    ctx.closePath();
    ctx.fillStyle = 'rgba(168, 91, 42, 0.24)';
    ctx.fill(); ctx.stroke();
    // 偏心大窗與右側大門
    ctx.fillStyle = '#FDFBF5';
    ctx.fillRect(bx + 20, by + 44, 92, 62); ctx.strokeRect(bx + 20, by + 44, 92, 62);
    ctx.fillRect(bx + bw - 68, by + 76, 48, 86); ctx.strokeRect(bx + bw - 68, by + 76, 48, 86);
  }

  // 手寫註記感
  ctx.fillStyle = '#1E4D7B';
  ctx.font = 'bold 14px "Noto Sans TC", sans-serif';
  ctx.fillText('學生組別手繪稿範例｜比例尺 1 磚 = 3×1.5×1 cm', 18, 26);

  return canvas.toDataURL('image/jpeg', 0.9);
}

/**
 * 在預覽畫布上疊加「建築藍圖偵測框線與幾何分析標示」
 */
export function drawDetectionOverlay(canvas, img, boxInfo, design) {
  const maxW = 640;
  const scale = Math.min(1, maxW / Math.max(1, img.width));
  const w = Math.round(img.width * scale);
  const h = Math.round(img.height * scale);
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);

  // 疊加科技藍圖偵測框
  const bx = boxInfo.minX * w;
  const by = boxInfo.minY * h;
  const bw = (boxInfo.maxX - boxInfo.minX) * w;
  const bh = (boxInfo.maxY - boxInfo.minY) * h;

  ctx.save();
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([7, 5]);
  ctx.strokeRect(bx, by, bw, bh);

  // 中軸線
  ctx.strokeStyle = 'rgba(255, 213, 138, 0.9)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(bx + bw / 2, by - 8);
  ctx.lineTo(bx + bw / 2, by + bh + 8);
  ctx.stroke();

  // 標示偵測尺寸與中文屋頂判別名稱
  const roofLabel = ROOF_TYPE_META[design.roofType]?.short || design.roofType;
  const tagText = `W:${design.width}cm × H:${design.wallHeight}cm｜${roofLabel}`;
  ctx.setLineDash([]);
  ctx.font = 'bold 12px "JetBrains Mono", "Noto Sans TC", sans-serif';
  const tagW = Math.min(Math.max(bw - 10, 195), ctx.measureText(tagText).width + 20);
  ctx.fillStyle = 'rgba(16, 36, 56, 0.88)';
  ctx.beginPath();
  ctx.roundRect(bx + 6, by + bh - 28, tagW, 22, 6);
  ctx.fill();
  ctx.fillStyle = '#FFD58A';
  ctx.fillText(tagText, bx + 14, by + bh - 13);
  ctx.restore();
}

/**
 * Mode A: 內建前端電腦視覺輪廓辨識引擎（多層切面掃描屋頂形狀、斜率與頂點偏心度）
 */
function analyzeImageLocally(img) {
  const size = 180;
  const off = document.createElement('canvas');
  const ratio = img.height / Math.max(1, img.width);
  off.width = size;
  off.height = Math.max(80, Math.round(size * ratio));
  const ctx = off.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, off.width, off.height);

  const { width: w, height: h } = off;
  const data = ctx.getImageData(0, 0, w, h).data;

  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    gray[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  }

  const cornerAvg = (gray[0] + gray[w - 1] + gray[(h - 1) * w] + gray[h * w - 1]) / 4;

  const edge = new Float32Array(w * h);
  let minX = w, maxX = 0, minY = h, maxY = 0;
  let edgeCount = 0;

  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const idx = y * w + x;
      const gx = Math.abs(gray[idx + 1] - gray[idx - 1]);
      const gy = Math.abs(gray[idx + w] - gray[idx - w]);
      const mag = gx + gy;
      const contrastBg = Math.abs(gray[idx] - cornerAvg);
      if (mag > 32 || contrastBg > 38) {
        edge[idx] = 1;
        edgeCount++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (edgeCount < 40 || maxX - minX < 16 || maxY - minY < 16) {
    minX = Math.round(w * 0.15);
    maxX = Math.round(w * 0.85);
    minY = Math.round(h * 0.15);
    maxY = Math.round(h * 0.88);
  }

  const boxW = maxX - minX;
  const boxH = maxY - minY;
  const aspect = boxH / Math.max(1, boxW);

  // 1. 多層切面掃描屋頂輪廓（準確分辨 平頂 / 雙坡 / 尖塔 / 單坡 / 四坡金字塔）
  const scanBand = (yFracStart, yFracEnd) => {
    const y0 = Math.floor(minY + boxH * yFracStart);
    const y1 = Math.floor(minY + boxH * yFracEnd);
    let lx = maxX, rx = minX, sumX = 0, cnt = 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (edge[y * w + x]) {
          if (x < lx) lx = x;
          if (x > rx) rx = x;
          sumX += x;
          cnt++;
        }
      }
    }
    const span = rx > lx ? (rx - lx) / Math.max(1, boxW) : 0.7;
    const centerNorm = cnt > 0 ? ((sumX / cnt) - minX) / Math.max(1, boxW) : 0.5;
    return { span, centerNorm };
  };

  const topBand = scanBand(0.02, 0.12);
  const upperBand = scanBand(0.14, 0.26);
  const midBand = scanBand(0.48, 0.75);
  const topRatio = topBand.span / Math.max(0.25, midBand.span);
  const upperRatio = upperBand.span / Math.max(0.25, midBand.span);

  // 尋找屋簷位置（寬度首次超過中段 82% 的高度比例）
  let eaveFrac = 0.34;
  for (let f = 0.08; f <= 0.52; f += 0.04) {
    const b = scanBand(f, f + 0.04);
    if (b.span / Math.max(0.25, midBand.span) >= 0.82) {
      eaveFrac = f;
      break;
    }
  }
  const roofHeightPx = boxH * eaveFrac;
  const slopeDeg = Math.round(Math.atan2(roofHeightPx, (boxW * midBand.span) * 0.5) * (180 / Math.PI));
  const peakOffset = Math.abs(topBand.centerNorm - 0.5);

  let roofType = 'gable';
  let roofReason = `頂部呈三角形收斂（估計坡度約 ${slopeDeg}°），自動判別為經典雙坡斜頂`;

  if (topRatio >= 0.78 && upperRatio >= 0.84) {
    roofType = 'flat';
    roofReason = `頂部輪廓寬度達主體 ${Math.round(topRatio * 100)}%，呈水平直線，自動判別為現代平屋頂`;
  } else if (peakOffset >= 0.22 && topRatio < 0.58) {
    roofType = 'shed';
    roofReason = `屋頂最高點明顯偏向單側（偏心 ${Math.round(peakOffset * 100)}%），自動判別為現代單坡斜頂`;
  } else if (slopeDeg >= 48 || (eaveFrac >= 0.36 && aspect >= 1.15 && topRatio < 0.36)) {
    roofType = 'steep';
    roofReason = `屋頂坡度陡峭（約 ${slopeDeg}°）且塔頂尖收，自動判別為高聳尖塔斜頂`;
  } else if (topRatio >= 0.32 && topRatio < 0.65 && upperRatio >= 0.62 && slopeDeg < 34) {
    roofType = 'pyramid';
    roofReason = `屋頂呈四面緩坡收斂（坡度約 ${slopeDeg}°），自動判別為四坡金字塔頂`;
  }

  // 2. 檢查左右對稱性
  const midX = Math.floor((minX + maxX) / 2);
  let leftMass = 0, rightMass = 0;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (edge[y * w + x]) {
        if (x < midX) leftMass++;
        else rightMass++;
      }
    }
  }
  const symDiff = Math.abs(leftMass - rightMass) / Math.max(1, leftMass + rightMass);
  const symmetry = symDiff > 0.16 ? 'asymmetric' : 'symmetric';

  // 3. 檢查下半部中段邊緣密度 -> 推估門窗開孔率
  let lowerInteriorEdges = 0;
  let lowerInteriorPixels = 0;
  for (let y = Math.floor(minY + boxH * 0.48); y < Math.floor(minY + boxH * 0.90); y++) {
    for (let x = Math.floor(minX + boxW * 0.15); x < Math.floor(minX + boxW * 0.85); x++) {
      lowerInteriorPixels++;
      if (edge[y * w + x]) lowerInteriorEdges++;
    }
  }
  const interiorDensity = lowerInteriorEdges / Math.max(1, lowerInteriorPixels);
  const openingRatio = interiorDensity > 0.34 ? 40 : (interiorDensity > 0.22 ? 30 : 20);

  // 4. 換算為符合 19.5×19.5×30 cm 裝箱限界與左右 3 cm 夾具淨空之實體尺度
  const rawW = aspect > 1.35 ? 9 : 12;
  const width = Math.round(rawW / 1.5) * 1.5;
  const depth = aspect > 1.35 ? 10.5 : 15;
  const roofAllowance = roofType === 'flat' ? 0.92 : (roofType === 'steep' ? 0.62 : 0.72);
  const rawWallH = Math.min(20, Math.max(8, Math.round(width * aspect * roofAllowance)));

  const roofName = ROOF_TYPE_META[roofType]?.short || roofType;

  return {
    source: 'local',
    detectedRoofType: roofType,
    roofReason,
    boxInfo: {
      minX: minX / w,
      maxX: maxX / w,
      minY: minY / h,
      maxY: maxY / h
    },
    design: {
      title: '組別上傳手繪薑餅屋',
      width,
      depth,
      wallHeight: rawWallH,
      roofType,
      roofWeight: roofType === 'steep' ? 'heavy' : 'medium',
      bondType: rawWallH >= 15 ? 'stack' : 'running',
      openingRatio,
      symmetry,
      orientation: 'auto',
      reinforcements: {
        buttresses: false,
        shearWall: false,
        basePlinth: false
      }
    },
    aiNote: `【內建智慧視覺分析】${roofReason}（已自動為您選取「${roofName}」，亦可於右側手動更改）。偵測輪廓高寬比約 ${aspect.toFixed(2)}，已自動對齊 19.5×19.5×30 cm 裝箱限界與左右 3 cm 夾具淨空，主牆與山形山牆計入磚數、屋頂大平面不計磚。`
  };
}

/**
 * Mode B: 呼叫 Google Gemini Vision API 進行真正的多模態生成式 AI 辨識
 */
async function analyzeWithGeminiAPI(dataUrl, apiKey, model) {
  const base64Data = dataUrl.split(',')[1];
  const mimeMatch = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';

  const prompt = `你是「三分力學七分甜－烘焙師的糖霜建築師的藍圖」國高中生成式AI薑餅屋跨域課程的建築結構AI助教。
課程實體規範：
1. 主牆、前後山形面積（三角山牆）與補強皆使用統一薑餅磚（3 × 1.5 × 1 cm）砌築並計數；屋頂大平面由學生自行手工製作，不計入磚塊數。
2. 成品必須放進 19.5 × 19.5 × 30 cm（長×寬×高）的裝箱限界內。
3. 為了鎖固在「經濟型機械振動測試系統 (ZH-VB60S, 15–60Hz 垂直振動)」，底板左右必須各內縮 3 cm 禁建區（不可有任何建築、屋簷或裝飾），因此建築淨寬建議 ≤ 12 cm（含屋簷總寬 ≤ 13.5 cm）、深度 ≤ 17.5 cm、總高 ≤ 30 cm。

請仔細觀看學生上傳的薑餅屋手繪稿或照片，判斷其結構特徵並回傳嚴格的 JSON 格式（不要加 markdown 圍欄）：
{
  "title": "幫這棟作品取一個有創意的簡短中文名稱（10字內）",
  "width": 數字(6到13.5之間的1.5倍數，建築正面寬度公分，須留左右3cm夾具淨空),
  "depth": 數字(9到18之間的1.5倍數，建築深度公分),
  "wallHeight": 整數(7到21之間，不含屋頂的牆體高度公分，確保含屋頂≤30cm),
  "roofType": "gable" 或 "steep" 或 "shed" 或 "flat" 或 "pyramid"（請精準判別圖中的屋頂形式）,
  "roofReason": "用15字內簡短說明為何判別為此屋頂形式",
  "roofWeight": "light" 或 "medium" 或 "heavy"（依屋頂造型與裝飾估計學生自製屋頂的重量感）,
  "bondType": "running"(若有畫錯縫砌磚) 或 "stack"(若看起來直疊或未畫錯縫),
  "openingRatio": 整數(15到55之間，估計正面門窗開孔寬度百分比),
  "symmetry": "symmetric" 或 "asymmetric",
  "aiNote": "用繁體中文給國高中生一段 60~100 字的具體評析：先肯定設計亮點，再指出以 3×1.5×1cm 磚塊砌牆搭配手工自製屋頂、配合 20×20×30cm 裝箱與左右 3cm 夾具區上 ZH-VB60S 振動台測試時最需注意的抗震弱點。"
}`;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: mimeType, data: base64Data } }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.35,
        responseMimeType: 'application/json'
      }
    })
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API 錯誤 (${res.status}): ${errText.slice(0, 120)}`);
  }

  const json = await res.json();
  const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const cleaned = rawText.replace(/```json|```/g, '').trim();
  const parsed = JSON.parse(cleaned);

  const clampNum = (v, min, max, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  };

  const validRoofs = ['gable', 'steep', 'shed', 'flat', 'pyramid'];

  return {
    title: String(parsed.title || 'AI 辨識薑餅屋').slice(0, 18),
    width: Math.round(clampNum(parsed.width, 6, 16.5, 12) / 1.5) * 1.5,
    depth: Math.round(clampNum(parsed.depth, 9, 19.5, 15) / 1.5) * 1.5,
    wallHeight: Math.round(clampNum(parsed.wallHeight, 6, 24, 11)),
    roofType: validRoofs.includes(parsed.roofType) ? parsed.roofType : 'gable',
    roofReason: String(parsed.roofReason || '依圖稿屋頂輪廓自動判別'),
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
    aiNote: String(parsed.aiNote || '已完成 Gemini 多模態圖稿辨識與磚塊估算。')
  };
}

/**
 * 統一入口：載入圖片，執行本地輪廓偵測（定位畫框），若有 Gemini API Key 則進行生成式 AI 深度辨識
 */
export async function analyzeUploadedImage(dataUrl) {
  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = dataUrl;
  });

  // 永遠先做一次快速本地輪廓偵測，取得建築邊界框 (boxInfo) 與離線保底參數
  const localResult = analyzeImageLocally(img);
  const { apiKey, model } = getAiSettings();

  if (!apiKey) {
    return { ...localResult, img, modeUsed: 'local' };
  }

  try {
    const geminiParsed = await analyzeWithGeminiAPI(dataUrl, apiKey, model);
    const { aiNote, roofReason, ...designFields } = geminiParsed;
    return {
      source: 'gemini',
      modeUsed: 'gemini',
      detectedRoofType: designFields.roofType,
      roofReason,
      img,
      boxInfo: localResult.boxInfo,
      design: designFields,
      aiNote: `【Gemini ${model} 深度辨識】${aiNote}`
    };
  } catch (err) {
    console.warn('Gemini Vision 呼叫失敗，自動切換內建引擎：', err);
    return {
      ...localResult,
      img,
      modeUsed: 'local_fallback',
      fallbackReason: err.message
    };
  }
}
