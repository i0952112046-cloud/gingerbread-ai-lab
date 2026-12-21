// ==========================================================================
// 三分力學七分甜 — 3×1.5×1 cm 精準區間切磚引擎、門窗幾何定義 & 19.5×19.5×30 合規檢核
// 採用真實砌磚區間裁切（Interval Clipping），徹底解決門窗處整排掏空或錯位問題！
// ==========================================================================

import { BRICK_SPEC, BRICK_ORIENTATIONS, BOX_CONSTRAINTS } from './constants.js';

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
    reason: `系統推薦「薄牆立砌 (厚 1.0 cm)」：目前為低矮精巧結構（牆高 ${design.wallHeight} cm），在 ${BOX_CONSTRAINTS.boardWidth} cm 限界扣左右 ${BOX_CONSTRAINTS.clampMarginX} cm 夾具的 ${BOX_CONSTRAINTS.maxBuildWidth} cm 淨寬內可省約 30% 磚數並保留較大室內空間！`
  };
}

export function getRoofHeight(design) {
  const span = Math.min(design.width, design.depth);
  switch (design.roofType) {
    case 'flat': return 1.0;
    case 'aframe': return Math.max(9, Math.min(24, Number(design.wallHeight) || 12));
    case 'shed': return Math.round(span * 0.36 * 10) / 10;
    case 'steep': return Math.round(span * 0.72 * 10) / 10;
    case 'pyramid': return Math.round(span * 0.50 * 10) / 10;
    case 'gable':
    default:
      return Math.round(span * 0.44 * 10) / 10;
  }
}

/**
 * 從實牆區間 [min, max] 精準扣除門／窗開孔區間陣列 [[h0, h1], ...]
 * 保留所有實牆小段（確保永遠不會誤刪整塊磚造成水平裂縫！）
 */
function subtractHoles(segMin, segMax, holes) {
  let segments = [[segMin, segMax]];
  for (const [h0, h1] of holes) {
    const next = [];
    for (const [s0, s1] of segments) {
      if (h1 <= s0 + 0.05 || h0 >= s1 - 0.05) {
        next.push([s0, s1]);
      } else {
        if (h0 > s0 + 0.35) next.push([s0, h0]);
        if (h1 < s1 - 0.35) next.push([h1, s1]);
      }
    }
    segments = next;
  }
  return segments;
}

/**
 * 在一個實牆連續區間 [s0, s1] 上，依據磚長 L_b 與錯縫偏移量 staggerOffset 精準切磚！
 */
function tileBricksAlongInterval(s0, s1, brickLen, staggerOffset) {
  const result = [];
  const firstJoint = Math.ceil((s0 - staggerOffset) / brickLen) * brickLen + staggerOffset;
  let cur = s0;
  let nextEdge = firstJoint;
  while (cur < s1 - 0.12) {
    let end = Math.min(s1, nextEdge);
    // 避免出現太細碎的 < 0.45cm 碎塊，併入前一塊或直接延伸至開孔邊
    if (end - cur < 0.45 && end < s1) {
      nextEdge += brickLen;
      end = Math.min(s1, nextEdge);
    }
    if (s1 - end > 0 && s1 - end < 0.45) {
      end = s1;
    }
    const len = end - cur;
    if (len >= 0.3) {
      result.push({ center: (cur + end) * 0.5, len });
    }
    cur = end;
    nextEdge += brickLen;
  }
  return result;
}

/**
 * 計算精確的門與窗戶 3D 幾何定義（同時供切磚引擎與 3D 門窗框裝飾使用，100% 一致！）
 */
