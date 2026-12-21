// ==========================================================================
// 三分力學七分甜 — 三層智慧圖像辨識與多量體 3D 藍圖拆解引擎（路線一）
// Tier 1: 本機個人 Gemini API Key（若使用者有自填）
// Tier 2: Netlify 雲端共用多模態 AI（全班手機免 API Key，任意造型自由拆解 3D！）
// Tier 3: 內建免 API Key 前端電腦視覺輪廓引擎（離線保底）
// ==========================================================================

import { ROOF_TYPE_META } from './constants.js';
import {
  buildMultimodalBlueprintPrompt,
  parseAndNormalizeAiResponse
} from './blueprintSchema.js';
import { initCloudConnection, getCloudAiStatus } from './adminPanel.js';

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

  // 標示偵測尺寸與中文屋頂判別名稱（若是 AI 多量體重建則加註量體數！）
  const roofLabel = design.customBlueprint?.volumes?.length
    ? `多量體 3D (${design.customBlueprint.volumes.length}件)`
    : (ROOF_TYPE_META[design.roofType]?.short || design.roofType);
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
 * Mode A: 內建前端電腦視覺引擎（Sobel 強邊緣斜率方向直方圖 + 前景輪廓分析）
 * 專為「真實薑餅屋照片（具複雜背景）」與「學生手繪草圖」雙重場景最佳化！
 */
