// ==========================================================================
// 三分力學七分甜 — 12 大建築原型 3×1.5×1 cm 真實逐磚引擎 & 19.5×19.5×30 合規檢核
// 支援：雙坡、A字屋、極地冰屋、階梯金字塔、圓柱燈塔、東方亭台、多塔城堡、哥德教堂、多面體球屋、尖塔、單坡、平頂
// ==========================================================================

import { BRICK_SPEC, BRICK_ORIENTATIONS, BOX_CONSTRAINTS } from './constants.js';

export function recommendOrientation(design) {
  const minFootprint = Math.min(design.width, design.depth);
  const aspectRatio = design.wallHeight / Math.max(minFootprint, 1);
  const tallArchetypes = ['lighthouse', 'castle', 'church', 'pagoda', 'steep'];

  if (design.wallHeight >= 11 || aspectRatio >= 0.9 || tallArchetypes.includes(design.roofType) || design.symmetry === 'asymmetric') {
    return {
      recommended: 'flat',
      reason: `系統推薦「標準平砌 (厚 1.5 cm)」：目前造型與高寬比 (${aspectRatio.toFixed(2)}) 較吃重側向剛性，平砌牆身較厚、糖霜接觸面積多 50%，更能抵抗 ZH-VB60S 高頻振動疲勞。`
    };
  }
  return {
    recommended: 'edge',
    reason: `系統推薦「薄牆立砌 (厚 1.0 cm)」：目前為精巧低矮結構（牆高 ${design.wallHeight} cm），在 ${BOX_CONSTRAINTS.boardWidth} cm 限界扣左右 ${BOX_CONSTRAINTS.clampMarginX} cm 夾具的 ${BOX_CONSTRAINTS.maxBuildWidth} cm 淨寬內可省約 30% 磚數並壓低重量！`
  };
}

export function getRoofHeight(design) {
  const span = Math.min(design.width, design.depth);
  switch (design.roofType) {
    case 'flat': return 1.0;
    case 'aframe': return Math.max(9, Math.min(24, Number(design.wallHeight) || 12));
    case 'igloo': return Math.max(6.5, Math.min(11, span * 0.56));
    case 'step_pyramid': return Math.max(8, Math.min(16, Number(design.wallHeight) || 11));
    case 'lighthouse': return Math.max(4.5, span * 0.42); // 燈室 + 圓錐頂
    case 'pagoda': return Math.max(5.5, span * 0.52);     // 雙層飛簷屋頂 + 寶頂
    case 'castle': return Math.max(4.5, span * 0.42);     // 主殿屋頂 + 角樓尖帽
    case 'church': return Math.max(5.5, span * 0.52);     // 主殿斜頂 + 鐘樓尖塔
    case 'geodesic': return Math.max(8.5, Math.min(13, span * 0.92));
    case 'shed': return Math.round(span * 0.36 * 10) / 10;
    case 'steep': return Math.round(span * 0.72 * 10) / 10;
    case 'pyramid': return Math.round(span * 0.50 * 10) / 10;
    case 'gable':
    default:
      return Math.round(span * 0.44 * 10) / 10;
  }
}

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