function buildOpeningsSpec(design, W, D, actualWallH, totalHeight, T_b, H_b, isAFrame) {
  const openFrac = Math.min(0.55, Math.max(0.10, (design.openingRatio || 25) / 100));
  const isAsym = design.symmetry === 'asymmetric';
  const openings = [];

  if (isAFrame) {
    // A字形落地三角屋：底部正中拱門 + 中上層小閣樓方窗（精準對照經典 A-Frame！）
    const doorW = Math.min(3.2, Math.max(2.2, W * 0.24));
    const doorH = Math.min(totalHeight * 0.32, Math.max(3.0, totalHeight * 0.27));
    openings.push({
      type: 'door', side: 'front',
      x: 0, y0: 0, y1: doorH, w: doorW, arched: true
    });
    if (openFrac >= 0.15 && totalHeight >= 8.5) {
      const attW = Math.min(2.1, Math.max(1.5, W * 0.16));
      const attY0 = totalHeight * 0.45;
      const attY1 = Math.min(totalHeight * 0.69, attY0 + attW);
      openings.push({
        type: 'window', side: 'front',
        x: 0, y0: attY0, y1: attY1, w: attW
      });
    }
    return openings;
  }

  // --- 一般屋型（經典雙坡 / 尖塔 / 單坡 / 平頂 / 四坡）---
  const usableW = Math.max(4.0, W - T_b * 2);
  // 確保門不會過寬，保留兩側牆柱與窗戶空間
  const doorW = Math.min(usableW * 0.32, Math.max(2.1, Math.min(3.2, W * (0.17 + openFrac * 0.18))));
  const doorH = Math.min(actualWallH - H_b * 1.15, Math.max(3.2, actualWallH * 0.56));
  const doorX = isAsym ? Math.min(W / 2 - T_b - doorW / 2 - 0.6, W * 0.20) : 0;

  openings.push({
    type: 'door', side: 'front',
    x: doorX, y0: 0, y1: doorH, w: doorW, arched: !isAsym && openFrac < 0.42
  });

  // 正面窗戶配置（依對稱性、開窗率與高度自動配置，完全對齊手繪範例！）
  if (openFrac >= 0.15 && actualWallH >= 6) {
    const isTallGlass = openFrac >= 0.42; // 大落地窗玻璃屋
    const isTallTower = actualWallH >= 15 && W <= 10.5; // 夢幻高塔城堡

    if (isTallTower) {
      // 高塔：門口正上方開一扇典雅高窗
      const wW = Math.min(2.4, usableW * 0.38);
      const y0 = Math.max(doorH + 1.8, actualWallH * 0.56);
      const y1 = Math.min(actualWallH - 1.5, y0 + Math.min(3.4, actualWallH * 0.22));
      if (y1 - y0 >= 1.5) {
        openings.push({ type: 'window', side: 'front', x: 0, y0, y1, w: wW });
      }
    } else if (isAsym) {
      // 不對稱別墅：門在右側，左側開一扇寬景大窗
      const leftAvail = (doorX - doorW / 2) - (-W / 2 + T_b) - 1.0;
      if (leftAvail >= 1.8) {
        const wW = Math.min(leftAvail, Math.max(2.2, W * 0.28));
        const wX = (-W / 2 + T_b + (doorX - doorW / 2)) * 0.5;
        const y0 = Math.max(2.0, actualWallH * 0.34);
        const y1 = Math.min(actualWallH - H_b * 1.1, y0 + Math.min(3.4, actualWallH * 0.34));
        if (y1 - y0 >= 1.4) {
          openings.push({ type: 'window', side: 'front', x: wX, y0, y1, w: wW });
        }
      }
    } else {
      // 左右對稱經典雙窗（如經典童話屋、大窗玻璃屋）
      const sideSpace = (W / 2 - T_b) - (doorW / 2) - 0.9;
      if (sideSpace >= 1.5) {
        const wW = Math.min(sideSpace, isTallGlass ? Math.max(2.2, W * 0.24) : Math.max(1.7, W * 0.18));
        const wCenter = (doorW / 2 + (W / 2 - T_b)) * 0.5;
        const y0 = isTallGlass ? Math.max(1.0, H_b) : Math.max(2.0, actualWallH * 0.32);
        const y1 = Math.min(
          actualWallH - H_b * 1.05,
          isTallGlass ? Math.max(y0 + 3.5, actualWallH * 0.78) : y0 + Math.min(2.6, Math.max(1.8, actualWallH * 0.30))
        );
        if (y1 - y0 >= 1.4) {
          openings.push({ type: 'window', side: 'front', x: -wCenter, y0, y1, w: wW });
          openings.push({ type: 'window', side: 'front', x:  wCenter, y0, y1, w: wW });
        }
      }
    }
  }

  // 左右側牆窗戶（與正面窗高對齊）
  if (openFrac >= 0.20 && D >= 9 && actualWallH >= 6.5) {
    const isTallGlass = openFrac >= 0.42;
    const swW = Math.min(D * 0.32, isTallGlass ? 3.8 : 2.4);
    const sy0 = isTallGlass ? Math.max(1.2, H_b) : Math.max(2.2, actualWallH * 0.34);
    const sy1 = Math.min(actualWallH - H_b * 1.1, isTallGlass ? actualWallH * 0.76 : sy0 + Math.min(2.6, actualWallH * 0.30));
    if (sy1 - sy0 >= 1.4) {
      openings.push({ type: 'window', side: 'left', z: 0, y0: sy0, y1: sy1, w: swW });
      openings.push({ type: 'window', side: 'right', z: isAsym ? D * 0.10 : 0, y0: sy0, y1: sy1, w: isAsym ? swW * 1.2 : swW });
    }
  }

  return openings;
}