function analyzeImageLocally(img) {
  const size = 200;
  const off = document.createElement('canvas');
  const ratio = img.height / Math.max(1, img.width);
  off.width = size;
  off.height = Math.max(90, Math.round(size * ratio));
  const ctx = off.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, off.width, off.height);

  const { width: w, height: h } = off;
  const data = ctx.getImageData(0, 0, w, h).data;

  // 1. 灰階與 3×3 輕度高斯平滑（抑制雜訊與照片顆粒）
  const rawGray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    rawGray[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  }
  const gray = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      gray[i] = (
        rawGray[i - w - 1] + 2 * rawGray[i - w] + rawGray[i - w + 1] +
        2 * rawGray[i - 1] + 4 * rawGray[i]     + 2 * rawGray[i + 1] +
        rawGray[i + w - 1] + 2 * rawGray[i + w] + rawGray[i + w + 1]
      ) / 16;
    }
  }

  // 2. 計算全圖 Sobel 梯度（gx, gy, mag）與動態強邊緣門檻（自動濾除真實照片背景散景！）
  const gxArr = new Float32Array(w * h);
  const gyArr = new Float32Array(w * h);
  const magArr = new Float32Array(w * h);
  const magsSample = [];

  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x;
      const gx =
        -gray[i - w - 1] + gray[i - w + 1]
        - 2 * gray[i - 1] + 2 * gray[i + 1]
        - gray[i + w - 1] + gray[i + w + 1];
      const gy =
        -gray[i - w - 1] - 2 * gray[i - w] - gray[i - w + 1]
        + gray[i + w - 1] + 2 * gray[i + w] + gray[i + w + 1];
      const mag = Math.hypot(gx, gy);
      gxArr[i] = gx;
      gyArr[i] = gy;
      magArr[i] = mag;
      if (mag > 18) magsSample.push(mag);
    }
  }

  magsSample.sort((a, b) => a - b);
  // 取前 28% 最清晰強邊緣作為建築主體邊界（自動忽略照片背景虛化雜物）
  const strongThresh = magsSample.length > 60
    ? Math.max(48, magsSample[Math.floor(magsSample.length * 0.72)])
    : 48;

  const edge = new Uint8Array(w * h);
  let minX = w, maxX = 0, minY = h, maxY = 0;
  let edgeCount = 0;

  for (let y = 3; y < h - 3; y++) {
    for (let x = 3; x < w - 3; x++) {
      const i = y * w + x;
      if (magArr[i] >= strongThresh) {
        edge[i] = 1;
        edgeCount++;
        // 尋找集中前景邊界（略過最外側 5% 邊緣雜訊）
        if (x > w * 0.05 && x < w * 0.95 && y > h * 0.03 && y < h * 0.97) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
  }

  if (edgeCount < 30 || maxX - minX < 20 || maxY - minY < 20) {
    minX = Math.round(w * 0.14);
    maxX = Math.round(w * 0.86);
    minY = Math.round(h * 0.10);
    maxY = Math.round(h * 0.90);
  }

  const boxW = maxX - minX;
  const boxH = maxY - minY;
  const aspect = boxH / Math.max(1, boxW);

  // 3. 多特徵建築原型辨識器（支援 12 種造型：亭台/教堂/城堡/冰屋/金字塔/球體屋/燈塔/雙坡/A字屋/尖塔/單坡/平頂）
  let diagPosEnergy = 0, diagNegEnergy = 0, steepDiagEnergy = 0, gentleDiagEnergy = 0;
  let horizTopEnergy = 0, weightedSlopeDeg = 0, totalDiagEnergy = 0;
  let lowerDiagPos = 0, lowerDiagNeg = 0, lowerVertEnergy = 0;

  // 輔助色彩與亮度特徵（辨識中正紀念堂藍瓦屋頂、燈塔頂部強光、雪白冰屋圓頂）
  let topBluePixels = 0, topTotalPixels = 0, topBrightCenter = 0, topSnowPixels = 0;

  const roiX0 = Math.floor(minX + boxW * 0.06);
  const roiX1 = Math.ceil(maxX - boxW * 0.06);
  const roiY0 = Math.floor(minY + boxH * 0.02);
  const roiY1 = Math.ceil(minY + boxH * 0.54);
  const lowerY1 = Math.ceil(minY + boxH * 0.88);
  const topFlatY1 = Math.ceil(minY + boxH * 0.26);

  for (let y = roiY0; y <= lowerY1; y++) {
    for (let x = roiX0; x <= roiX1; x++) {
      const i = y * w + x;
      if (y <= minY + boxH * 0.42) {
        topTotalPixels++;
        const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
        if (b > r * 1.25 && b > 65 && b > g * 1.05) topBluePixels++;
        if (Math.abs(x - (minX + boxW * 0.5)) < boxW * 0.16 && r > 225 && g > 200) topBrightCenter++;
        if (r > 185 && g > 178 && b > 170 && Math.abs(r - b) < 28) topSnowPixels++;
      }

      const mag = magArr[i];
      if (mag < strongThresh) continue;

      let deg = Math.atan2(gxArr[i], -gyArr[i]) * (180 / Math.PI);
      if (deg < 0) deg += 180;
      if (deg >= 180) deg -= 180;
      const slope = deg <= 90 ? deg : (180 - deg);

      if (y <= roiY1) {
        if (slope <= 13) {
          if (y <= topFlatY1) horizTopEnergy += mag;
        } else if (slope >= 18 && slope <= 77) {
          if (deg < 90) diagNegEnergy += mag;
          else diagPosEnergy += mag;
          totalDiagEnergy += mag;
          weightedSlopeDeg += slope * mag;
          if (slope >= 50) steepDiagEnergy += mag;
          else gentleDiagEnergy += mag;
        }
      } else {
        if (slope >= 78) lowerVertEnergy += mag;
        else if (slope >= 50 && slope <= 77) {
          if (deg < 90) lowerDiagNeg += mag;
          else lowerDiagPos += mag;
        }
      }
    }
  }

  const scanSpan = (y0f, y1f) => {
    const y0 = Math.floor(minY + boxH * y0f);
    const y1 = Math.floor(minY + boxH * y1f);
    let lx = maxX, rx = minX;
    for (let y = y0; y <= y1; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (edge[y * w + x]) {
          if (x < lx) lx = x;
          if (x > rx) rx = x;
        }
      }
    }
    return rx > lx ? (rx - lx) / Math.max(1, boxW) : 0.7;
  };
  const topSpan = scanSpan(0.03, 0.14);
  const upperMidSpan = scanSpan(0.24, 0.38);
  const midSpan = scanSpan(0.46, 0.64);
  const botSpan = scanSpan(0.76, 0.90);
  const topRatio = topSpan / Math.max(0.25, midSpan);
  const blueTopRatio = topBluePixels / Math.max(1, topTotalPixels);
  const brightCenterRatio = topBrightCenter / Math.max(1, topTotalPixels);
  const snowTopRatio = topSnowPixels / Math.max(1, topTotalPixels);

  const avgSlopeDeg = totalDiagEnergy > 0 ? Math.round(weightedSlopeDeg / totalDiagEnergy) : 0;
  const minSide = Math.min(diagPosEnergy, diagNegEnergy);
  const maxSide = Math.max(diagPosEnergy, diagNegEnergy);
  const sideBalance = maxSide > 0 ? minSide / maxSide : 0;
  const diagVsFlat = totalDiagEnergy / Math.max(1, horizTopEnergy);

  const lowerDiagTotal = lowerDiagPos + lowerDiagNeg;
  const lowerMin = Math.min(lowerDiagPos, lowerDiagNeg);
  const lowerMax = Math.max(lowerDiagPos, lowerDiagNeg);
  const lowerDiagBalance = lowerMax > 0 ? lowerMin / lowerMax : 0;
  const isAFrameShape =
    avgSlopeDeg >= 46 &&
    sideBalance >= 0.32 &&
    lowerDiagBalance >= 0.25 &&
    lowerDiagTotal > lowerVertEnergy * 0.65;

  let roofType = 'gable';
  let roofReason = `偵測到清晰雙向斜坡屋頂線條（平均坡度約 ${avgSlopeDeg || 38}°），自動判別為經典雙坡斜頂`;

  if (blueTopRatio >= 0.045) {
    roofType = 'pagoda';
    roofReason = '偵測到頂部藍瓦多層飛簷特徵，自動判別為東方亭台／紀念堂建築';
  } else if (snowTopRatio >= 0.28 && topSpan < midSpan * 0.85 && botSpan >= midSpan * 0.88 && aspect <= 1.05) {
    roofType = 'igloo';
    roofReason = '偵測到半球形雪白圓頂與寬廣拱殼輪廓，自動判別為極地圓頂冰屋';
  } else if (botSpan < midSpan * 0.76 && topSpan < midSpan * 0.72 && midSpan > 0.65) {
    roofType = 'geodesic';
    roofReason = '偵測到中段膨脹、上下收斂之球體多面體輪廓，自動判別為幾何多面體球屋';
  } else if (brightCenterRatio >= 0.04 && aspect >= 0.85 && upperMidSpan < 0.68) {
    roofType = 'lighthouse';
    roofReason = '偵測到高聳塔身與頂部發光燈室特徵，自動判別為海港圓柱燈塔';
  } else if (diagVsFlat < 0.75 && topRatio >= 0.76) {
    roofType = 'flat';
    roofReason = `頂部以水平邊緣為主（斜坡線比例極低、頂寬比 ${Math.round(topRatio * 100)}%），自動判別為現代平屋頂`;
  } else if (isAFrameShape) {
    roofType = 'aframe';
    roofReason = `偵測到上下貫穿落地的雙側陡斜坡（平均坡度約 ${avgSlopeDeg}°），自動判別為 A字形落地三角屋`;
  } else if (totalDiagEnergy > 0 && sideBalance < 0.34 && diagVsFlat >= 0.9) {
    roofType = 'shed';
    roofReason = `偵測到明顯單向斜坡邊緣（坡度約 ${avgSlopeDeg}°），自動判別為現代單坡斜頂`;
  } else if (topSpan < 0.34 && upperMidSpan < 0.64 && botSpan > 0.84 && avgSlopeDeg >= 30 && avgSlopeDeg <= 50) {
    roofType = 'step_pyramid';
    roofReason = `偵測到由下往上層層收斂的階梯角錐輪廓，自動判別為埃及階梯金字塔`;
  } else if (
    (avgSlopeDeg >= 52 && steepDiagEnergy > gentleDiagEnergy * 1.15) ||
    (aspect >= 1.22 && avgSlopeDeg >= 46 && topRatio < 0.38)
  ) {
    roofType = 'steep';
    roofReason = `偵測到陡峭雙側尖塔斜坡（平均坡度約 ${avgSlopeDeg}°），自動判別為高聳尖塔斜頂`;
  }

  // 4. 檢查左右對稱性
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
  const symmetry = symDiff > 0.18 ? 'asymmetric' : 'symmetric';

  // 5. 檢查下半部中段邊緣密度 -> 推估門窗開孔率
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

  // 6. 換算為符合 寬 ≤ 12 cm、深 ≤ 15 cm、總高 ≤ 30 cm 之安全尺度
  const width = aspect > 1.35 ? 9 : 12;
  const depth = roofType === 'aframe' ? 12 : (aspect > 1.35 ? 10.5 : 15);
  const roofAllowance = roofType === 'aframe' ? 1.05 : (roofType === 'flat' ? 0.90 : (roofType === 'steep' ? 0.62 : 0.72));
  const rawWallH = roofType === 'aframe'
    ? Math.min(18, Math.max(11, Math.round(width * Math.min(1.4, Math.max(0.95, aspect)))))
    : Math.min(20, Math.max(8, Math.round(width * Math.min(1.6, Math.max(0.85, aspect)) * roofAllowance)));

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
    aiNote: `【內建智慧視覺分析】${roofReason}（已自動選取「${roofName}」，亦可於右側手動更改）。已自動對齊寬 ≤ 12 cm、深 ≤ 15 cm 與 19.5×19.5×30 cm 裝箱及左右 3 cm 夾具淨空；主牆與山形牆面計入磚數，屋頂大平面不計磚。`
  };
}

