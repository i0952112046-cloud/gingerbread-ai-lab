// ==========================================================================
// 三分力學七分甜 — 課程共用常數、磚塊規格、20×20×30盒框與夾具規範、ZH-VB60S 機台規格
// ==========================================================================

export const BRICK_SPEC = {
  length: 3.0,          // cm (長)
  width: 1.5,           // cm (寬)
  thickness: 1.0,       // cm (厚)
  volumeCm3: 4.5,       // 3 * 1.5 * 1
  weightGrams: 5.4,     // 約 1.2 g/cm³ 烘烤薑餅密度
  icingGramsPerBrick: 0.85,
  bufferRatio: 0.10     // 10% 切磚與損耗備料
};

export const ROOF_TYPE_META = {
  gable:   { label: '經典雙坡斜頂 (Gable)',       short: '經典雙坡斜頂', hasGable: true },
  aframe:  { label: 'A字形落地三角屋 (A-Frame)',  short: 'A字形三角屋',  hasGable: true },
  steep:   { label: '高聳尖塔斜頂 (Steep)',       short: '高聳尖塔斜頂', hasGable: true },
  shed:    { label: '現代單坡斜頂 (Shed)',        short: '現代單坡斜頂', hasGable: true },
  flat:    { label: '現代平屋頂 (Flat)',          short: '現代平屋頂',   hasGable: false },
  pyramid: { label: '四坡金字塔頂 (Pyramid)',     short: '四坡金字塔頂', hasGable: false }
};

// 課程規定之實體裝箱與振動台夾具規範（19.5 × 19.5 × 30 cm 裝箱限界）
export const BOX_CONSTRAINTS = {
  boardWidth: 19.5,     // 底板與裝箱限界寬 X (cm)
  boardDepth: 19.5,     // 底板與裝箱限界深 Z (cm)
  maxHeight: 30.0,      // 外盒最高限制 Y (cm)
  clampMarginX: 3.0,    // 左右各內縮 3 cm 夾具固定區（禁止任何建築、屋簷、裝飾）
  maxBuildWidth: 13.5,  // 19.5 - 3*2 = 13.5 cm 實際可建築最大總寬度（含屋簷與補強）
  maxBuildDepth: 19.5   // 前後最大總深度（含屋簷與補強）
};

// 振弘檢測設備（TALENTS）ZH-VB60S 經濟型機械振動測試系統 實體規格
export const VIBRATION_MACHINE = {
  model: 'ZH-VB60S',
  name: '經濟型機械振動測試系統',
  url: 'https://www.zh-talents.com/zh-TW/economical-mechanical-vibration-test-system-product/',
  minFreqHz: 15,
  maxFreqHz: 60,
  maxAmplitudeMmPP: 2.5, // 最大振幅 2.5 mm p-p（峰峰值）
  maxAccelG: 14.0,       // 最大加速度 14 g
  maxLoadKg: 50,
  tableSizeMm: '600 × 500 mm',
  modes: ['定頻測試', '掃頻測試 (15→60 Hz)'],
  presets: [
    { id: 'f15', label: '15 Hz', title: '低頻起振', freqHz: 15, ampMmPP: 1.8, desc: '起步低頻垂直振動，檢驗底座夾持穩固度' },
    { id: 'f25', label: '25 Hz', title: '中低頻段', freqHz: 25, ampMmPP: 2.0, desc: '易觸發高瘦建築共振，考驗重心與錯縫咬合' },
    { id: 'f35', label: '35 Hz', title: '中頻強化', freqHz: 35, ampMmPP: 2.2, desc: '加速度顯著上升，屋頂與門窗轉角應力集中' },
    { id: 'f45', label: '45 Hz', title: '高頻劇振', freqHz: 45, ampMmPP: 2.3, desc: '高頻垂直衝擊，測試糖霜黏結抗疲勞極限' },
    { id: 'f60', label: '60 Hz', title: '滿載極限', freqHz: 60, ampMmPP: 2.5, desc: 'ZH-VB60S 滿頻 60Hz / 2.5mm p-p 終極考驗！' }
  ]
};

export const BRICK_ORIENTATIONS = {
  flat: {
    id: 'flat',
    label: '標準平砌',
    brickLen: 3.0,
    wallThick: 1.5,
    courseHeight: 1.0,
    summary: '3×1.5 cm 底面平放、每層疊高 1.0 cm（牆身較厚、抗傾倒與咬合穩固）'
  },
  edge: {
    id: 'edge',
    label: '薄牆立砌',
    brickLen: 3.0,
    wallThick: 1.0,
    courseHeight: 1.5,
    summary: '3×1.0 cm 底面立放、每層疊高 1.5 cm（省磚輕量、節省 14 cm 淨寬內空間）'
  }
};