function tileBricksAlongInterval(s0, s1, brickLen, staggerOffset) {
  const result = [];
  const firstJoint = Math.ceil((s0 - staggerOffset) / brickLen) * brickLen + staggerOffset;
  let cur = s0;
  let nextEdge = firstJoint;
  while (cur < s1 - 0.12) {
    let end = Math.min(s1, nextEdge);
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

function buildOpeningsSpec(design, W, D, actualWallH, totalHeight, T_b, H_b, isAFrame) {
  const openFrac = Math.min(0.55, Math.max(0.10, (design.openingRatio || 25) / 100));
  const isAsym = design.symmetry === 'asymmetric';
  const openings = [];

  if (isAFrame) {
    const doorW = Math.min(3.2, Math.max(2.2, W * 0.24));
    const doorH = Math.min(totalHeight * 0.32, Math.max(3.0, totalHeight * 0.27));
    openings.push({ type: 'door', side: 'front', x: 0, y0: 0, y1: doorH, w: doorW, arched: true });
    if (openFrac >= 0.15 && totalHeight >= 8.5) {
      const attW = Math.min(2.1, Math.max(1.5, W * 0.16));
      const attY0 = totalHeight * 0.45;
      const attY1 = Math.min(totalHeight * 0.69, attY0 + attW);
      openings.push({ type: 'window', side: 'front', x: 0, y0: attY0, y1: attY1, w: attW });
    }
    return openings;
  }

  const usableW = Math.max(4.0, W - T_b * 2);
  const doorW = Math.min(usableW * 0.32, Math.max(2.1, Math.min(3.2, W * (0.17 + openFrac * 0.18))));
  const doorH = Math.min(actualWallH - H_b * 1.15, Math.max(3.2, actualWallH * 0.56));
  const doorX = isAsym ? Math.min(W / 2 - T_b - doorW / 2 - 0.6, W * 0.20) : 0;

  openings.push({
    type: 'door', side: 'front',
    x: doorX, y0: 0, y1: doorH, w: doorW, arched: !isAsym && openFrac < 0.42
  });

  if (openFrac >= 0.15 && actualWallH >= 6) {
    const isTallGlass = openFrac >= 0.42;
    const isTallTower = actualWallH >= 15 && W <= 10.5;

    if (isTallTower) {
      const wW = Math.min(2.4, usableW * 0.38);
      const y0 = Math.max(doorH + 1.8, actualWallH * 0.56);
      const y1 = Math.min(actualWallH - 1.5, y0 + Math.min(3.4, actualWallH * 0.22));
      if (y1 - y0 >= 1.5) openings.push({ type: 'window', side: 'front', x: 0, y0, y1, w: wW });
    } else if (isAsym) {
      const leftAvail = (doorX - doorW / 2) - (-W / 2 + T_b) - 1.0;
      if (leftAvail >= 1.8) {
        const wW = Math.min(leftAvail, Math.max(2.2, W * 0.28));
        const wX = (-W / 2 + T_b + (doorX - doorW / 2)) * 0.5;
        const y0 = Math.max(2.0, actualWallH * 0.34);
        const y1 = Math.min(actualWallH - H_b * 1.1, y0 + Math.min(3.4, actualWallH * 0.34));
        if (y1 - y0 >= 1.4) openings.push({ type: 'window', side: 'front', x: wX, y0, y1, w: wW });
      }
    } else {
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
 * 核心引擎：依建築型態生成真實 3×1.5×1 cm 磚塊陣列、BOM、門窗列表與合規檢核
 */
export function generateBrickLayout(design) {
  // 舊版 pyramid 別名相容
  const shape = design.roofType === 'pyramid' ? 'step_pyramid' : (design.roofType || 'gable');

  const orientAdvice = recommendOrientation(design);
  const resolvedOrientation = design.orientation === 'auto' ? orientAdvice.recommended : design.orientation;
  const orient = BRICK_ORIENTATIONS[resolvedOrientation] || BRICK_ORIENTATIONS.flat;

  const W = Number(design.width);
  const D = Number(design.depth);
  const H = Number(design.wallHeight);
  const L_b = orient.brickLen;      // 3.0 cm
  const T_b = orient.wallThick;     // 1.5 cm (flat) or 1.0 cm (edge)
  const H_b = orient.courseHeight;  // 1.0 cm (flat) or 1.5 cm (edge)
  const isRunning = design.bondType !== 'stack';

  const bricks = [];
  const counts = { walls: 0, gable: 0, roof: 0, reinforcement: 0 };
  const eqLengths = { walls: 0, gable: 0, reinforcement: 0 };

  const pushBrick = (brick) => {
    bricks.push(brick);
    const mainLen = Math.max(brick.sx, brick.sz);
    const frac = Math.min(1.0, Math.max(0.32, mainLen / L_b));
    if (brick.part === 'wall') { counts.walls++; eqLengths.walls += frac; }
    else if (brick.part === 'gable') { counts.gable++; eqLengths.gable += frac; }
    else if (brick.part === 'roof') { counts.roof++; }
    else { counts.reinforcement++; eqLengths.reinforcement += frac; }
  };

  // 共用輔助：砌築圓形／多邊形切線環磚（用於冰屋、燈塔、多面體球屋、城堡圓塔！）
  const addCircularRing = ({ cx = 0, cz = 0, y, radius, h = H_b, thick = T_b, part = 'wall', zone = 'wall_joints', course = 0, skipAngleFn = null }) => {
    const rEff = Math.max(1.1, radius - thick * 0.5);
    const circ = 2 * Math.PI * rEff;
    const n = Math.max(5, Math.round(circ / Math.min(L_b, Math.max(1.6, rEff * 0.92))));
    const segLen = Math.min(L_b, (circ / n) * 0.96);
    const stagger = (isRunning && course % 2 === 1) ? (Math.PI / n) : 0;

    for (let k = 0; k < n; k++) {
      const theta = (k / n) * Math.PI * 2 + stagger; // theta = PI/2 為正前方 (+Z)
      if (skipAngleFn && skipAngleFn(theta)) continue;
      const x = cx + Math.cos(theta) * rEff;
      const z = cz + Math.sin(theta) * rEff;
      pushBrick({
        x, y, z,
        sx: segLen - 0.06, sy: h - 0.06, sz: thick - 0.04,
        rx: 0, ry: -theta + Math.PI / 2, rz: 0,
        part, side: Math.sin(theta) > 0.35 ? 'front' : 'other',
        course, zone
      });
    }
  };

  // 共用輔助：砌築一層矩形四面空心方環磚（用於金字塔階梯、亭台主體、教堂鐘樓、城堡主廳！）
  const addRectRing = ({ cx = 0, cz = 0, y, rw, rd, h = H_b, thick = T_b, part = 'wall', zone = 'wall_joints', course = 0, frontHoles = [], leftHoles = [], rightHoles = [] }) => {
    const stagger = isRunning && (course % 2 === 1);
    const shift = stagger ? L_b * 0.5 : 0;
    const fbMin = stagger ? (-rw / 2 + thick) : (-rw / 2);
    const fbMax = stagger ? (rw / 2 - thick) : (rw / 2);

    for (const [s0, s1] of subtractHoles(fbMin, fbMax, frontHoles)) {
      for (const b of tileBricksAlongInterval(s0, s1, L_b, shift)) {
        pushBrick({ x: cx + b.center, y, z: cz + rd / 2 - thick / 2, sx: b.len - 0.08, sy: h - 0.06, sz: thick - 0.04, rx: 0, ry: 0, rz: 0, part, side: 'front', course, zone });
      }
    }
    for (const b of tileBricksAlongInterval(fbMin, fbMax, L_b, shift)) {
      pushBrick({ x: cx + b.center, y, z: cz - rd / 2 + thick / 2, sx: b.len - 0.08, sy: h - 0.06, sz: thick - 0.04, rx: 0, ry: 0, rz: 0, part, side: 'back', course, zone });
    }
    const lrMin = stagger ? (-rd / 2) : (-rd / 2 + thick);
    const lrMax = stagger ? (rd / 2) : (rd / 2 - thick);
    for (const [s0, s1] of subtractHoles(lrMin, lrMax, leftHoles)) {
      for (const b of tileBricksAlongInterval(s0, s1, L_b, shift)) {
        pushBrick({ x: cx - rw / 2 + thick / 2, y, z: cz + b.center, sx: thick - 0.04, sy: h - 0.06, sz: b.len - 0.08, rx: 0, ry: 0, rz: 0, part, side: 'left', course, zone });
      }
    }
    for (const [s0, s1] of subtractHoles(lrMin, lrMax, rightHoles)) {
      for (const b of tileBricksAlongInterval(s0, s1, L_b, shift)) {
        pushBrick({ x: cx + rw / 2 - thick / 2, y, z: cz + b.center, sx: thick - 0.04, sy: h - 0.06, sz: b.len - 0.08, rx: 0, ry: 0, rz: 0, part, side: 'right', course, zone });
      }
    }
  };

  // --- 0. 選配：擴大基礎墊層 (Base Plinth) ---
  let baseOffsetY = 0;
  if (design.reinforcements?.basePlinth) {
    const plinthH = 1.0;
    const padW = Math.min(BOX_CONSTRAINTS.maxBuildWidth, Math.max(W, W + 1.0));
    const padD = Math.min(BOX_CONSTRAINTS.maxBuildDepth, D + 1.6);
    addRectRing({ y: plinthH / 2, rw: padW, rd: padD, h: plinthH, thick: 1.5, part: 'plinth', zone: 'base_corners', course: -1 });
    baseOffsetY = plinthH;
  }

  let openings = [];
  let courses = Math.max(4, Math.round(H / H_b));
  let actualWallH = courses * H_b;
  let roofH = getRoofHeight(design);
  let gableCoursesCount = 0;
  const overhangX = 0.55;
  const overhangZ = 0.65;
  const shapeMeta = {}; // 供 scene3d 精準對齊專屬屋頂與裝飾！

  // =========================================================================
  // 0. 通用 AI 多量體自由組合 3×1.5×1 cm 逐磚引擎（路線一核心！）
  // 只要 design.customBlueprint.volumes 存在，即可即時把任意創意造型拼成真實逐磚 3D 模型！
  // =========================================================================
  const customBp = design.customBlueprint;
  if (customBp && Array.isArray(customBp.volumes) && customBp.volumes.length > 0) {
    const scaleX = Math.max(0.55, Math.min(1.45, W / Math.max(4, customBp.baseW || W)));
    const scaleZ = Math.max(0.55, Math.min(1.45, D / Math.max(4, customBp.baseD || D)));
    const scaleY = Math.max(0.55, Math.min(1.45, H / Math.max(4, customBp.baseH || H)));
    const scaleR = Math.min(scaleX, scaleZ);

    const resolvedVolumes = [];
    let maxWallTopY = 0;
    let maxOverallTopY = 0;
    let totalCoursesMax = 0;
    let totalGableCoursesMax = 0;

    for (let vi = 0; vi < customBp.volumes.length; vi++) {
      const rawV = customBp.volumes[vi];
      const kind = rawV.kind || 'box';
      const vx = (Number(rawV.x) || 0) * scaleX;
      const vy = Math.max(0, (Number(rawV.y) || 0) * scaleY);
      const vz = (Number(rawV.z) || 0) * scaleZ;
      const vw = Math.max(2.0, (Number(rawV.w) || 5.0) * scaleX);
      const vd = Math.max(2.0, (Number(rawV.d) || 5.0) * scaleZ);
      const vh = Math.max(H_b * 2, (Number(rawV.h) || 6.0) * scaleY);
      const vrBot = Math.max(1.2, (Number(rawV.rBottom) || vw * 0.5) * scaleR);
      const vrTop = Math.max(0.95, (Number(rawV.rTop) || vrBot * 0.85) * scaleR);
      const vRoof = rawV.roof || 'none';
      const vRoofH = vRoof === 'none' ? 0 : Math.max(0.6, (Number(rawV.roofHeight) || 3.0) * scaleY);
      const vRoofColor = rawV.roofColor || '#C97B42';
      const vCourses = Math.max(2, Math.round(vh / H_b));
      const vActualH = vCourses * H_b;
      const vThinT = (vw < 4.5 || vd < 4.5 || vrBot < 2.2) ? Math.min(T_b, 1.05) : T_b;
      const vStartY = baseOffsetY + vy;

      totalCoursesMax = Math.max(totalCoursesMax, Math.round((vy + vActualH) / H_b));
      maxWallTopY = Math.max(maxWallTopY, vy + vActualH);
      maxOverallTopY = Math.max(maxOverallTopY, baseOffsetY + vy + vActualH + vRoofH);

      const volMeta = {
        label: rawV.label || `量體 ${vi + 1}`,
        kind,
        x: vx,
        y: vStartY,
        z: vz,
        w: vw,
        d: vd,
        h: vActualH,
        rBottom: vrBot,
        rTop: vrTop,
        roof: vRoof,
        roofHeight: vRoofH,
        roofColor: vRoofColor,
        tiers: []
      };

      if (kind === 'cylinder') {
        const doorH = rawV.hasDoor ? Math.min(3.4, vActualH * 0.45) : 0;
        for (let c = 0; c < vCourses; c++) {
          const frac = c / Math.max(1, vCourses - 1);
          const r = vrBot + (vrTop - vrBot) * frac;
          const yCenter = vStartY + c * H_b + H_b * 0.5;
          const inDoor = rawV.hasDoor && (c * H_b < doorH);
          addCircularRing({
            cx: vx, cz: vz, y: yCenter, radius: r, thick: vThinT, course: c,
            part: 'wall',
            zone: vy + c * H_b > 11 ? 'upper_tower' : (c < 2 ? 'base_corners' : 'wall_joints'),
            skipAngleFn: inDoor ? (th) => Math.sin(th) > 0.86 && Math.abs(Math.cos(th)) * r < Math.min(1.2, r * 0.48) : null
          });
        }
        if (rawV.hasDoor && doorH >= 2.0) {
          openings.push({ type: 'door', side: 'front', x: vx, y0: vy, y1: vy + doorH, w: Math.min(2.2, vrBot * 0.85), customZ: vz + vrBot - 0.2 });
        }
        if (rawV.windows > 0 && vActualH >= 6.5) {
          const wy0 = vy + Math.max(doorH + 1.0, vActualH * 0.48);
          const wy1 = Math.min(vy + vActualH - 1.2, wy0 + 2.2);
          if (wy1 - wy0 >= 1.2) {
            const midR = (vrBot + vrTop) * 0.5;
            openings.push({ type: 'window', side: 'front', x: vx, y0: wy0, y1: wy1, w: Math.min(1.8, midR * 0.65), customZ: vz + midR - 0.18 });
          }
        }
      } else if (kind === 'dome') {
        const doorH = rawV.hasDoor ? Math.min(3.4, vActualH * 0.52) : 0;
        for (let c = 0; c < vCourses; c++) {
          const yFrac = (c + 0.45) / vCourses;
          const r = Math.max(1.3, vrBot * Math.sqrt(Math.max(0.08, 1 - yFrac * yFrac * 0.92)));
          const yCenter = vStartY + c * H_b + H_b * 0.5;
          const inDoor = rawV.hasDoor && (c * H_b < doorH);
          addCircularRing({
            cx: vx, cz: vz, y: yCenter, radius: r, thick: vThinT, course: c,
            part: 'wall',
            zone: c < 2 ? 'base_corners' : (c >= vCourses - 2 ? 'roof_junction' : 'wall_joints'),
            skipAngleFn: inDoor ? (th) => Math.sin(th) > 0.86 && Math.abs(Math.cos(th)) * r < Math.min(1.4, r * 0.45) : null
          });
        }
      } else if (kind === 'sphere') {
        for (let c = 0; c < vCourses; c++) {
          const t = (c + 0.5) / vCourses;
          const lat = (t - 0.48) * Math.PI * 0.84;
          const r = Math.max(1.4, vrBot * Math.cos(lat));
          const yCenter = vStartY + c * H_b + H_b * 0.5;
          const inWin = rawV.windows > 0 && t > 0.36 && t < 0.64;
          addCircularRing({
            cx: vx, cz: vz, y: yCenter, radius: r, thick: vThinT, course: c,
            part: 'wall',
            zone: t > 0.7 ? 'roof_junction' : (t < 0.2 ? 'base_corners' : 'wall_joints'),
            skipAngleFn: inWin ? (th) => Math.sin(th) > 0.88 && Math.abs(Math.cos(th)) * r < 1.05 : null
          });
        }
        if (rawV.windows > 0) {
          openings.push({ type: 'window', side: 'front', x: vx, y0: vy + vActualH * 0.36, y1: vy + vActualH * 0.64, w: 2.0, customZ: vz + vrBot - 0.22 });
        }
      } else if (kind === 'step_pyramid') {
        const tiers = Math.max(2, Math.min(6, Number(rawV.tiers) || 4));
        const cPerTier = Math.max(1, Math.round(vCourses / tiers));
        const actualPyrH = tiers * cPerTier * H_b;
        volMeta.h = actualPyrH;
        maxWallTopY = Math.max(maxWallTopY, vy + actualPyrH);
        maxOverallTopY = Math.max(maxOverallTopY, baseOffsetY + vy + actualPyrH + vRoofH);
        for (let t = 0; t < tiers; t++) {
          const sc = 1 - t * (0.72 / Math.max(1, tiers));
          const tw = Math.max(2.6, vw * sc);
          const td = Math.max(2.6, vd * sc);
          volMeta.tiers.push({ tw, td, y0: vStartY + t * cPerTier * H_b, y1: vStartY + (t + 1) * cPerTier * H_b });
          for (let k = 0; k < cPerTier; k++) {
            const c = t * cPerTier + k;
            const yCenter = vStartY + c * H_b + H_b * 0.5;
            addRectRing({
              cx: vx, cz: vz, y: yCenter, rw: tw, rd: td, thick: vThinT, course: c,
              part: 'wall',
              zone: t === 0 ? 'base_corners' : (t === tiers - 1 ? 'roof_junction' : 'wall_joints'),
              frontHoles: (t === 0 && rawV.hasDoor) ? [[-1.2, 1.2]] : []
            });
          }
        }
      } else if (kind === 'arch_bridge') {
        // 拱門入口隧道／連接天橋（左右兩面磚牆沿 Z 方向延伸）
        const wallCourses = Math.max(2, vCourses);
        for (let c = 0; c < wallCourses; c++) {
          const yCenter = vStartY + c * H_b + H_b * 0.5;
          for (const dir of [-1, 1]) {
            for (const b of tileBricksAlongInterval(vz - vd / 2, vz + vd / 2, L_b, 0)) {
              pushBrick({
                x: vx + dir * (vw / 2 - vThinT * 0.45), y: yCenter, z: b.center,
                sx: vThinT - 0.04, sy: H_b - 0.06, sz: b.len - 0.08,
                rx: 0, ry: 0, rz: 0, part: 'wall', side: 'front', course: c, zone: 'ground_openings'
              });
            }
          }
        }
      } else if (kind === 'aframe') {
        // A 字形落地三角量體
        const totalAfH = Math.max(6, vActualH + vRoofH);
        const afCourses = Math.max(3, Math.floor((totalAfH - H_b) / H_b));
        volMeta.h = H_b;
        volMeta.roof = 'aframe';
        volMeta.roofHeight = afCourses * H_b;
        addRectRing({ cx: vx, cz: vz, y: vStartY + H_b * 0.5, rw: vw, rd: vd, thick: vThinT, course: 0, part: 'wall', zone: 'base_corners', frontHoles: rawV.hasDoor ? [[-1.2, 1.2]] : [] });
        totalGableCoursesMax = Math.max(totalGableCoursesMax, afCourses);
        for (let gc = 0; gc < afCourses; gc++) {
          const frac = Math.max(0.12, 1 - (gc + 0.65) / afCourses);
          const spanW = Math.max(1.6, vw * (0.14 + 0.86 * frac));
          const yCenter = vStartY + H_b + gc * H_b + H_b * 0.5;
          const inDoor = rawV.hasDoor && (H_b + gc * H_b < totalAfH * 0.32);
          for (const [s0, s1] of subtractHoles(-spanW / 2, spanW / 2, inDoor ? [[-1.2, 1.2]] : [])) {
            for (const b of tileBricksAlongInterval(s0, s1, L_b, 0)) {
              pushBrick({ x: vx + b.center, y: yCenter, z: vz + vd / 2 - vThinT / 2, sx: b.len - 0.08, sy: H_b - 0.06, sz: vThinT - 0.04, rx: 0, ry: 0, rz: 0, part: 'gable', side: 'front', course: 1 + gc, zone: 'roof_junction' });
            }
          }
          for (const b of tileBricksAlongInterval(-spanW / 2, spanW / 2, L_b, 0)) {
            pushBrick({ x: vx + b.center, y: yCenter, z: vz - vd / 2 + vThinT / 2, sx: b.len - 0.08, sy: H_b - 0.06, sz: vThinT - 0.04, rx: 0, ry: 0, rz: 0, part: 'gable', side: 'back', course: 1 + gc, zone: 'roof_junction' });
          }
        }
        if (rawV.hasDoor) {
          openings.push({ type: 'door', side: 'front', x: vx, y0: vy, y1: vy + Math.min(3.8, totalAfH * 0.32), w: 2.3, customZ: vz + vd / 2 - vThinT * 0.25 });
        }
      } else {
        // 預設 box 矩形空心磚牆量體（支援門窗、側面窗、與山形牆！）
        const doorW = Math.min(vw * 0.36, 2.6);
        const doorH = rawV.hasDoor ? Math.min(vActualH - H_b, Math.max(2.6, vActualH * 0.52)) : 0;
        const winCount = Math.min(3, Number(rawV.windows) || 0);
        const sideWinSlots = [];
        if (winCount >= 2 && vd >= 6.5 && vActualH >= 5.5) {
          const nSide = winCount >= 3 ? 3 : 2;
          for (let wi = 0; wi < nSide; wi++) {
            const frac = (wi + 1) / (nSide + 1) - 0.5;
            const wz = frac * (vd - 2.6);
            sideWinSlots.push([wz - 0.85, wz + 0.85]);
          }
        }
        const winY0 = Math.max(1.6, vActualH * 0.30);
        const winY1 = Math.min(vActualH - 1.1, winY0 + Math.min(2.6, vActualH * 0.35));
        const hasFrontWin = winCount >= 1 && vActualH >= 5.5 && (!rawV.hasDoor || vw >= 6.5 || vActualH >= 9.0);

        for (let c = 0; c < vCourses; c++) {
          const y0 = c * H_b;
          const y1 = y0 + H_b;
          const yCenter = vStartY + y0 + H_b * 0.5;
          const frontHoles = [];
          if (rawV.hasDoor && y0 < doorH) {
            frontHoles.push([-doorW / 2, doorW / 2]);
          } else if (hasFrontWin && y0 >= winY0 && y0 < winY1) {
            if (rawV.hasDoor && vw >= 6.5) {
              const offset = vw * 0.29;
              frontHoles.push([-offset - 0.8, -offset + 0.8], [offset - 0.8, offset + 0.8]);
            } else if (!rawV.hasDoor || y0 > doorH + 0.6) {
              frontHoles.push([-Math.min(1.1, vw * 0.22), Math.min(1.1, vw * 0.22)]);
            }
          }
          const inSideWin = sideWinSlots.length > 0 && y0 >= winY0 && y0 < winY1;
          addRectRing({
            cx: vx, cz: vz, y: yCenter, rw: vw, rd: vd, thick: vThinT, course: c,
            part: 'wall',
            zone: vy + y0 > 11 ? 'upper_tower' : (c < 2 && vy < 0.5 ? 'base_corners' : (c >= vCourses - 2 ? 'roof_junction' : 'wall_joints')),
            frontHoles,
            leftHoles: inSideWin ? sideWinSlots : [],
            rightHoles: inSideWin ? sideWinSlots : []
          });
        }

        if (rawV.hasDoor && doorH >= 1.8) {
          openings.push({ type: 'door', side: 'front', x: vx, y0: vy, y1: vy + doorH, w: doorW, customZ: vz + vd / 2 - vThinT * 0.2 });
        }
        if (hasFrontWin && winY1 - winY0 >= 1.2) {
          if (rawV.hasDoor && vw >= 6.5) {
            const offset = vw * 0.29;
            openings.push({ type: 'window', side: 'front', x: vx - offset, y0: vy + winY0, y1: vy + winY1, w: 1.5, customZ: vz + vd / 2 - vThinT * 0.2 });
            openings.push({ type: 'window', side: 'front', x: vx + offset, y0: vy + winY0, y1: vy + winY1, w: 1.5, customZ: vz + vd / 2 - vThinT * 0.2 });
          } else if (!rawV.hasDoor || winY0 > doorH + 0.5) {
            openings.push({ type: 'window', side: 'front', x: vx, y0: vy + winY0, y1: vy + winY1, w: Math.min(2.1, vw * 0.42), customZ: vz + vd / 2 - vThinT * 0.2 });
          }
        }
        if (sideWinSlots.length > 0 && winY1 - winY0 >= 1.2) {
          for (const [s0, s1] of sideWinSlots) {
            const wz = vz + (s0 + s1) * 0.5;
            openings.push({ type: 'window', side: 'left', z: wz, y0: vy + winY0, y1: vy + winY1, w: 1.5, customX: vx - vw / 2 + vThinT * 0.2 });
            openings.push({ type: 'window', side: 'right', z: wz, y0: vy + winY0, y1: vy + winY1, w: 1.5, customX: vx + vw / 2 - vThinT * 0.2 });
          }
        }

        // 若該箱型量體配置雙坡／尖頂／單坡屋頂，自動砌築前後山形牆磚塊！
        if ((vRoof === 'gable' || vRoof === 'steep' || vRoof === 'shed') && vRoofH >= H_b * 1.4) {
          const gCourses = Math.max(2, Math.floor((vRoofH * 0.9) / H_b));
          totalGableCoursesMax = Math.max(totalGableCoursesMax, gCourses);
          const isShed = vRoof === 'shed';
          for (let gc = 0; gc < gCourses; gc++) {
            const frac = Math.max(0.12, 1 - (gc + 0.65) / gCourses);
            const spanW = Math.max(1.5, (vw - 0.25) * frac);
            const gMin = isShed ? (-vw / 2 + 0.15) : (-spanW / 2);
            const gMax = isShed ? (gMin + spanW) : (spanW / 2);
            const yCenter = vStartY + vActualH + gc * H_b + H_b * 0.5;
            for (const b of tileBricksAlongInterval(gMin, gMax, L_b, 0)) {
              pushBrick({ x: vx + b.center, y: yCenter, z: vz + vd / 2 - vThinT / 2, sx: b.len - 0.08, sy: H_b - 0.06, sz: vThinT - 0.04, rx: 0, ry: 0, rz: 0, part: 'gable', side: 'front', course: vCourses + gc, zone: 'roof_junction' });
              pushBrick({ x: vx + b.center, y: yCenter, z: vz - vd / 2 + vThinT / 2, sx: b.len - 0.08, sy: H_b - 0.06, sz: vThinT - 0.04, rx: 0, ry: 0, rz: 0, part: 'gable', side: 'back', course: vCourses + gc, zone: 'roof_junction' });
            }
          }
        }
      }

      resolvedVolumes.push(volMeta);
    }

    courses = Math.max(4, totalCoursesMax);
    actualWallH = Math.round(maxWallTopY * 10) / 10;
    gableCoursesCount = totalGableCoursesMax;
    roofH = Math.max(1.0, Math.round((maxOverallTopY - baseOffsetY - actualWallH) * 10) / 10);
    shapeMeta.customVolumes = resolvedVolumes;
    shapeMeta.isCustomBlueprint = true;
  } else if (shape === 'igloo') {
    // 🧊 極地圓頂冰屋：逐層半球環形砌磚 ＋ 前方拱門入口隧道！
    const R = Math.min(W, D) * 0.48;
    const domeH = Math.max(6.8, Math.min(11.5, R * 1.18));
    courses = Math.max(5, Math.round(domeH / H_b));
    actualWallH = courses * H_b;
    roofH = 0.8;
    shapeMeta.radius = R;
    shapeMeta.domeH = actualWallH;
    shapeMeta.tunnelLen = Math.min(3.4, Math.max(2.2, (D - R * 2) * 0.6 + 2.2));
    shapeMeta.tunnelW = Math.min(3.8, R * 0.72);
    shapeMeta.tunnelH = Math.min(4.2, actualWallH * 0.52);

    for (let c = 0; c < courses; c++) {
      const yFrac = (c + 0.45) / courses;
      const r = Math.max(1.5, R * Math.sqrt(Math.max(0.06, 1 - yFrac * yFrac * 0.94)));
      const yCenter = baseOffsetY + c * H_b + H_b / 2;
      const inDoorBand = (c * H_b) < shapeMeta.tunnelH;
      addCircularRing({
        y: yCenter, radius: r, course: c,
        part: 'wall',
        zone: c < 2 ? 'base_corners' : (c > courses - 3 ? 'roof_junction' : 'wall_joints'),
        skipAngleFn: inDoorBand ? (th) => Math.abs(Math.sin(th) - 1) < 0.08 && Math.abs(Math.cos(th)) * r < shapeMeta.tunnelW * 0.46 : null
      });
    }

    // 前方隧道左右兩側磚牆（+Z 方向延伸）
    const tunCourses = Math.max(2, Math.floor(shapeMeta.tunnelH / H_b));
    const tunZ0 = R - 0.6;
    const tunZ1 = Math.min(BOX_CONSTRAINTS.maxBuildDepth / 2 - 0.5, tunZ0 + shapeMeta.tunnelLen);
    shapeMeta.tunnelZ0 = tunZ0;
    shapeMeta.tunnelZ1 = tunZ1;
    for (let c = 0; c < tunCourses; c++) {
      const yCenter = baseOffsetY + c * H_b + H_b / 2;
      for (const dir of [-1, 1]) {
        for (const b of tileBricksAlongInterval(tunZ0, tunZ1, L_b, 0)) {
          pushBrick({
            x: dir * (shapeMeta.tunnelW / 2 - T_b * 0.45), y: yCenter, z: b.center,
            sx: T_b - 0.04, sy: H_b - 0.06, sz: b.len - 0.08,
            rx: 0, ry: 0, rz: 0, part: 'wall', side: 'front', course: c, zone: 'ground_openings'
          });
        }
      }
    }
  } else if (shape === 'step_pyramid') {
    // 🔺 埃及階梯金字塔：4 層逐層內縮階梯方環 ＋ 前方神殿門廊！
    const totalPyrH = Math.max(8, Math.min(18, H));
    const tiers = 4;
    const coursesPerTier = Math.max(2, Math.round((totalPyrH / tiers) / H_b));
    courses = tiers * coursesPerTier;
    actualWallH = courses * H_b;
    roofH = 2.4; // 頂部金色角錐頂尖
    shapeMeta.tiers = [];

    for (let t = 0; t < tiers; t++) {
      const scale = 1 - t * 0.21;
      const tw = Math.max(3.6, W * scale);
      const td = Math.max(3.6, D * scale);
      shapeMeta.tiers.push({ tw, td, y0: baseOffsetY + t * coursesPerTier * H_b, y1: baseOffsetY + (t + 1) * coursesPerTier * H_b });
      for (let k = 0; k < coursesPerTier; k++) {
        const c = t * coursesPerTier + k;
        const yCenter = baseOffsetY + c * H_b + H_b / 2;
        const doorHole = (t === 0) ? [[-1.3, 1.3]] : [];
        addRectRing({
          y: yCenter, rw: tw, rd: td, course: c,
          part: 'wall',
          zone: t === 0 ? 'base_corners' : (t === tiers - 1 ? 'roof_junction' : 'wall_joints'),
          frontHoles: doorHole
        });
      }
    }
    // 神殿凸出入口門廊
    const pCourses = Math.max(2, coursesPerTier);
    const pZ0 = D / 2 - 0.3;
    const pZ1 = Math.min(BOX_CONSTRAINTS.maxBuildDepth / 2 - 0.4, pZ0 + 2.2);
    shapeMeta.portal = { w: 3.4, h: pCourses * H_b, z0: pZ0, z1: pZ1 };
    for (let c = 0; c < pCourses; c++) {
      const yCenter = baseOffsetY + c * H_b + H_b / 2;
      for (const dir of [-1, 1]) {
        pushBrick({ x: dir * 1.45, y: yCenter, z: (pZ0 + pZ1) / 2, sx: T_b * 0.85, sy: H_b - 0.06, sz: pZ1 - pZ0, rx: 0, ry: 0, rz: 0, part: 'wall', side: 'front', course: c, zone: 'ground_openings' });
      }
    }
  } else if (shape === 'lighthouse') {
    // 🗼 海港圓柱燈塔：下寬上窄圓柱逐層砌磚 ＋ 頂部陽台與發光燈室！
    const R_bot = Math.min(W, D) * 0.36;
    const R_top = Math.max(2.1, R_bot * 0.68);
    const shaftH = Math.max(10, Math.min(20, H));
    courses = Math.max(6, Math.round(shaftH / H_b));
    actualWallH = courses * H_b;
    roofH = Math.max(4.8, R_top * 1.8);
    shapeMeta.rBot = R_bot;
    shapeMeta.rTop = R_top;
    shapeMeta.shaftH = actualWallH;

    for (let c = 0; c < courses; c++) {
      const frac = c / Math.max(1, courses - 1);
      const r = R_bot + (R_top - R_bot) * frac;
      const yCenter = baseOffsetY + c * H_b + H_b / 2;
      const inDoor = c * H_b < 3.4;
      addCircularRing({
        y: yCenter, radius: r, course: c,
        part: 'wall',
        zone: c < 2 ? 'base_corners' : (c >= courses - 2 ? 'roof_junction' : (c > courses * 0.6 ? 'upper_tower' : 'wall_joints')),
        skipAngleFn: inDoor ? (th) => Math.sin(th) > 0.88 && Math.abs(Math.cos(th)) * r < 1.2 : null
      });
    }
    openings.push({ type: 'door', side: 'front', x: 0, y0: 0, y1: 3.3, w: 2.2, customZ: R_bot - 0.25 });
  } else if (shape === 'pagoda') {
    // 🏯 東方亭台／中正紀念堂：台階基座 ＋ 梯形承重主殿 ＋ 雙層飛簷八角藍瓦屋頂！
    const podiumCourses = 2;
    const hallCourses = Math.max(4, Math.round(Math.min(12, Math.max(6, H * 0.72)) / H_b));
    courses = podiumCourses + hallCourses;
    actualWallH = courses * H_b;
    roofH = Math.max(5.8, Math.min(9.5, Math.min(W, D) * 0.56));

    // 下層寬廣基座台階
    for (let c = 0; c < podiumCourses; c++) {
      const yCenter = baseOffsetY + c * H_b + H_b / 2;
      addRectRing({ y: yCenter, rw: W, rd: D, course: c, part: 'wall', zone: 'base_corners', frontHoles: [[-1.6, 1.6]] });
    }
    // 中層略微收斂的主殿堂（白糖霜外牆＋中央圓拱門）
    const hallW = W * 0.78;
    const hallD = D * 0.76;
    const podiumTopY = baseOffsetY + podiumCourses * H_b;
    shapeMeta.hallW = hallW;
    shapeMeta.hallD = hallD;
    shapeMeta.podiumTopY = podiumTopY;
    for (let k = 0; k < hallCourses; k++) {
      const c = podiumCourses + k;
      const taper = 1 - (k / hallCourses) * 0.08;
      const yCenter = baseOffsetY + c * H_b + H_b / 2;
      const inArch = (k * H_b) < (hallCourses * H_b * 0.62);
      addRectRing({
        y: yCenter, rw: hallW * taper, rd: hallD * taper, course: c,
        part: 'wall', zone: k >= hallCourses - 2 ? 'roof_junction' : 'wall_joints',
        frontHoles: inArch ? [[-1.4, 1.4]] : []
      });
    }
    openings.push({ type: 'door', side: 'front', x: 0, y0: podiumCourses * H_b, y1: podiumCourses * H_b + hallCourses * H_b * 0.62, w: 2.7, customZ: hallD / 2 - 0.15 });
  } else if (shape === 'castle') {
    // 🏰 童話多塔城堡：中央大廳主殿（含山牆）＋ 四角獨立圓形角樓尖塔！
    const keepW = W * 0.72;
    const keepD = D * 0.68;
    const keepH = Math.max(7, Math.min(14, H));
    courses = Math.max(5, Math.round(keepH / H_b));
    actualWallH = courses * H_b;
    roofH = Math.max(4.2, keepW * 0.46);
    const turretR = Math.max(1.5, Math.min(2.1, W * 0.17));
    const turretCourses = courses + Math.max(2, Math.round(2.4 / H_b));
    shapeMeta.keepW = keepW;
    shapeMeta.keepD = keepD;
    shapeMeta.turretR = turretR;
    shapeMeta.turretH = turretCourses * H_b;
    shapeMeta.turretCoords = [
      [-W / 2 + turretR,  D / 2 - turretR],
      [ W / 2 - turretR,  D / 2 - turretR],
      [-W / 2 + turretR, -D / 2 + turretR],
      [ W / 2 - turretR, -D / 2 + turretR]
    ];

    // 中央主殿四面牆
    const gateH = Math.min(4.2, actualWallH * 0.54);
    for (let c = 0; c < courses; c++) {
      const yCenter = baseOffsetY + c * H_b + H_b / 2;
      const inGate = c * H_b < gateH;
      const inHallWin = c * H_b >= gateH + 0.8 && c * H_b <= actualWallH - H_b;
      addRectRing({
        y: yCenter, rw: keepW, rd: keepD, course: c,
        part: 'wall', zone: c < 2 ? 'ground_openings' : 'wall_joints',
        frontHoles: inGate ? [[-1.4, 1.4]] : (inHallWin ? [[-1.3, 1.3]] : [])
      });
    }
    // 主殿前後山形三角牆
    gableCoursesCount = Math.max(2, Math.floor((roofH * 0.85) / H_b));
    for (let gc = 0; gc < gableCoursesCount; gc++) {
      const frac = Math.max(0.12, 1 - (gc + 0.65) / gableCoursesCount);
      const spanW = Math.max(1.8, (keepW - 0.3) * frac);
      const yCenter = baseOffsetY + actualWallH + gc * H_b + H_b / 2;
      for (const b of tileBricksAlongInterval(-spanW / 2, spanW / 2, L_b, 0)) {
        pushBrick({ x: b.center, y: yCenter, z: keepD / 2 - T_b / 2, sx: b.len - 0.08, sy: H_b - 0.06, sz: T_b - 0.04, rx: 0, ry: 0, rz: 0, part: 'gable', side: 'front', course: courses + gc, zone: 'roof_junction' });
        pushBrick({ x: b.center, y: yCenter, z: -keepD / 2 + T_b / 2, sx: b.len - 0.08, sy: H_b - 0.06, sz: T_b - 0.04, rx: 0, ry: 0, rz: 0, part: 'gable', side: 'back', course: courses + gc, zone: 'roof_junction' });
      }
    }
    // 四座獨立圓形角樓塔
    for (const [tx, tz] of shapeMeta.turretCoords) {
      for (let c = 0; c < turretCourses; c++) {
        const yCenter = baseOffsetY + c * H_b + H_b / 2;
        addCircularRing({
          cx: tx, cz: tz, y: yCenter, radius: turretR, thick: Math.min(T_b, 1.1),
          course: c, part: 'wall', zone: c >= courses ? 'upper_tower' : 'base_corners'
        });
      }
    }
    openings.push({ type: 'door', side: 'front', x: 0, y0: 0, y1: gateH, w: 2.7, customZ: keepD / 2 - 0.15 });
    openings.push({ type: 'window', side: 'front', x: 0, y0: gateH + 0.8, y1: actualWallH - 0.4, w: 2.5, customZ: keepD / 2 - 0.15 });
  } else if (shape === 'church') {
    // ⛪ 哥德鐘樓教堂：長型主殿（雙坡＋山形牆）＋ 前凸高聳鐘樓尖塔＋小門廊！
    const naveW = Math.min(W, 10.5);
    const naveD = Math.max(10.5, D * 0.82);
    const naveH = Math.max(6.5, Math.min(11, H * 0.78));
    courses = Math.max(5, Math.round(naveH / H_b));
    actualWallH = courses * H_b;
    const naveRoofH = Math.round(naveW * 0.48 * 10) / 10;
    const towerW = Math.min(4.2, naveW * 0.42);
    const towerD = 3.8;
    const towerCourses = courses + Math.max(4, Math.round((naveRoofH + 3.2) / H_b));
    roofH = Math.max(naveRoofH, (towerCourses - courses) * H_b + 3.4);

    shapeMeta.naveW = naveW;
    shapeMeta.naveD = naveD;
    shapeMeta.naveRoofH = naveRoofH;
    shapeMeta.towerW = towerW;
    shapeMeta.towerD = towerD;
    shapeMeta.towerZ = naveD / 2 - towerD * 0.35;
    shapeMeta.towerH = towerCourses * H_b;

    // 教堂長型主殿四面牆（左右各 3 扇哥德尖拱窗！）
    const sideWinHoles = [[-naveD * 0.28 - 0.8, -naveD * 0.28 + 0.8], [-0.8, 0.8], [naveD * 0.28 - 0.8, naveD * 0.28 + 0.8]];
    for (let c = 0; c < courses; c++) {
      const yCenter = baseOffsetY + c * H_b + H_b / 2;
      const inSideWin = c * H_b >= 1.8 && c * H_b <= actualWallH - 1.4;
      addRectRing({
        y: yCenter, rw: naveW, rd: naveD, course: c,
        part: 'wall', zone: c < 2 ? 'base_corners' : 'wall_joints',
        frontHoles: (c * H_b < 3.6) ? [[-1.3, 1.3]] : [],
        leftHoles: inSideWin ? sideWinHoles : [],
        rightHoles: inSideWin ? sideWinHoles : []
      });
    }
    // 主殿前後山形牆
    gableCoursesCount = Math.max(2, Math.floor(naveRoofH / H_b));
    for (let gc = 0; gc < gableCoursesCount; gc++) {
      const frac = Math.max(0.12, 1 - (gc + 0.65) / gableCoursesCount);
      const spanW = Math.max(1.6, (naveW - 0.3) * frac);
      const yCenter = baseOffsetY + actualWallH + gc * H_b + H_b / 2;
      for (const b of tileBricksAlongInterval(-spanW / 2, spanW / 2, L_b, 0)) {
        pushBrick({ x: b.center, y: yCenter, z: naveD / 2 - T_b / 2, sx: b.len - 0.08, sy: H_b - 0.06, sz: T_b - 0.04, rx: 0, ry: 0, rz: 0, part: 'gable', side: 'front', course: courses + gc, zone: 'roof_junction' });
        pushBrick({ x: b.center, y: yCenter, z: -naveD / 2 + T_b / 2, sx: b.len - 0.08, sy: H_b - 0.06, sz: T_b - 0.04, rx: 0, ry: 0, rz: 0, part: 'gable', side: 'back', course: courses + gc, zone: 'roof_junction' });
      }
    }
    // 前凸鐘樓塔身
    for (let c = 0; c < towerCourses; c++) {
      const yCenter = baseOffsetY + c * H_b + H_b / 2;
      const inDoor = c * H_b < 3.6;
      const inBell = c >= towerCourses - 2;
      addRectRing({
        cz: shapeMeta.towerZ, y: yCenter, rw: towerW, rd: towerD,
        thick: Math.min(T_b, 1.0), course: c, part: 'wall',
        zone: c >= courses ? 'upper_tower' : 'ground_openings',
        frontHoles: (inDoor || inBell) ? [[-1.0, 1.0]] : []
      });
    }
    openings.push({ type: 'door', side: 'front', x: 0, y0: 0, y1: 3.5, w: 2.0, customZ: shapeMeta.towerZ + towerD / 2 - 0.15 });
    for (const wz of [-naveD * 0.28, 0, naveD * 0.28]) {
      openings.push({ type: 'window', side: 'left', z: wz, y0: 1.8, y1: actualWallH - 1.4, w: 1.5, customX: -naveW / 2 + 0.2 });
      openings.push({ type: 'window', side: 'right', z: wz, y0: 1.8, y1: actualWallH - 1.4, w: 1.5, customX: naveW / 2 - 0.2 });
    }
  } else if (shape === 'geodesic') {
    // ⚽ 幾何多面體球屋：窄底座 ＋ 下窄→中寬→上收的球體環形逐磚！
    const R = Math.min(W, D) * 0.48;
    const pedCourses = 2;
    const pedH = pedCourses * H_b;
    const sphereH = Math.max(8, Math.min(13, R * 1.85));
    const sphereCourses = Math.max(6, Math.round(sphereH / H_b));
    courses = pedCourses + sphereCourses;
    actualWallH = courses * H_b;
    roofH = 0.7;
    shapeMeta.radius = R;
    shapeMeta.pedH = pedH;
    shapeMeta.sphereH = sphereCourses * H_b;

    // 窄底座（真實還原圖片中窄底座支撐大球體的結構弱點！）
    for (let c = 0; c < pedCourses; c++) {
      const yCenter = baseOffsetY + c * H_b + H_b / 2;
      addCircularRing({ y: yCenter, radius: Math.max(2.2, R * 0.50), course: c, part: 'wall', zone: 'base_corners' });
    }
    // 球體主體（從下窄 0.58R 膨脹至赤道 1.0R 再收斂至頂部 0.34R）
    for (let k = 0; k < sphereCourses; k++) {
      const t = (k + 0.5) / sphereCourses; // 0 -> 1
      const lat = (t - 0.48) * Math.PI * 0.84;
      const r = Math.max(1.8, R * Math.cos(lat));
      const yCenter = baseOffsetY + pedH + k * H_b + H_b / 2;
      const inFrontWin = t > 0.36 && t < 0.64;
      addCircularRing({
        y: yCenter, radius: r, course: pedCourses + k,
        part: 'wall', zone: t > 0.7 ? 'roof_junction' : 'wall_joints',
        skipAngleFn: inFrontWin ? (th) => Math.sin(th) > 0.90 && Math.abs(Math.cos(th)) * r < 1.1 : null
      });
    }
    openings.push({ type: 'window', side: 'front', x: 0, y0: pedH + sphereCourses * H_b * 0.36, y1: pedH + sphereCourses * H_b * 0.64, w: 2.1, customZ: R - 0.25 });
  } else {
    // =========================================================================
    // B. 經典 5 大矩形屋型（雙坡 gable / A字形 aframe / 尖塔 steep / 單坡 shed / 平頂 flat）
    // =========================================================================
    const isAFrame = shape === 'aframe';
    courses = isAFrame ? 1 : Math.max(4, Math.round(H / H_b));
    actualWallH = isAFrame ? H_b : (courses * H_b);
    roofH = isAFrame ? Math.max(8, H - H_b) : getRoofHeight(design);
    const totalHeight = actualWallH + roofH;

    openings = buildOpeningsSpec(design, W, D, actualWallH, totalHeight, T_b, H_b, isAFrame);

    const getHolesForCourse = (side, y0, y1) => {
      const holes = [];
      for (const op of openings) {
        if (op.side !== side) continue;
        const overlap = Math.min(y1, op.y1) - Math.max(y0, op.y0);
        if (overlap > H_b * 0.25) {
          const cPos = side === 'front' ? op.x : op.z;
          holes.push([cPos - op.w * 0.5, cPos + op.w * 0.5]);
        }
      }
      return holes;
    };

    for (let c = 0; c < courses; c++) {
      const y0 = c * H_b;
      const y1 = y0 + H_b;
      const yCenter = baseOffsetY + y0 + H_b * 0.5;
      addRectRing({
        y: yCenter, rw: W, rd: D, course: c, part: 'wall',
        zone: c >= courses - 2 ? 'roof_junction' : (c <= 2 ? 'base_corners' : 'wall_joints'),
        frontHoles: getHolesForCourse('front', y0, y1),
        leftHoles: getHolesForCourse('left', y0, y1),
        rightHoles: getHolesForCourse('right', y0, y1)
      });
    }

    if (shape === 'gable' || shape === 'steep' || shape === 'shed' || isAFrame) {
      gableCoursesCount = Math.max(2, Math.floor(roofH / H_b));
      const isShed = shape === 'shed';
      for (let gc = 0; gc < gableCoursesCount; gc++) {
        const yAbs0 = actualWallH + gc * H_b;
        const yAbs1 = yAbs0 + H_b;
        const yCenter = baseOffsetY + actualWallH + gc * H_b + H_b * 0.5;
        const frac = Math.max(0.08, 1 - (gc + 0.68) / gableCoursesCount);
        const spanW = isAFrame ? Math.max(1.8, W * (0.14 + 0.86 * frac)) : Math.max(1.4, (W - 0.2) * frac);
        const gMin = isShed ? (-W / 2 + 0.15) : (-spanW / 2);
        const gMax = isShed ? (gMin + spanW) : (spanW / 2);
        const shift = (isRunning && (courses + gc) % 2 === 1) ? L_b * 0.5 : 0;

        const frontGableHoles = isAFrame ? getHolesForCourse('front', yAbs0, yAbs1) : [];
        for (const [s0, s1] of subtractHoles(gMin, gMax, frontGableHoles)) {
          for (const b of tileBricksAlongInterval(s0, s1, L_b, shift)) {
            pushBrick({ x: b.center, y: yCenter, z: D / 2 - T_b / 2, sx: b.len - 0.08, sy: H_b - 0.06, sz: T_b - 0.04, rx: 0, ry: 0, rz: 0, part: 'gable', side: 'front', course: courses + gc, zone: isAFrame && yAbs0 < totalHeight * 0.35 ? 'ground_openings' : 'roof_junction' });
          }
        }
        for (const b of tileBricksAlongInterval(gMin, gMax, L_b, shift)) {
          pushBrick({ x: b.center, y: yCenter, z: -D / 2 + T_b / 2, sx: b.len - 0.08, sy: H_b - 0.06, sz: T_b - 0.04, rx: 0, ry: 0, rz: 0, part: 'gable', side: 'back', course: courses + gc, zone: 'roof_junction' });
        }
      }
    }
  }

  // --- 3. 通用結構補強構件（前後向扶壁避開左右 3 cm 夾具區 ＋ 內部剪力牆）---
  if (design.reinforcements?.buttresses) {
    const buttressCourses = Math.max(2, Math.floor(Math.max(courses, gableCoursesCount) * 0.5));
    const corners = [{ sx: -1, sz: 1 }, { sx: 1, sz: 1 }, { sx: -1, sz: -1 }, { sx: 1, sz: -1 }];
    for (const corner of corners) {
      for (let c = 0; c < buttressCourses; c++) {
        const taper = 1 - (c / buttressCourses) * 0.45;
        const proj = Math.max(1.2, Math.min(2.0, (BOX_CONSTRAINTS.maxBuildDepth - D) * 0.4) * taper);
        const yCenter = baseOffsetY + c * H_b + H_b / 2;
        pushBrick({
          x: corner.sx * (Math.min(W, 11) / 2 - 0.75), y: yCenter, z: corner.sz * (D / 2 + proj / 2 - 0.1),
          sx: 1.46, sy: H_b - 0.06, sz: proj, rx: 0, ry: 0, rz: 0, part: 'buttress', course: c, zone: 'base_corners'
        });
      }
    }
  }

  if (design.reinforcements?.shearWall) {
    const shearCourses = Math.max(3, Math.floor(courses * 0.75));
    const innerW = Math.max(2.5, Math.min(W, 10) - T_b * 2 - 0.6);
    for (let c = 0; c < shearCourses; c++) {
      const yCenter = baseOffsetY + c * H_b + H_b / 2;
      for (const b of tileBricksAlongInterval(-innerW / 2, innerW / 2, L_b, 0)) {
        pushBrick({ x: b.center, y: yCenter, z: 0, sx: b.len - 0.08, sy: H_b - 0.06, sz: 0.96, rx: 0, ry: 0, rz: 0, part: 'shearwall', course: c, zone: 'wall_joints' });
      }
    }
  }

  // --- 4. 重心高度計算 & 實體包絡掃描 ---
  let weightedY = 0;
  let totalMass = 0;
  let maxAbsX = shapeMeta.isCustomBlueprint ? 1.5 : (W / 2 * 0.85);
  let maxAbsZ = shapeMeta.isCustomBlueprint ? 1.5 : (D / 2 * 0.85);
  let maxTopY = shapeMeta.isCustomBlueprint ? 2.0 : (baseOffsetY + actualWallH);

  for (const b of bricks) {
    const mainLen = Math.max(b.sx, b.sz);
    const m = BRICK_SPEC.weightGrams * Math.min(1, Math.max(0.32, mainLen / L_b));
    weightedY += b.y * m;
    totalMass += m;

    const cosY = Math.abs(Math.cos(b.ry || 0));
    const sinY = Math.abs(Math.sin(b.ry || 0));
    const hx = (b.sx * cosY + b.sz * sinY) * 0.5;
    const hz = (b.sx * sinY + b.sz * cosY) * 0.5;
    maxAbsX = Math.max(maxAbsX, Math.abs(b.x) + hx);
    maxAbsZ = Math.max(maxAbsZ, Math.abs(b.z) + hz);
    maxTopY = Math.max(maxTopY, b.y + b.sy * 0.5);
  }

  if (shapeMeta.isCustomBlueprint && shapeMeta.customVolumes) {
    for (const v of shapeMeta.customVolumes) {
      maxTopY = Math.max(maxTopY, v.y + v.h + (v.roofHeight || 0));
      const extraEave = v.roof === 'pagoda_tier' ? 0.6 : (v.roof === 'none' ? 0.1 : 0.3);
      const vhX = (v.kind === 'cylinder' || v.kind === 'dome' || v.kind === 'sphere') ? Math.max(v.rBottom, v.rTop) : v.w * 0.5;
      const vhZ = (v.kind === 'cylinder' || v.kind === 'dome' || v.kind === 'sphere') ? Math.max(v.rBottom, v.rTop) : v.d * 0.5;
      maxAbsX = Math.max(maxAbsX, Math.abs(v.x) + vhX + extraEave);
      maxAbsZ = Math.max(maxAbsZ, Math.abs(v.z) + vhZ + extraEave);
    }
  } else {
    const extraRoofX = ['igloo', 'step_pyramid', 'lighthouse', 'geodesic', 'flat'].includes(shape) ? 0.25 : overhangX;
    const extraRoofZ = ['igloo', 'step_pyramid', 'lighthouse', 'geodesic', 'flat'].includes(shape) ? 0.25 : overhangZ;
    maxAbsX = Math.max(maxAbsX, maxAbsX + (shape === 'pagoda' ? 0.65 : extraRoofX * 0.5));
    maxAbsZ = Math.max(maxAbsZ, maxAbsZ + (shape === 'pagoda' ? 0.65 : extraRoofZ * 0.5));
    maxTopY = Math.max(maxTopY, baseOffsetY + actualWallH + roofH);
  }

  const roofWeightMult = design.roofWeight === 'light' ? 0.34 : (design.roofWeight === 'heavy' ? 0.88 : 0.56);
  const customRoofMass = Math.round((W * D * roofWeightMult) * 10) / 10;
  weightedY += (baseOffsetY + actualWallH + roofH * 0.45) * customRoofMass;
  totalMass += customRoofMass;

  const centerOfGravityY = totalMass > 0 ? weightedY / totalMass : (baseOffsetY + actualWallH + roofH) * 0.45;
  const actualSpanX = Math.round(maxAbsX * 2 * 10) / 10;
  const actualSpanZ = Math.round(maxAbsZ * 2 * 10) / 10;
  const actualTotalH = Math.round(maxTopY * 10) / 10;

  // --- 5. 合規檢核 ---
  const clampViolationX = actualSpanX > BOX_CONSTRAINTS.maxBuildWidth + 0.05;
  const depthViolationZ = actualSpanZ > BOX_CONSTRAINTS.maxBuildDepth + 0.05;
  const heightViolationY = actualTotalH > BOX_CONSTRAINTS.maxHeight + 0.05;
  const complianceIssues = [];

  if (clampViolationX) {
    const intrude = Math.round(((actualSpanX - BOX_CONSTRAINTS.maxBuildWidth) / 2) * 10) / 10;
    complianceIssues.push(`寬度超出夾具淨空區（實際寬 ${actualSpanX} cm > 上限 ${BOX_CONSTRAINTS.maxBuildWidth} cm，侵犯左右 ${BOX_CONSTRAINTS.clampMarginX} cm 夾具各約 ${intrude} cm）`);
  }
  if (depthViolationZ) {
    complianceIssues.push(`深度超出 ${BOX_CONSTRAINTS.maxBuildDepth} cm 裝箱限界（實際深 ${actualSpanZ} cm > 上限 ${BOX_CONSTRAINTS.maxBuildDepth} cm）`);
  }
  if (heightViolationY) {
    complianceIssues.push(`總高度超出 ${BOX_CONSTRAINTS.maxHeight} cm 盒子上限（實際總高 ${actualTotalH} cm > 上限 ${BOX_CONSTRAINTS.maxHeight} cm）`);
  }

  const wallCountEq = Math.ceil(eqLengths.walls);
  const gableCountEq = Math.ceil(eqLengths.gable);
  const reinforceCountEq = Math.ceil(eqLengths.reinforcement);
  const netBricks = wallCountEq + gableCountEq + reinforceCountEq;
  const totalWithBuffer = Math.ceil(netBricks * (1 + BRICK_SPEC.bufferRatio));
  const icingGrams = Math.round(netBricks * BRICK_SPEC.icingGramsPerBrick + 26);
  const totalWeightGrams = Math.round(totalMass + icingGrams);

  return {
    bricks,
    openings,
    shape,
    shapeMeta,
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