/**
 * Mode B: 呼叫 Google Gemini Vision API（本機個人 API Key 直連）進行任意造型多量體 3D 藍圖拆解
 */
async function analyzeWithGeminiAPI(dataUrl, apiKey, model) {
  const base64Data = dataUrl.split(',')[1];
  const mimeMatch = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';

  const prompt = buildMultimodalBlueprintPrompt();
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
        temperature: 0.3,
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
  return parseAndNormalizeAiResponse(rawText);
}

/**
 * Mode C: 呼叫 Netlify 雲端共用多模態 AI 端點 (POST /api/analyze-image)
 * 全班學生手機免 API Key，直接享有真正的多量體 3D 創意造型辨識！
 */
async function analyzeWithCloudAI(dataUrl) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 38000);
  try {
    const res = await fetch('/api/analyze-image', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ dataUrl }),
      signal: ctrl.signal
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok || !json.parsed) {
      throw new Error(json.error || `雲端 AI 回應異常 (${res.status})`);
    }
    return {
      parsed: json.parsed,
      model: json.model || 'gemini-2.5-flash',
      aiSource: json.source || 'netlify_ai_gateway'
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 統一入口：
 * 1. 先執行快速本地輪廓偵測（定位畫框 boxInfo + 離線保底）
 * 2. 若有個人 API Key -> 直連 Gemini 多量體 3D 拆解
 * 3. 否則若 Netlify 雲端多模態 AI 就緒 -> 呼叫 /api/analyze-image（全班免 Key！）
 * 4. 否則安全降級至本機視覺引擎
 */
export async function analyzeUploadedImage(dataUrl) {
  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = dataUrl;
  });

  const localResult = analyzeImageLocally(img);
  const { apiKey, model } = getAiSettings();

  if (apiKey) {
    try {
      const geminiParsed = await analyzeWithGeminiAPI(dataUrl, apiKey, model);
      const { aiNote, roofReason, ...designFields } = geminiParsed;
      const volCount = designFields.customBlueprint?.volumes?.length || 0;
      const volTag = volCount ? `・拆解 ${volCount} 個 3D 量體` : '';
      return {
        source: 'gemini',
        modeUsed: 'gemini',
        detectedRoofType: designFields.roofType,
        roofReason,
        img,
        boxInfo: localResult.boxInfo,
        design: designFields,
        aiNote: `【Gemini ${model} 深度辨識${volTag}】${aiNote}`
      };
    } catch (err) {
      console.warn('個人 Gemini API 呼叫失敗，嘗試雲端或本機備援：', err);
      return {
        ...localResult,
        img,
        modeUsed: 'local_fallback',
        fallbackReason: err.message
      };
    }
  }

  // 嘗試 Netlify 雲端全班共用多模態 AI（若先前冷啟動失敗則主動重試一次連線！）
  await initCloudConnection(true);
  const cloudAi = getCloudAiStatus();
  if (cloudAi.ready) {
    try {
      const cloudRes = await analyzeWithCloudAI(dataUrl);
      const { aiNote, roofReason, ...designFields } = cloudRes.parsed;
      const volCount = designFields.customBlueprint?.volumes?.length || 0;
      const volTag = volCount ? `・自由拆解 ${volCount} 個 3D 量體` : '';
      return {
        source: 'cloud_ai',
        modeUsed: 'cloud_ai',
        modelUsed: cloudRes.model,
        detectedRoofType: designFields.roofType,
        roofReason,
        img,
        boxInfo: localResult.boxInfo,
        design: designFields,
        aiNote: `【☁️ 雲端多模態 AI (${cloudRes.model})${volTag}】${aiNote}`
      };
    } catch (err) {
      console.warn('雲端多模態 AI 呼叫失敗，自動切換內建視覺引擎：', err);
      return {
        ...localResult,
        img,
        modeUsed: 'local_fallback',
        fallbackReason: err.message
      };
    }
  }

  return { ...localResult, img, modeUsed: 'local' };
}