// 交通部中央氣象署（CWA）地震震度分級對應模擬參數
export const CWA_INTENSITIES = [
  { id: '3',  label: '3級',  title: '弱震', pga: 18,  freq: 2.2, amp: 0.22, minScore: 22, desc: '屋內明顯搖晃，懸掛物擺動' },
  { id: '4',  label: '4級',  title: '中震', pga: 48,  freq: 2.6, amp: 0.42, minScore: 38, desc: '未固定物品傾倒，弱結構開始裂縫' },
  { id: '5-', label: '5弱', title: '強震', pga: 110, freq: 3.0, amp: 0.68, minScore: 54, desc: '磚縫剪力激增，大開窗或通縫易龜裂' },
  { id: '5+', label: '5強', title: '強震', pga: 195, freq: 3.3, amp: 0.96, minScore: 66, desc: '高重心與偏心結構出現劇烈扭轉' },
  { id: '6-', label: '6弱', title: '烈震', pga: 320, freq: 3.7, amp: 1.28, minScore: 76, desc: '考驗牆角咬合、扶壁支撐與屋頂載重' },
  { id: '6+', label: '6強', title: '烈震', pga: 520, freq: 4.1, amp: 1.62, minScore: 86, desc: '需高耐震結構與輕量屋頂方能過關' },
  { id: '7',  label: '7級',  title: '劇震', pga: 820, freq: 4.5, amp: 2.05, minScore: 93, desc: '終極抗震建築師考驗！' }
];

// 課堂快速範例藍圖（全數依據 19.5×19.5×30 cm 裝箱限界與左右各內縮 3 cm 夾具淨空設計）
export const SAMPLE_PRESETS = [
  {
    id: 'cottage',
    name: '經典童話斜頂屋',
    tag: '均衡合規型',
    design: {
      title: '經典童話斜頂薑餅屋',
      width: 12,
      depth: 15,
      wallHeight: 10,
      roofType: 'gable',
      roofWeight: 'medium',
      bondType: 'running',
      openingRatio: 25,
      symmetry: 'symmetric',
      orientation: 'auto',
      reinforcements: {
        buttresses: false,
        shearWall: false,
        basePlinth: false
      }
    },
    aiNote: '辨識為符合 19.5×19.5×30 cm 裝箱限界與左右 3 cm 夾具淨空的雙坡斜頂小屋（淨寬 12 cm、深 15 cm），主牆與前後山形牆面採交丁錯縫砌磚，屋頂大平面由學生手工自製不計磚。'
  },
  {
    id: 'tower',
    name: '夢幻高塔城堡',
    tag: '高重心易共振',
    design: {
      title: '夢幻高塔薑餅城堡',
      width: 9,
      depth: 10.5,
      wallHeight: 19,
      roofType: 'steep',
      roofWeight: 'heavy',
      bondType: 'stack',
      openingRatio: 25,
      symmetry: 'symmetric',
      orientation: 'edge',
      reinforcements: {
        buttresses: false,
        shearWall: false,
        basePlinth: false
      }
    },
    aiNote: '辨識為高聳尖塔結構（總高逼近 27 cm 上限，高寬比超過 2.8），搭配薄牆立砌與齊縫直疊，在 ZH-VB60S 中低頻掃頻極易共振崩解！適合練習「壓低重心＋前後扶壁＋改平砌」。'
  },
  {
    id: 'cafe',
    name: '大窗甜點玻璃屋',
    tag: '底層軟腳型',
    design: {
      title: '大落地窗甜點玻璃屋',
      width: 12,
      depth: 15,
      wallHeight: 12,
      roofType: 'flat',
      roofWeight: 'medium',
      bondType: 'running',
      openingRatio: 50,
      symmetry: 'symmetric',
      orientation: 'flat',
      reinforcements: {
        buttresses: false,
        shearWall: false,
        basePlinth: false
      }
    },
    aiNote: '正面偵測到大面積落地窗與寬門洞（開孔率高達 50%），雖符合左右 3 cm 夾具區淨空，但底層柱腳斷面不足，高頻振動下門窗轉角極易出現斜裂縫。'
  },
  {
    id: 'villa',
    name: '不對稱創意別墅',
    tag: '偏心扭轉型',
    design: {
      title: '不對稱創意糖霜別墅',
      width: 12,
      depth: 15,
      wallHeight: 14,
      roofType: 'pyramid',
      roofWeight: 'heavy',
      bondType: 'stack',
      openingRatio: 35,
      symmetry: 'asymmetric',
      orientation: 'flat',
      reinforcements: {
        buttresses: false,
        shearWall: false,
        basePlinth: false
      }
    },
    aiNote: '偵測到左右不對稱開孔與齊縫直疊。雖然底板符合左右 3 cm 夾具淨空，但受振時會產生偏心扭轉，建議加築內部剪力牆與前後向扶壁柱！'
  }
];