/**
 * 核心引擎：精準區間切磚生成真實 3×1.5×1 cm 磚塊陣列、BOM、門窗列表與合規檢核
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
  // 累計精確磚長折算（切半塊算 0.5 塊，避免半磚重複當一整塊灌水！）
  const eqLengths = { walls: 0, gable: 0, reinforcement: 0 };

  const pushBrick = (brick) => {
    bricks.push(brick);
    const mainLen = Math.max(brick.sx, brick.sz);
    const frac = Math.min(1.0, Math.max(0.35, mainLen / L_b));
    if (brick.part === 'wall') {
      counts.walls++;
      eqLengths.walls += frac;
    } else if (brick.part === 'gable') {
      counts.gable++;
      eqLengths.gable += frac;
    } else if (brick.part === 'roof') {
      counts.roof++;
    } else {
      counts.reinforcement++;
      eqLengths.reinforcement += frac;
    }
  };

  // --- 0. 選配：擴大基礎墊層 (Base Plinth) ---
  let baseOffsetY = 0;
  if (design.reinforcements?.basePlinth) {
    const plinthH = 1.0;
    const padW = Math.min(Math.max(W, BOX_CONSTRAINTS.maxBuildWidth), W + 1.2);
    const padD = Math.min(BOX_CONSTRAINTS.maxBuildDepth, D + 1.8);
    for (const seg of tileBricksAlongInterval(-padW / 2, padW / 2, L_b, 0)) {
      pushBrick({ x: seg.center, y: plinthH / 2, z: padD / 2 - 0.75, sx: seg.len - 0.08, sy: plinthH - 0.06, sz: 1.46, rx: 0, ry: 0, rz: 0, part: 'plinth', zone: 'base_corners', course: -1 });
      pushBrick({ x: seg.center, y: plinthH / 2, z: -padD / 2 + 0.75, sx: seg.len - 0.08, sy: plinthH - 0.06, sz: 1.46, rx: 0, ry: 0, rz: 0, part: 'plinth', zone: 'base_corners', course: -1 });
    }
    for (const seg of tileBricksAlongInterval(-padD / 2 + 1.5, padD / 2 - 1.5, L_b, 0)) {
      pushBrick({ x: -padW / 2 + 0.75, y: plinthH / 2, z: seg.center, sx: 1.46, sy: plinthH - 0.06, sz: seg.len - 0.08, rx: 0, ry: 0, rz: 0, part: 'plinth', zone: 'base_corners', course: -1 });
      pushBrick({ x: padW / 2 - 0.75, y: plinthH / 2, z: seg.center, sx: 1.46, sy: plinthH - 0.06, sz: seg.len - 0.08, rx: 0, ry: 0, rz: 0, part: 'plinth', zone: 'base_corners', course: -1 });
    }
    baseOffsetY = plinthH;
  }

  // 建立精準門窗清單（與 3D 門窗框 100% 同步！）
  const openings = buildOpeningsSpec(design, W, D, actualWallH, totalHeight, T_b, H_b, isAFrame);

  const getHolesForCourse = (side, y0, y1) => {
    const holes = [];
    for (const op of openings) {
      if (op.side !== side) continue;
      // 該層磚若與開孔在垂直方向有超過 30% 重疊，就精準切出該開孔寬度
      const overlap = Math.min(y1, op.y1) - Math.max(y0, op.y0);
      if (overlap > H_b * 0.25) {
        const cPos = side === 'front' ? op.x : op.z;
        holes.push([cPos - op.w * 0.5, cPos + op.w * 0.5]);
      }
    }
    return holes;
  };

  // --- 1. 四面承重主牆（精準區間切磚＋真實轉角交丁咬合）---
  const isRunning = design.bondType !== 'stack';

  for (let c = 0; c < courses; c++) {
    const y0 = c * H_b;
    const y1 = y0 + H_b;
    const yCenter = baseOffsetY + y0 + H_b * 0.5;
    const stagger = isRunning && (c % 2 === 1);
    const staggerShift = stagger ? L_b * 0.5 : 0;

    const getWallZone = (isFront, posAlong, halfLen) => {
      const nearCorner = Math.abs(posAlong) > halfLen - T_b * 1.8;
      if (c >= courses - 2) return 'roof_junction';
      if (c <= 2 && nearCorner) return 'base_corners';
      if (isFront && c <= Math.ceil(courses * 0.58)) return 'ground_openings';
      if (c >= Math.floor(courses * 0.6)) return 'upper_tower';
      return 'wall_joints';
    };

    const fbMin = stagger ? (-W / 2 + T_b) : (-W / 2);
    const fbMax = stagger ? (W / 2 - T_b) : (W / 2);

    // 前牆（精準扣除門洞與左右窗戶！）
    const frontHoles = getHolesForCourse('front', y0, y1);
    for (const [s0, s1] of subtractHoles(fbMin, fbMax, frontHoles)) {
      for (const b of tileBricksAlongInterval(s0, s1, L_b, staggerShift)) {
        pushBrick({
          x: b.center, y: yCenter, z: D / 2 - T_b / 2,
          sx: b.len - 0.08, sy: H_b - 0.06, sz: T_b - 0.04,
          rx: 0, ry: 0, rz: 0,
          part: 'wall', side: 'front', course: c,
          zone: getWallZone(true, b.center, W / 2)
        });
      }
    }

    // 後牆
    for (const b of tileBricksAlongInterval(fbMin, fbMax, L_b, staggerShift)) {
      pushBrick({
        x: b.center, y: yCenter, z: -D / 2 + T_b / 2,
        sx: b.len - 0.08, sy: H_b - 0.06, sz: T_b - 0.04,
        rx: 0, ry: 0, rz: 0,
        part: 'wall', side: 'back', course: c,
        zone: getWallZone(false, b.center, W / 2)
      });
    }

    // 左右側牆
    const lrMin = stagger ? (-D / 2) : (-D / 2 + T_b);
    const lrMax = stagger ? (D / 2) : (D / 2 - T_b);

    const leftHoles = getHolesForCourse('left', y0, y1);
    for (const [s0, s1] of subtractHoles(lrMin, lrMax, leftHoles)) {
      for (const b of tileBricksAlongInterval(s0, s1, L_b, staggerShift)) {
        pushBrick({
          x: -W / 2 + T_b / 2, y: yCenter, z: b.center,
          sx: T_b - 0.04, sy: H_b - 0.06, sz: b.len - 0.08,
          rx: 0, ry: 0, rz: 0,
          part: 'wall', side: 'left', course: c,
          zone: getWallZone(false, b.center, D / 2)
        });
      }
    }

    const rightHoles = getHolesForCourse('right', y0, y1);
    for (const [s0, s1] of subtractHoles(lrMin, lrMax, rightHoles)) {
      for (const b of tileBricksAlongInterval(s0, s1, L_b, staggerShift)) {
        pushBrick({
          x: W / 2 - T_b / 2, y: yCenter, z: b.center,
          sx: T_b - 0.04, sy: H_b - 0.06, sz: b.len - 0.08,
          rx: 0, ry: 0, rz: 0,
          part: 'wall', side: 'right', course: c,
          zone: getWallZone(false, b.center, D / 2)
        });
      }
    }
  }

  // --- 2. 前後山形面積（三角山牆）：貼合屋頂斜度逐層切磚，屋頂大平面不計磚！---
  const roofYBase = baseOffsetY + actualWallH;
  const overhangX = 0.55;
  const overhangZ = 0.65;
  let gableCoursesCount = 0;

  if (design.roofType === 'gable' || design.roofType === 'steep' || design.roofType === 'shed' || isAFrame) {
    gableCoursesCount = Math.max(2, Math.floor(roofH / H_b));
    const isShed = design.roofType === 'shed';
    for (let gc = 0; gc < gableCoursesCount; gc++) {
      const yAbs0 = actualWallH + gc * H_b;
      const yAbs1 = yAbs0 + H_b;
      const yCenter = roofYBase + gc * H_b + H_b * 0.5;
      // 依該層上緣高度貼合斜屋頂內側，消除台階外露與縫隙！
      const frac = Math.max(0.08, 1 - (gc + 0.68) / gableCoursesCount);
      const spanW = isAFrame
        ? Math.max(1.8, W * (0.14 + 0.86 * frac))
        : Math.max(1.4, (W - 0.2) * frac);

      const gMin = isShed ? (-W / 2 + 0.15) : (-spanW / 2);
      const gMax = isShed ? (gMin + spanW) : (spanW / 2);
      const staggerShift = (isRunning && (courses + gc) % 2 === 1) ? L_b * 0.5 : 0;

      // A字形屋正面精準扣除門洞與閣樓小窗
      const frontGableHoles = isAFrame ? getHolesForCourse('front', yAbs0, yAbs1) : [];
      for (const [s0, s1] of subtractHoles(gMin, gMax, frontGableHoles)) {
        for (const b of tileBricksAlongInterval(s0, s1, L_b, staggerShift)) {
          pushBrick({
            x: b.center, y: yCenter, z: D / 2 - T_b / 2,
            sx: b.len - 0.08, sy: H_b - 0.06, sz: T_b - 0.04,
            rx: 0, ry: 0, rz: 0,
            part: 'gable', side: 'front', course: courses + gc,
            zone: isAFrame && yAbs0 < totalHeight * 0.35 ? 'ground_openings' : 'roof_junction'
          });
        }
      }

      // 後山牆
      for (const b of tileBricksAlongInterval(gMin, gMax, L_b, staggerShift)) {
        pushBrick({
          x: b.center, y: yCenter, z: -D / 2 + T_b / 2,
          sx: b.len - 0.08, sy: H_b - 0.06, sz: T_b - 0.04,
          rx: 0, ry: 0, rz: 0,
          part: 'gable', side: 'back', course: courses + gc,
          zone: 'roof_junction'
        });
      }
    }
  }

  // --- 3. 結構補強構件（前後向扶壁避開左右 3 cm 夾具區 ＋ 內部剪力牆）---
  if (design.reinforcements?.buttresses) {
    const buttressCourses = Math.max(2, Math.floor((isAFrame ? gableCoursesCount : courses) * 0.55));
    const corners = [{ sx: -1, sz: 1 }, { sx: 1, sz: 1 }, { sx: -1, sz: -1 }, { sx: 1, sz: -1 }];
    for (const corner of corners) {
      for (let c = 0; c < buttressCourses; c++) {
        const taper = 1 - (c / buttressCourses) * 0.45;
        const proj = Math.max(1.2, Math.min(2.2, (BOX_CONSTRAINTS.maxBuildDepth - D) * 0.45) * taper);
        const yCenter = baseOffsetY + c * H_b + H_b / 2;
        pushBrick({
          x: corner.sx * (W / 2 - 0.75),
          y: yCenter,
          z: corner.sz * (D / 2 + proj / 2 - 0.1),
          sx: 1.46, sy: H_b - 0.06, sz: proj,
          rx: 0, ry: 0, rz: 0,
          part: 'buttress', course: c, zone: 'base_corners'
        });
      }
    }
  }

  if (design.reinforcements?.shearWall) {
    const shearCourses = isAFrame ? Math.max(3, Math.floor(gableCoursesCount * 0.65)) : courses;
    for (let c = 0; c < shearCourses; c++) {
      const yCenter = baseOffsetY + c * H_b + H_b / 2;
      const frac = isAFrame ? Math.max(0.25, 1 - c / Math.max(1, gableCoursesCount)) : 1;
      const innerW = Math.max(2.5, (W - T_b * 2 - 0.4) * frac);
      for (const b of tileBricksAlongInterval(-innerW / 2, innerW / 2, L_b, 0)) {
        pushBrick({
          x: b.center, y: yCenter, z: 0,
          sx: b.len - 0.08, sy: H_b - 0.06, sz: 0.96,
          rx: 0, ry: 0, rz: 0,
          part: 'shearwall', course: c, zone: 'wall_joints'
        });
      }
    }
  }

  // --- 4. 重心高度計算 & 實體包絡掃描 ---
  let weightedY = 0;
  let totalMass = 0;
  let maxAbsX = W / 2;
  let maxAbsZ = D / 2;
  let maxTopY = baseOffsetY + actualWallH;

  for (const b of bricks) {
    const mainLen = Math.max(b.sx, b.sz);
    const m = BRICK_SPEC.weightGrams * Math.min(1, Math.max(0.35, mainLen / L_b));
    weightedY += b.y * m;
    totalMass += m;

    maxAbsX = Math.max(maxAbsX, Math.abs(b.x) + b.sx * 0.5);
    maxAbsZ = Math.max(maxAbsZ, Math.abs(b.z) + b.sz * 0.5);
    maxTopY = Math.max(maxTopY, b.y + b.sy * 0.5);
  }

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

  // --- 5. 合規檢核 ---
  const clampViolationX = actualSpanX > BOX_CONSTRAINTS.maxBuildWidth + 0.05;
  const depthViolationZ = actualSpanZ > BOX_CONSTRAINTS.maxBuildDepth + 0.05;
  const heightViolationY = actualTotalH > BOX_CONSTRAINTS.maxHeight + 0.05;
  const complianceIssues = [];

  if (clampViolationX) {
    const intrudeEachSide = Math.round(((actualSpanX - BOX_CONSTRAINTS.maxBuildWidth) / 2) * 10) / 10;
    complianceIssues.push(`寬度超出夾具淨空區（含屋簷實際寬 ${actualSpanX} cm > 上限 ${BOX_CONSTRAINTS.maxBuildWidth} cm，已侵犯左右 ${BOX_CONSTRAINTS.clampMarginX} cm 夾具區各約 ${intrudeEachSide} cm）`);
  }
  if (depthViolationZ) {
    complianceIssues.push(`深度超出 ${BOX_CONSTRAINTS.maxBuildDepth} cm 裝箱限界（含屋簷／扶壁實際深 ${actualSpanZ} cm > 上限 ${BOX_CONSTRAINTS.maxBuildDepth} cm）`);
  }
  if (heightViolationY) {
    complianceIssues.push(`總高度超出 ${BOX_CONSTRAINTS.maxHeight} cm 盒子上限（實際總高 ${actualTotalH} cm > 上限 ${BOX_CONSTRAINTS.maxHeight} cm）`);
  }

  // 依實際磚長折算整數需求磚塊數（避免半塊磚被誤當成整塊灌水！）
  const wallCountEq = Math.ceil(eqLengths.walls);
  const gableCountEq = Math.ceil(eqLengths.gable);
  const reinforceCountEq = Math.ceil(eqLengths.reinforcement);
  const netBricks = wallCountEq + gableCountEq + reinforceCountEq;
  const totalWithBuffer = Math.ceil(netBricks * (1 + BRICK_SPEC.bufferRatio));
  const icingGrams = Math.round(netBricks * BRICK_SPEC.icingGramsPerBrick + 24);
  const totalWeightGrams = Math.round(totalMass + icingGrams);

  return {
    bricks,
    openings,
    counts: {
      walls: wallCountEq,
      gable: gableCountEq,
      gableAndRoof: gableCountEq,
      reinforcement: reinforceCountEq,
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
