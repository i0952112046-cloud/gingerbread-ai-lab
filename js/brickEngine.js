// ==========================================================================
// 三分力學七分甜 — 3×1.5×1 cm 統一規格磚塊精算、3D 座標生成 & 20×20×30 外盒/夾具淨空檢核
// ==========================================================================

import { BRICK_SPEC, BRICK_ORIENTATIONS, BOX_CONSTRAINTS } from './constants.js';

/**
 * 依據建築尺寸比例自動推薦最適合的磚塊堆疊方向
 */
export function recommendOrientation(design) {
  const minFootprint = Math.min(design.width, design.depth);
  const aspectRatio = design.wallHeight / Math.max(minFootprint, 1);

  if (design.wallHeight >= 11 || aspectRatio >= 0.9 || design.roofType === 'steep' || design.symmetry === 'asymmetric') {
    return {
      recommended: 'flat',
      reason: `系統推薦「標準平砌 (厚 1.5 cm)」：目前牆高 ${design.wallHeight} cm、高寬比 ${aspectRatio.toFixed(2)}，平砌牆身較厚、糖霜黏結面積多 50%，更能抵抗 ZH-VB60S 高頻振動疲勞。`
    };
  }
  return {
    recommended: 'edge',
    reason: `系統推薦「薄牆立砌 (厚 1.0 cm)」：目前為低矮精巧結構（牆高 ${design.wallHeight} cm），在 19.5 cm 限界扣左右 3 cm 夾具的 13.5 cm 淨寬內可省約 30% 磚數並保留較大室內空間！`
  };
}

/**
 * 計算屋頂高度 (cm)
 */
export function getRoofHeight(design) {
  const span = Math.min(design.width, design.depth);
  switch (design.roofType) {
    case 'flat': return 1.1;
    case 'aframe': return Math.max(9, Math.min(24, Number(design.wallHeight) || 12));
    case 'shed': return Math.round(span * 0.36 * 10) / 10;
    case 'steep': return Math.round(span * 0.72 * 10) / 10;
    case 'pyramid': return Math.round(span * 0.52 * 10) / 10;
    case 'gable':
    default:
      return Math.round(span * 0.45 * 10) / 10;
  }
}

/**
 * 核心引擎：將建築設計參數轉換為真實 3×1.5×1 cm 磚塊陣列、精確 BOM 與空間合規檢核
 */
