// ==========================================================================
// 三分力學七分甜 — 建築抗震力學分析、ZH-VB60S 自然共振頻率估算與改良建議引擎
// ==========================================================================

import { CWA_INTENSITIES, BOX_CONSTRAINTS } from './constants.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/**
 * 計算 ZH-VB60S 正弦振動的理論峰值加速度 (g)
 * a_peak (m/s^2) = (2 * pi * f)^2 * (amp_mm_pp / 2000)
 * g = a_peak / 9.80665（機台上限 14 g）
 */
export function computeMachineAccelG(freqHz, ampMmPP) {
  const omega = 2 * Math.PI * freqHz;
  const ampMeters = (ampMmPP / 2) / 1000;
  const accelG = (omega * omega * ampMeters) / 9.80665;
  return Math.min(14.0, Math.round(accelG * 100) / 100);
}

/**
 * 執行 6 項建築抗震力學指標評分、空間合規診斷、自然共振頻率估計與改良方案
 */
export function analyzeSeismicStructure(design, layout) {
  const W = Number(design.width);
  const D = Number(design.depth);
  const minFootprint = Math.min(W, D);
  const totalH = layout.metrics.totalHeight;
  const aspectRatio = totalH / Math.max(minFootprint, 1);
  const cogRatio = layout.metrics.cogRatio;
  const wallThick = layout.orientation.wallThick;
  const isRunning = design.bondType !== 'stack';
  const openRatio = Number(design.openingRatio || 25);
  const isSymmetric = design.symmetry !== 'asymmetric';
  const roofWeight = design.roofWeight || 'medium'; // 'light' | 'medium' | 'heavy'（學生自製屋頂負重）
  const rf = design.reinforcements || {};

  // 1. 高寬比與傾倒穩定度
  let sAspect = clamp(108 - Math.max(0, aspectRatio - 0.90) * 46, 20, 100);
  if (rf.basePlinth) sAspect = clamp(sAspect + 11, 0, 100);
  if (rf.buttresses) sAspect = clamp(sAspect + 13, 0, 100);

  // 2. 重心高度控制
  let sCog = clamp(106 - Math.max(0, cogRatio - 0.34) * 205, 22, 100);
  if (roofWeight === 'light') sCog = clamp(sCog + 12, 0, 100);
  else if (roofWeight === 'heavy') sCog = clamp(sCog - 10, 0, 100);
  if (rf.basePlinth) sCog = clamp(sCog + 8, 0, 100);

  // 3. 砌磚咬合與牆體抗剪
  let sBond = isRunning ? 84 : 38;
  if (wallThick >= 1.5) sBond += 12;
  else sBond -= 8;
  if (rf.shearWall) sBond += 10;
  sBond = clamp(sBond, 18, 100);

  // 4. 底層開窗率與軟腳風險
  let sOpen = clamp(104 - Math.max(0, openRatio - 18) * 1.9, 20, 100);
  if (rf.buttresses) sOpen = clamp(sOpen + 8, 0, 100);

  // 5. 平面對稱性與抗扭轉
  let sSym = isSymmetric ? 92 : 46;
  if (rf.shearWall) sSym = clamp(sSym + 28, 0, 100);
  if (rf.buttresses) sSym = clamp(sSym + 12, 0, 100);

  // 6. 學生自製屋頂負重與結構造型特性評估（涵蓋 12 大建築原型 ＋ AI 自由多量體真實力學差異！）
  const shape = layout.shape || design.roofType || 'gable';
  const customVols = layout.shapeMeta?.isCustomBlueprint ? (layout.shapeMeta.customVolumes || []) : null;
  let sRoof = roofWeight === 'light' ? 92 : (roofWeight === 'heavy' ? 50 : 72);
  if (customVols && customVols.length > 0) {
    // 依 AI 拆解出的真實多量體幾何分析力學弱點！
    const hasMultiJunction = customVols.length >= 3;
    const hasTallTower = customVols.some((v) => (v.h + (v.roofHeight || 0)) >= 14 && (v.w <= 5.5 || (v.rBottom && v.rBottom <= 2.8)));
    const hasNarrowBaseSphere = customVols.some((v) => v.kind === 'sphere' && v.y > 0.5);
    const hasHeavyPagoda = customVols.some((v) => v.roof === 'pagoda_tier');
    const isStableDomeOrPyr = customVols.every((v) => ['dome', 'step_pyramid', 'aframe', 'arch_bridge'].includes(v.kind));

    if (isStableDomeOrPyr) {
      sAspect = clamp(sAspect + 14, 0, 100);
      sCog = clamp(sCog + 12, 0, 100);
      sRoof += 8;
    }
    if (hasMultiJunction) sBond = clamp(sBond - 8, 22, 100);
    if (hasTallTower) {
      sAspect = clamp(sAspect - 12, 20, 100);
      sSym = clamp(sSym - 8, 26, 100);
    }
    if (hasNarrowBaseSphere) {
      sAspect = clamp(sAspect - 18, 18, 100);
      sCog = clamp(sCog - 14, 22, 100);
    }
    if (hasHeavyPagoda) {
      sRoof -= 10;
      sCog = clamp(sCog - 8, 22, 100);
    }
  } else if (shape === 'aframe' || shape === 'igloo' || shape === 'step_pyramid') {
    // 三角桁架、拱殼圓頂與寬底階梯金字塔具極佳天然低重心與抗傾倒優勢！
    sAspect = clamp(sAspect + 16, 0, 100);
    sCog = clamp(sCog + 14, 0, 100);
    sRoof += 10;
  } else if (shape === 'geodesic') {
    // 球體窄底座：重心偏高、支撐底面積窄，極易左右滾動傾倒！
    sAspect = clamp(sAspect - 22, 18, 100);
    sCog = clamp(sCog - 16, 20, 100);
  } else if (shape === 'lighthouse') {
    // 圓柱高塔＋頂部重燈室：高寬比大、易觸發低頻共振！
    sAspect = clamp(sAspect - 14, 18, 100);
    sRoof -= 8;
  } else if (shape === 'pagoda') {
    // 雙層大飛簷重屋頂：頭重腳輕、屋頂交接剪力大
    sRoof -= 12;
    sCog = clamp(sCog - 8, 22, 100);
  } else if (shape === 'church') {
    // 前高鐘樓＋後矮主殿：前後剛性不均引發鞭梢效應
    sSym = clamp(sSym - 16, 24, 100);
    sRoof -= 8;
  } else if (shape === 'castle') {
    // 多塔分離量體：角樓與主殿連接縫在振動下易不同步撕裂
    sBond = clamp(sBond - 8, 20, 100);
  } else if (shape === 'steep') {
    sRoof -= 12;
  } else if (shape === 'flat') {
    sRoof += 6;
  }
  if (rf.shearWall) sRoof = clamp(sRoof + 12, 0, 100);
  if (rf.buttresses) sRoof = clamp(sRoof + 8, 0, 100);
  sRoof = clamp(sRoof, 24, 100);

  const subMetrics = [
    { id: 'aspect', name: '高寬穩定度', score: Math.round(sAspect), weight: 0.20 },
    { id: 'cog',    name: '低重心控制', score: Math.round(sCog),    weight: 0.17 },
    { id: 'bond',   name: '砌磚咬合力', score: Math.round(sBond),   weight: 0.21 },
    { id: 'open',   name: '底層抗軟腳', score: Math.round(sOpen),   weight: 0.16 },
    { id: 'sym',    name: '對稱抗扭轉', score: Math.round(sSym),    weight: 0.13 },
    { id: 'roof',   name: '屋頂抗推力', score: Math.round(sRoof),   weight: 0.13 }
  ];

  const weightedSum = subMetrics.reduce((acc, m) => acc + m.score * m.weight, 0);
  const minSub = Math.min(...subMetrics.map(m => m.score));
  const weakestPenalty = minSub < 45 ? (45 - minSub) * 0.28 : 0;
  const totalScore = Math.round(clamp(weightedSum - weakestPenalty, 15, 99));

  let grade = 'D';
  if (totalScore >= 90) grade = 'S';
  else if (totalScore >= 78) grade = 'A';
  else if (totalScore >= 64) grade = 'B';
  else if (totalScore >= 48) grade = 'C';

  // 估算在 ZH-VB60S (15–60 Hz) 機台上的結構自然共振頻率與最大可承受加速度 (g)
  // 越矮胖、剛性越強 -> 自然共振頻率越高（落在 45~58 Hz）；越高瘦、通縫 -> 共振頻率偏低（落在 20~34 Hz）
  const stiffnessIndex = (sBond * 0.4 + sAspect * 0.35 + sOpen * 0.25) / 100;
  const resonanceHz = Math.round(clamp(18 + stiffnessIndex * 36 - Math.max(0, aspectRatio - 1.2) * 8, 17, 57));
  const maxMachineG = Math.round(clamp(1.2 + Math.pow(totalScore / 100, 1.85) * 13.8, 1.5, 14.5) * 10) / 10;

  let maxSurvived = CWA_INTENSITIES[0];
  for (const lvl of CWA_INTENSITIES) {
    if (totalScore >= lvl.minScore) maxSurvived = lvl;
  }

  const zoneRisk = {
    base_corners: clamp((100 - sAspect) / 80, 0.08, 1),
    ground_openings: clamp((100 - sOpen) / 78, 0.08, 1),
    wall_joints: clamp((100 - Math.min(sBond, sSym)) / 78, 0.08, 1),
    roof_junction: clamp((100 - Math.min(sRoof, sCog)) / 78, 0.08, 1),
    upper_tower: clamp((100 - Math.min(sAspect, sCog)) / 80, 0.08, 1)
  };

  const weakPoints = [];

  // 優先檢查：是否違反 19.5×19.5×30 cm 裝箱限界或左右 3 cm 夾具禁建區！
  if (layout.compliance && !layout.compliance.ok) {
    weakPoints.push({
      id: 'fix_compliance',
      severity: 'high',
      zone: 'base_corners',
      zoneLabel: '裝箱限界與夾具淨空',
      title: '⚠️ 尺寸違反裝箱（19.5×19.5×30 cm）或左右 3 cm 夾具淨空規範',
      diagnosis: `${layout.compliance.issues.join('；')}。實體放上 ZH-VB60S 振動測試台時將無法鎖上左右夾具壓條或裝不進 19.5×19.5×30 cm 保護盒！`,
      suggestion: '立即縮減正面寬度至 ≤ 12.0 cm（保留屋簷後總寬 ≤ 13.5 cm）、深度 ≤ 17.5 cm 並確保總高 ≤ 30 cm。',
      actionLabel: '一鍵縮放至合規空間',
      patch: (d) => {
        const safeW = Math.min(d.width, 12);
        const safeD = Math.min(d.depth, d.reinforcements?.buttresses ? 14.5 : 17.5);
        const maxWallH = d.roofType === 'steep' ? 19 : 22;
        return {
          ...d,
          width: safeW,
          depth: safeD,
          wallHeight: Math.min(d.wallHeight, maxWallH)
        };
      }
    });
  }

  if (customVols && customVols.length >= 3 && !rf.shearWall) {
    weakPoints.push({
      id: 'fix_multivol_junction',
      severity: 'high',
      zone: 'wall_joints',
      zoneLabel: '多量體接縫處',
      title: `複合多量體結構（共 ${customVols.length} 個量體）接合縫抗剪弱點`,
      diagnosis: '主體與附屬塔樓／翼樓或拱廊在 ZH-VB60S 高頻振動下會有不同的自然共振頻率，交接處的糖霜灰縫容易因不同步晃動而撕裂。',
      suggestion: '加築內部剪力牆並全面採用交丁錯縫砌法，將各量體鎖結成穩固整體！',
      actionLabel: '強化多量體整體鎖結',
      patch: (d) => ({ ...d, bondType: 'running', reinforcements: { ...d.reinforcements, shearWall: true, basePlinth: true } })
    });
  }

  if (shape === 'geodesic' && !rf.basePlinth) {
    weakPoints.push({
      id: 'fix_geodesic_base',
      severity: 'high',
      zone: 'base_corners',
      zoneLabel: '球體窄底座支撐面',
      title: '多面體球屋底座過窄（頭重腳輕、極易滾動傾倒）',
      diagnosis: '球形主體中段膨脹寬大但底部僅靠小底座支撐，在 ZH-VB60S 振動下傾倒力矩極大，底部糖霜極易剝離！',
      suggestion: '務必加築「擴大基礎底座圈」與前後向扶壁，大幅加寬接觸底板的支撐半徑！',
      actionLabel: '擴大底座防傾倒',
      patch: (d) => ({ ...d, reinforcements: { ...d.reinforcements, basePlinth: true, buttresses: true } })
    });
  }

  if (shape === 'church' && !rf.shearWall) {
    weakPoints.push({
      id: 'fix_church_whip',
      severity: 'high',
      zone: 'upper_tower',
      zoneLabel: '高聳鐘樓與主殿交接處',
      title: '鐘樓高塔「鞭梢效應」與前後不均勻振動',
      diagnosis: '前方鐘樓遠高於後方主殿，地震與掃頻時高塔會像鞭子末端大幅甩動，撕裂與主殿交接的糖霜接縫。',
      suggestion: '在主殿內部加築「橫向剪力牆」與交丁錯縫，並輕量化鐘樓頂部裝飾。',
      actionLabel: '補強鐘樓抗剪結構',
      patch: (d) => ({ ...d, bondType: 'running', roofWeight: 'light', reinforcements: { ...d.reinforcements, shearWall: true } })
    });
  }

  if (!isRunning) {
    weakPoints.push({
      id: 'fix_bond',
      severity: 'high',
      zone: 'wall_joints',
      zoneLabel: '四面牆體灰縫',
      title: '齊縫（通縫）直疊抗剪與抗疲勞不足',
      diagnosis: '相鄰兩層磚縫上下對齊，ZH-VB60S 高頻振動（15–60 Hz）下糖霜接縫會沿直線快速疲勞開裂，整片牆體容易解體。',
      suggestion: '將砌磚方式改為「交丁錯縫砌法 (Running Bond)」，上層磚壓住下層接縫，抗剪與抗疲勞壽命大幅提升！',
      actionLabel: '套用交丁錯縫砌法',
      patch: (d) => ({ ...d, bondType: 'running' })
    });
  }

  if (openRatio >= 35) {
    weakPoints.push({
      id: 'fix_openings',
      severity: openRatio >= 45 ? 'high' : 'medium',
      zone: 'ground_openings',
      zoneLabel: '一樓門窗轉角',
      title: `底層開孔率過高（${openRatio}%）引發軟腳效應`,
      diagnosis: '正面大門與窗洞佔去太多牆體斷面，振動衝擊力全集中在細小牆角柱，門窗四角會率先出現 45° 裂痕。',
      suggestion: '將開窗與門洞比例縮小至 20%，保留足夠承重牆寬度。',
      actionLabel: '縮小門窗至 20%',
      patch: (d) => ({ ...d, openingRatio: 20 })
    });
  }

  if (aspectRatio > 1.35 || (!rf.buttresses && totalScore < 85)) {
    const isTall = aspectRatio > 1.35;
    weakPoints.push({
      id: 'fix_buttresses',
      severity: isTall ? 'high' : 'medium',
      zone: 'base_corners',
      zoneLabel: '前後底座轉角',
      title: isTall ? `高寬比偏高（${aspectRatio.toFixed(2)}）易進入低頻共振` : '轉角支撐勁度可再強化',
      diagnosis: isTall
        ? `建築總高 ${totalH} cm 相對寬度 ${minFootprint} cm 偏瘦高（預估共振點約 ${resonanceHz} Hz），在掃頻測試容易放大搖晃。`
        : '為避開左右 3 cm 夾具禁建區，可善用前後方向（20 cm 深度）增設扶壁支撐！',
      suggestion: '於前後四個轉角增設「順向 L 型扶壁柱（完全避開左右 3 cm 夾具區）」，有效提高剛性與共振門檻。',
      actionLabel: '前後角增設扶壁柱',
      patch: (d) => ({
        ...d,
        depth: Math.min(d.depth, 15),
        reinforcements: { ...d.reinforcements, buttresses: true }
      })
    });
  }

  if (aspectRatio > 1.75) {
    weakPoints.push({
      id: 'fix_height',
      severity: 'high',
      zone: 'upper_tower',
      zoneLabel: '高層塔身重心區',
      title: '牆身過高導致重心上移與低頻共振',
      diagnosis: `目前重心高度達 ${layout.metrics.centerOfGravityY} cm，受振時上部慣性力會對底層糖霜產生極大拉拔與剪力。`,
      suggestion: '在 13.5×19.5×30 cm 合規空間內適度降低牆高並調整底面至 12×15 cm，壓低建築重心。',
      actionLabel: '優化合規低重心比例',
      patch: (d) => ({
        ...d,
        wallHeight: Math.min(d.wallHeight, 12),
        width: Math.min(12, Math.max(d.width, 12)),
        depth: Math.min(15, Math.max(d.depth, 15))
      })
    });
  }

  if (roofWeight !== 'light' && (roofWeight === 'heavy' || design.roofType === 'steep' || totalScore < 82)) {
    weakPoints.push({
      id: 'fix_roof_light',
      severity: (roofWeight === 'heavy' || design.roofType === 'steep') ? 'high' : 'medium',
      zone: 'roof_junction',
      zoneLabel: '自製屋頂與牆頂交接處',
      title: roofWeight === 'heavy' ? '自製屋頂與糖果裝飾偏重（頭重腳輕）' : '屋頂與牆頂交接處振動慣性力偏高',
      diagnosis: `學生自製屋頂雖不用磚砌，但在 ZH-VB60S 垂直振動下，若屋頂餅片太厚或上方糖果裝飾過重（目前估計約 ${layout.metrics.customRoofMass} g），上下反彈的慣性力（F = ma）會拉扯牆頂糖霜接縫！`,
      suggestion: '建議將自製屋頂擀薄並減少頂部重型糖果裝飾（改輕量化設計），同時可適度降低尖頂坡度。',
      actionLabel: '自製屋頂輕量化減重',
      patch: (d) => ({
        ...d,
        roofWeight: 'light',
        roofType: d.roofType === 'steep' ? 'gable' : d.roofType
      })
    });
  }

  if (!isSymmetric && !rf.shearWall) {
    weakPoints.push({
      id: 'fix_shearwall_asym',
      severity: 'high',
      zone: 'wall_joints',
      zoneLabel: '偏心弱側牆體',
      title: '平面不對稱造成「偏心扭轉振動」',
      diagnosis: '質心與剛心不重合，上振動台測試時會引發局部扭轉應力，讓開孔較多的一側率先剝落。',
      suggestion: '在室內中央增設一道「內部剪力牆 (Shear Wall)」，不佔用外部夾具空間就能倍增整體箱體剛性！',
      actionLabel: '增設內部剪力牆',
      patch: (d) => ({
        ...d,
        reinforcements: { ...d.reinforcements, shearWall: true }
      })
    });
  } else if (!rf.shearWall && totalScore < 88) {
    weakPoints.push({
      id: 'fix_shearwall',
      severity: 'medium',
      zone: 'wall_joints',
      zoneLabel: '中段跨距牆體',
      title: '內部缺乏橫向拉結（建議加剪力牆）',
      diagnosis: '不增加外部尺寸的前提下，室內中央增加一道橫向剪力牆是最能對抗 15–60 Hz 高頻振動的補強工法！',
      suggestion: '於內部中央加築一道「抗震剪力牆」，把建築分為雙格箱型結構。',
      actionLabel: '增設內部剪力牆',
      patch: (d) => ({
        ...d,
        reinforcements: { ...d.reinforcements, shearWall: true }
      })
    });
  }

  if (wallThick < 1.5 && (design.wallHeight >= 11 || aspectRatio >= 1.0)) {
    weakPoints.push({
      id: 'fix_flat_orient',
      severity: 'medium',
      zone: 'base_corners',
      zoneLabel: '承重牆身厚度',
      title: '薄牆立砌（1.0 cm）在高頻振動下易剝離',
      diagnosis: '1.0 cm 立砌的上下層糖霜接觸面積比 1.5 cm 平砌少 33%，承受高加速度垂直衝擊較容易分層。',
      suggestion: '切換為「標準平砌（1.5 cm 厚牆）」，擴大每層糖霜黏結面積。',
      actionLabel: '切換 1.5cm 標準平砌',
      patch: (d) => ({ ...d, orientation: 'flat' })
    });
  }

  if (!rf.basePlinth && totalScore < 93) {
    weakPoints.push({
      id: 'fix_plinth',
      severity: 'medium',
      zone: 'base_corners',
      zoneLabel: '底部地基接觸面',
      title: '增設擴大基礎圈（加大與底板黏著面）',
      diagnosis: '底板被夾具鎖固在 ZH-VB60S 檯面時，薑餅屋與底板的接觸面是所有振動能量傳入的第一關！',
      suggestion: '在 13.5×19.5 cm 淨空區內加築一圈「擴大基礎底座」，增加與底板的糖霜抓附力並壓低重心。',
      actionLabel: '增設擴大基礎底座',
      patch: (d) => ({
        ...d,
        width: Math.min(d.width, 12),
        depth: Math.min(d.depth, 15),
        reinforcements: { ...d.reinforcements, basePlinth: true }
      })
    });
  }

  weakPoints.sort((a, b) => {
    if (a.id === 'fix_compliance') return -1;
    if (b.id === 'fix_compliance') return 1;
    return (a.severity === 'high' ? 0 : 1) - (b.severity === 'high' ? 0 : 1);
  });

  const primaryFailureZone = Object.entries(zoneRisk).sort((a, b) => b[1] - a[1])[0][0];

  return {
    totalScore,
    grade,
    maxSurvived,
    resonanceHz,
    maxMachineG,
    aspectRatio: Math.round(aspectRatio * 100) / 100,
    subMetrics,
    zoneRisk,
    primaryFailureZone,
    weakPoints: weakPoints.slice(0, 5)
  };
}