export function generateBrickLayout(design) {
  const orientAdvice = recommendOrientation(design);
  const resolvedOrientation = design.orientation === 'auto' ? orientAdvice.recommended : design.orientation;
  const orient = BRICK_ORIENTATIONS[resolvedOrientation] || BRICK_ORIENTATIONS.flat;

  const W = Number(design.width);
  const D = Number(design.depth);
  const H = Number(design.wallHeight);
  const L_b = orient.brickLen;      // 3.0 cm
  const T_b = orient.wallThick;     // 1.5 cm (flat) or 1.0 cm (edge)
  const H_b = orient.courseHeight;  // 1.0 cm (flat) or 1.5 cm (edge)

  const isAFrame = design.roofType === 'aframe';
  const courses = isAFrame ? 1 : Math.max(4, Math.round(H / H_b));
  const actualWallH = isAFrame ? H_b : (courses * H_b);
  const roofH = isAFrame ? Math.max(8, H - H_b) : getRoofHeight(design);
  const totalHeight = actualWallH + roofH;

  const bricks = [];
  const counts = {
    walls: 0,
    gable: 0,
    roof: 0,
    reinforcement: 0
  };

  const pushBrick = (brick) => {
    bricks.push(brick);
    if (brick.part === 'wall') counts.walls++;
    else if (brick.part === 'gable') counts.gable++;
    else if (brick.part === 'roof') counts.roof++;
    else counts.reinforcement++;
  };

  // --- 門與窗戶開孔區間計算（確保左右永遠保留實體磚柱，不會變成扁平長縫！）---
  const openFrac = Math.min(0.58, Math.max(0.10, (design.openingRatio || 25) / 100));
  const maxSafeDoorW = Math.max(2.4, W - T_b * 2 - 2.6);
  const doorW = Math.min(maxSafeDoorW, Math.min(3.8, Math.max(2.4, W * openFrac * 0.78)));
  const doorH = isAFrame
    ? Math.min(totalHeight * 0.34, Math.max(3.2, totalHeight * 0.28))
    : Math.min(actualWallH - H_b * 1.4, Math.max(3.6, actualWallH * 0.52));
  const doorCenterX = design.symmetry === 'asymmetric' ? Math.min(W * 0.16, maxSafeDoorW * 0.35) : 0;

  const hasWindows = openFrac >= 0.20;
  const winW = Math.min(2.6, Math.max(1.6, W * openFrac * 0.30));
  const winMinY = Math.max(2.2, actualWallH * 0.32);
  const winMaxY = Math.min(actualWallH - H_b * 1.3, winMinY + Math.max(2.2, actualWallH * 0.32));

  const isOpeningOnFront = (xCenter, yBottom) => {
    const yMid = yBottom + H_b * 0.5;
    if (yMid < doorH && Math.abs(xCenter - doorCenterX) < doorW * 0.5) return true;
    if (!isAFrame && hasWindows && yMid >= winMinY && yMid <= winMaxY) {
      if (design.symmetry === 'asymmetric') {
        const leftWinX = -W * 0.24;
        if (Math.abs(xCenter - leftWinX) < winW * 0.55) return true;
      } else if (W >= 10.5) {
        const offset = Math.max(doorW * 0.5 + winW * 0.65, W * 0.32);
        if (offset + winW * 0.5 < W / 2 - T_b * 0.9 && Math.abs(Math.abs(xCenter) - offset) < winW * 0.45) {
          return true;
        }
      }
    }
    return false;
  };

  const isOpeningOnSide = (zCenter, yBottom) => {
    if (!hasWindows) return false;
    const yMid = yBottom + H_b * 0.5;
    if (yMid >= winMinY && yMid <= winMaxY) {
      const sideWinW = Math.min(D * 0.36, winW * 1.15);
      if (Math.abs(zCenter) < sideWinW * 0.5) return true;
    }
    return false;
  };

  // --- 0. 選配：擴大基礎墊層 (Base Plinth — 考量左右 3cm 夾具區，優先往前後 Z 軸擴展、X 軸受限於 14cm 內！) ---
  let baseOffsetY = 0;
  if (design.reinforcements?.basePlinth) {
    const plinthH = 1.0;
    const padW = Math.min(Math.max(W, BOX_CONSTRAINTS.maxBuildWidth), W + 1.4);
    const padD = Math.min(BOX_CONSTRAINTS.maxBuildDepth, D + 2.0);
    const nX = Math.max(2, Math.round(padW / L_b));
    const segW = padW / nX;
    for (let i = 0; i < nX; i++) {
      const x = -padW / 2 + segW * (i + 0.5);
      pushBrick({
        x, y: plinthH / 2, z: padD / 2 - 0.75,
        sx: segW - 0.08, sy: plinthH - 0.06, sz: 1.5,
        rx: 0, ry: 0, rz: 0, part: 'plinth', zone: 'base_corners', course: -1
      });
      pushBrick({
        x, y: plinthH / 2, z: -padD / 2 + 0.75,
        sx: segW - 0.08, sy: plinthH - 0.06, sz: 1.5,
        rx: 0, ry: 0, rz: 0, part: 'plinth', zone: 'base_corners', course: -1
      });
    }
    const innerD = Math.max(1.5, padD - 3.0);
    const nZ = Math.max(1, Math.round(innerD / L_b));
    const segD = innerD / nZ;
    for (let j = 0; j < nZ; j++) {
      const z = -innerD / 2 + segD * (j + 0.5);
      pushBrick({
        x: -padW / 2 + 0.75, y: plinthH / 2, z,
        sx: 1.5, sy: plinthH - 0.06, sz: segD - 0.08,
        rx: 0, ry: 0, rz: 0, part: 'plinth', zone: 'base_corners', course: -1
      });
      pushBrick({
        x: padW / 2 - 0.75, y: plinthH / 2, z,
        sx: 1.5, sy: plinthH - 0.06, sz: segD - 0.08,
        rx: 0, ry: 0, rz: 0, part: 'plinth', zone: 'base_corners', course: -1
      });
    }
    baseOffsetY = plinthH;
  }

  // --- 1. 四面承重外牆 ---
  const isRunning = design.bondType !== 'stack';

  for (let c = 0; c < courses; c++) {
    const yBottom = c * H_b;
    const yCenter = baseOffsetY + yBottom + H_b / 2;
    const stagger = isRunning && (c % 2 === 1);

    const getWallZone = (isFront, posAlong, halfLen) => {
      const nearCorner = Math.abs(posAlong) > halfLen - T_b * 1.8;
      if (c >= courses - 2) return 'roof_junction';
      if (c <= 2 && nearCorner) return 'base_corners';
      if (isFront && c <= Math.ceil(courses * 0.55)) return 'ground_openings';
      if (c >= Math.floor(courses * 0.6)) return 'upper_tower';
      return 'wall_joints';
    };

    const fbSpan = stagger ? Math.max(L_b, W - 2 * T_b) : W;
    const fbCount = Math.max(2, Math.round(fbSpan / L_b));
    const fbBrickW = fbSpan / fbCount;

    for (let i = 0; i < fbCount; i++) {
      const x = -fbSpan / 2 + fbBrickW * (i + 0.5);

      if (!isOpeningOnFront(x, yBottom)) {
        pushBrick({
          x, y: yCenter, z: D / 2 - T_b / 2,
          sx: fbBrickW - 0.08, sy: H_b - 0.06, sz: T_b - 0.04,
          rx: 0, ry: 0, rz: 0,
          part: 'wall', side: 'front', course: c,
          zone: getWallZone(true, x, W / 2)
        });
      }

      pushBrick({
        x, y: yCenter, z: -D / 2 + T_b / 2,
        sx: fbBrickW - 0.08, sy: H_b - 0.06, sz: T_b - 0.04,
        rx: 0, ry: 0, rz: 0,
        part: 'wall', side: 'back', course: c,
        zone: getWallZone(false, x, W / 2)
      });
    }

    const lrSpan = stagger ? D : Math.max(L_b, D - 2 * T_b);
    const lrCount = Math.max(2, Math.round(lrSpan / L_b));
    const lrBrickD = lrSpan / lrCount;

    for (let j = 0; j < lrCount; j++) {
      const z = -lrSpan / 2 + lrBrickD * (j + 0.5);

      if (!isOpeningOnSide(z, yBottom)) {
        pushBrick({
          x: -W / 2 + T_b / 2, y: yCenter, z,
          sx: T_b - 0.04, sy: H_b - 0.06, sz: lrBrickD - 0.08,
          rx: 0, ry: 0, rz: 0,
          part: 'wall', side: 'left', course: c,
          zone: getWallZone(false, z, D / 2)
        });
      }

      const skipRight = isOpeningOnSide(z, yBottom) ||
        (design.symmetry === 'asymmetric' && yBottom >= 1.5 && yBottom <= actualWallH * 0.6 && Math.abs(z - D * 0.12) < D * 0.25);

      if (!skipRight) {
        pushBrick({
          x: W / 2 - T_b / 2, y: yCenter, z,
          sx: T_b - 0.04, sy: H_b - 0.06, sz: lrBrickD - 0.08,
          rx: 0, ry: 0, rz: 0,
          part: 'wall', side: 'right', course: c,
          zone: getWallZone(false, z, D / 2)
        });
      }
    }
  }

  // --- 2. 前後山形面積（山牆三角形）：計入 3×1.5×1 cm 磚塊數量！---
  // （屋頂大平面由學生自行製作，不計入磚塊數）
  const roofYBase = baseOffsetY + actualWallH;
  const overhangX = 0.55;
  const overhangZ = 0.65;
  let gableCoursesCount = 0;

  if (design.roofType === 'gable' || design.roofType === 'steep' || design.roofType === 'shed' || isAFrame) {
    gableCoursesCount = Math.max(2, Math.floor(roofH / H_b));
    const isShed = design.roofType === 'shed';
    for (let gc = 0; gc < gableCoursesCount; gc++) {
      const frac = 1 - (gc + 0.5) / gableCoursesCount;
      // A字形屋從最底層平緩收斂至屋脊，保留約 2cm 頂部寬度
      const spanW = isAFrame
        ? Math.max(2.0, W * (0.18 + 0.82 * frac))
        : Math.max(1.6, (W - 0.5) * frac);
      const count = Math.max(1, Math.round(spanW / L_b));
      const bW = spanW / count;
      const yAbs = actualWallH + gc * H_b;
      const yCenter = roofYBase + gc * H_b + H_b / 2;
      const startX = isShed ? (-W / 2 + 0.25) : (-spanW / 2);

      for (let i = 0; i < count; i++) {
        const x = startX + bW * (i + 0.5);
        // A字形屋正面保留底部小拱門與中上層閣樓小窗！
        const skipAFrameFront = isAFrame && (
          (yAbs + H_b * 0.5 < doorH && Math.abs(x - doorCenterX) < doorW * 0.5) ||
          (hasWindows && yAbs >= totalHeight * 0.46 && yAbs <= totalHeight * 0.64 && Math.abs(x) < 1.15)
        );
        if (!skipAFrameFront) {
          pushBrick({
            x, y: yCenter, z: D / 2 - T_b / 2,
            sx: bW - 0.08, sy: H_b - 0.06, sz: T_b - 0.04,
            rx: 0, ry: 0, rz: 0,
            part: 'gable', side: 'front', course: courses + gc,
            zone: isAFrame && yAbs < doorH ? 'ground_openings' : 'roof_junction'
          });
        }
        pushBrick({
          x, y: yCenter, z: -D / 2 + T_b / 2,
          sx: bW - 0.08, sy: H_b - 0.06, sz: T_b - 0.04,
          rx: 0, ry: 0, rz: 0,
          part: 'gable', side: 'back', course: courses + gc,
          zone: 'roof_junction'
        });
      }
    }
  }

  // --- 3. 結構補強構件（特別設計：扶壁柱朝前後 Z 軸延伸，完全避開左右 3 cm 夾具固定區！）---
  if (design.reinforcements?.buttresses) {
    const buttressCourses = Math.max(3, Math.floor(courses * 0.62));
    const corners = [
      { sx: -1, sz: 1 },
      { sx: 1, sz: 1 },
      { sx: -1, sz: -1 },
      { sx: 1, sz: -1 }
    ];
    for (const corner of corners) {
      for (let c = 0; c < buttressCourses; c++) {
        const taper = 1 - (c / buttressCourses) * 0.45;
        const proj = Math.min(2.2, Math.max(1.2, (BOX_CONSTRAINTS.maxBuildDepth - D) * 0.48)) * taper;
        const actualProj = Math.max(1.2, proj);
        const yCenter = baseOffsetY + c * H_b + H_b / 2;
        pushBrick({
          x: corner.sx * (W / 2 - 0.75),
          y: yCenter,
          z: corner.sz * (D / 2 + actualProj / 2 - 0.1),
          sx: 1.5, sy: H_b - 0.06, sz: actualProj,
          rx: 0, ry: 0, rz: 0,
          part: 'buttress', course: c, zone: 'base_corners'
        });
      }
    }
  }

  if (design.reinforcements?.shearWall) {
    const innerW = Math.max(3, W - T_b * 2 - 0.4);
    const nShear = Math.max(2, Math.round(innerW / L_b));
    const bw = innerW / nShear;
    for (let c = 0; c < courses; c++) {
      const yCenter = baseOffsetY + c * H_b + H_b / 2;
      for (let i = 0; i < nShear; i++) {
        const x = -innerW / 2 + bw * (i + 0.5);
        pushBrick({
          x, y: yCenter, z: 0,
          sx: bw - 0.08, sy: H_b - 0.06, sz: 1.0,
          rx: 0, ry: 0, rz: 0,
          part: 'shearwall', course: c, zone: 'wall_joints'
        });
      }
    }
  }

  // --- 5. 重心高度計算 & 實體外包絡尺寸 (Envelope) 精確掃描 ---
  let weightedY = 0;
  let totalMass = 0;
  let maxAbsX = W / 2;
  let maxAbsZ = D / 2;
  let maxTopY = baseOffsetY + actualWallH;

  for (const b of bricks) {
    const m = BRICK_SPEC.weightGrams;
    weightedY += b.y * m;
    totalMass += m;

    // 考慮斜屋頂旋轉後的真實外邊界投影
    const cosZ = Math.abs(Math.cos(b.rz || 0));
    const sinZ = Math.abs(Math.sin(b.rz || 0));
    const halfX = (b.sx * cosZ + b.sy * sinZ) * 0.5;
    const halfY = (b.sx * sinZ + b.sy * cosZ) * 0.5;
    const halfZ = b.sz * 0.5;

    maxAbsX = Math.max(maxAbsX, Math.abs(b.x) + halfX);
    maxAbsZ = Math.max(maxAbsZ, Math.abs(b.z) + halfZ);
    maxTopY = Math.max(maxTopY, b.y + halfY);
  }

  // 學生自製屋頂負重估計（僅用於重心高度與振動受力計算，不計入磚塊數！）
  const roofWeightMult = design.roofWeight === 'light' ? 0.34 : (design.roofWeight === 'heavy' ? 0.88 : 0.56);
  const customRoofMass = Math.round((W * D * roofWeightMult) * 10) / 10;
  weightedY += (roofYBase + roofH * 0.45) * customRoofMass;
  totalMass += customRoofMass;

  const roofExtraX = design.roofType === 'flat' ? 0.3 : overhangX;
  const roofExtraZ = design.roofType === 'flat' ? 0.3 : overhangZ;
  maxAbsX = Math.max(maxAbsX, W / 2 + roofExtraX);
  maxAbsZ = Math.max(maxAbsZ, D / 2 + roofExtraZ);
  maxTopY = Math.max(maxTopY, roofYBase + roofH + 0.65);

  const centerOfGravityY = totalMass > 0 ? weightedY / totalMass : totalHeight * 0.45;
  const actualSpanX = Math.round(maxAbsX * 2 * 10) / 10;
  const actualSpanZ = Math.round(maxAbsZ * 2 * 10) / 10;
  const actualTotalH = Math.round(maxTopY * 10) / 10;

  // --- 6. 課程空間合規檢核（19.5×19.5×30 cm 裝箱限界 + 左右各 3 cm 夾具淨空）---
  const clampViolationX = actualSpanX > BOX_CONSTRAINTS.maxBuildWidth + 0.05;
  const depthViolationZ = actualSpanZ > BOX_CONSTRAINTS.maxBuildDepth + 0.05;
  const heightViolationY = actualTotalH > BOX_CONSTRAINTS.maxHeight + 0.05;
  const complianceIssues = [];

  if (clampViolationX) {
    const intrudeEachSide = Math.round(((actualSpanX - BOX_CONSTRAINTS.maxBuildWidth) / 2) * 10) / 10;
    complianceIssues.push(`寬度超出夾具淨空區（含屋簷實際寬 ${actualSpanX} cm > 上限 ${BOX_CONSTRAINTS.maxBuildWidth} cm，已侵犯左右 3 cm 夾具區各約 ${intrudeEachSide} cm）`);
  }
  if (depthViolationZ) {
    complianceIssues.push(`深度超出 ${BOX_CONSTRAINTS.maxBuildDepth} cm 裝箱限界（含屋簷／扶壁實際深 ${actualSpanZ} cm > 上限 ${BOX_CONSTRAINTS.maxBuildDepth} cm）`);
  }
  if (heightViolationY) {
    complianceIssues.push(`總高度超出 ${BOX_CONSTRAINTS.maxHeight} cm 盒子上限（實際總高 ${actualTotalH} cm > 上限 ${BOX_CONSTRAINTS.maxHeight} cm）`);
  }

  const netBricks = bricks.length;
  const totalWithBuffer = Math.ceil(netBricks * (1 + BRICK_SPEC.bufferRatio));
  const icingGrams = Math.round(netBricks * BRICK_SPEC.icingGramsPerBrick + 24);
  const totalWeightGrams = Math.round(totalMass + icingGrams);

  return {
    bricks,
    counts: {
      walls: counts.walls,
      gable: counts.gable,
      gableAndRoof: counts.gable, // 僅計山形面積山牆磚塊，屋頂大平面不計磚
      reinforcement: counts.reinforcement,
      netTotal: netBricks,
      withBuffer: totalWithBuffer,
      courses,
      gableCourses: gableCoursesCount
    },
    metrics: {
      actualWallH,
      roofH,
      totalHeight: actualTotalH,
      actualSpanX,
      actualSpanZ,
      centerOfGravityY: Math.round(centerOfGravityY * 10) / 10,
      cogRatio: centerOfGravityY / Math.max(1, actualTotalH),
      icingGrams,
      customRoofMass: Math.round(customRoofMass),
      totalWeightGrams,
      isBrickRoof: false,
      baseOffsetY,
      overhangX,
      overhangZ
    },
    compliance: {
      ok: complianceIssues.length === 0,
      clampViolationX,
      depthViolationZ,
      heightViolationY,
      issues: complianceIssues,
      leftClearanceCm: Math.round((BOX_CONSTRAINTS.boardWidth / 2 - maxAbsX) * 10) / 10,
      rightClearanceCm: Math.round((BOX_CONSTRAINTS.boardWidth / 2 - maxAbsX) * 10) / 10
    },
    orientation: orient,
    orientAdvice
  };
}
