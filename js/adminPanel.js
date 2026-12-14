// ==========================================================================
// 三分力學七分甜 — 老師後台管理系統核心模組
// 預設密碼：teacher888（支援修改密碼、各組成果彙整、全班總磚數備料統計、CSV 匯出、雲端 Webhook）
// ==========================================================================

import { BOX_CONSTRAINTS, BRICK_SPEC } from './constants.js';

const KEY_ADMIN_PASS = 'gingerbread_admin_password_v1';
const KEY_SUBMISSIONS = 'gingerbread_class_submissions_v1';
const KEY_COURSE_CFG = 'gingerbread_course_config_v1';
const DEFAULT_PASS = 'teacher888';

// --- IndexedDB 大容量報告圖卡儲存（可輕鬆儲存全班數十組高畫質認證報告）---
const IDB_NAME = 'gingerbread_reports_db_v1';
const IDB_STORE = 'reports';

function openReportDB() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return resolve(null);
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveReportImageToDB(id, dataUrl) {
  if (!dataUrl) return;
  try {
    const db = await openReportDB();
    if (!db) return;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(dataUrl, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (e) {
    console.warn('IndexedDB 儲存報告失敗：', e);
  }
}

export async function loadReportImageFromDB(id) {
  try {
    const db = await openReportDB();
    if (!db) return null;
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function deleteReportImageFromDB(id) {
  try {
    const db = await openReportDB();
    if (!db) return;
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).delete(id);
  } catch { /* ignore */ }
}

async function clearReportImagesInDB() {
  try {
    const db = await openReportDB();
    if (!db) return;
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).clear();
  } catch { /* ignore */ }
}

export function getAdminPassword() {
  return localStorage.getItem(KEY_ADMIN_PASS) || DEFAULT_PASS;
}

export function verifyAdminPassword(input) {
  return String(input || '').trim() === getAdminPassword();
}

export function updateAdminPassword(newPass) {
  const clean = String(newPass || '').trim();
  if (clean.length < 4) return { ok: false, message: '新密碼長度至少需 4 個字元' };
  localStorage.setItem(KEY_ADMIN_PASS, clean);
  return { ok: true };
}

export function resetAdminPassword() {
  localStorage.removeItem(KEY_ADMIN_PASS);
}

// --- 課程可調參數（裝箱限界、夾具內縮、備料損耗率、強制報到、Google Sheet Webhook）---
export function getCourseConfig() {
  const defaults = {
    boardWidth: BOX_CONSTRAINTS.boardWidth,
    boardDepth: BOX_CONSTRAINTS.boardDepth,
    maxHeight: BOX_CONSTRAINTS.maxHeight,
    clampMarginX: BOX_CONSTRAINTS.clampMarginX,
    bufferPercent: Math.round(BRICK_SPEC.bufferRatio * 100),
    requireStudentInfo: false,
    webhookUrl: ''
  };
  try {
    // 支援網址列自動帶入老師設定的雲端彙整連結 (?webhook=...)
    const params = new URLSearchParams(window.location.search);
    const urlWebhook = params.get('webhook');
    const saved = JSON.parse(localStorage.getItem(KEY_COURSE_CFG) || '{}');
    const merged = { ...defaults, ...saved };
    if (urlWebhook && !saved.webhookUrl) {
      merged.webhookUrl = urlWebhook;
    }
    return merged;
  } catch {
    return defaults;
  }
}

export function applyCourseConfigToConstants(cfg) {
  BOX_CONSTRAINTS.boardWidth = Number(cfg.boardWidth) || 19.5;
  BOX_CONSTRAINTS.boardDepth = Number(cfg.boardDepth) || 19.5;
  BOX_CONSTRAINTS.maxHeight = Number(cfg.maxHeight) || 30.0;
  BOX_CONSTRAINTS.clampMarginX = Number(cfg.clampMarginX) || 3.0;
  BOX_CONSTRAINTS.maxBuildWidth = Math.round((BOX_CONSTRAINTS.boardWidth - BOX_CONSTRAINTS.clampMarginX * 2) * 10) / 10;
  BOX_CONSTRAINTS.maxBuildDepth = BOX_CONSTRAINTS.boardDepth;
  BRICK_SPEC.bufferRatio = Math.max(0, Math.min(0.35, (Number(cfg.bufferPercent) || 10) / 100));
}

export function saveCourseConfig(cfg) {
  const clean = {
    boardWidth: Math.max(12, Math.min(30, Number(cfg.boardWidth) || 19.5)),
    boardDepth: Math.max(12, Math.min(30, Number(cfg.boardDepth) || 19.5)),
    maxHeight: Math.max(15, Math.min(45, Number(cfg.maxHeight) || 30.0)),
    clampMarginX: Math.max(0, Math.min(6, Number(cfg.clampMarginX) || 3.0)),
    bufferPercent: Math.max(0, Math.min(30, Number(cfg.bufferPercent) || 10)),
    requireStudentInfo: Boolean(cfg.requireStudentInfo),
    webhookUrl: String(cfg.webhookUrl || '').trim()
  };
  localStorage.setItem(KEY_COURSE_CFG, JSON.stringify(clean));
  applyCourseConfigToConstants(clean);
  return clean;
}

export function resetCourseConfig() {
  localStorage.removeItem(KEY_COURSE_CFG);
  BOX_CONSTRAINTS.boardWidth = 19.5;
  BOX_CONSTRAINTS.boardDepth = 19.5;
  BOX_CONSTRAINTS.maxHeight = 30.0;
  BOX_CONSTRAINTS.clampMarginX = 3.0;
  BOX_CONSTRAINTS.maxBuildWidth = 13.5;
  BOX_CONSTRAINTS.maxBuildDepth = 19.5;
  BRICK_SPEC.bufferRatio = 0.10;
  return getCourseConfig();
}

// --- 學生組別提交紀錄管理 ---
export function loadSubmissions() {
  try {
    const arr = JSON.parse(localStorage.getItem(KEY_SUBMISSIONS) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveSubmissions(list) {
  try {
    localStorage.setItem(KEY_SUBMISSIONS, JSON.stringify(list));
  } catch (err) {
    // 若照片縮圖過大超出 localStorage 配額，自動精簡最舊紀錄的圖片後再存
    const slim = list.map((item, idx) => idx > 4 ? { ...item, groupPhotoThumb: null, modelThumb: null } : item);
    try {
      localStorage.setItem(KEY_SUBMISSIONS, JSON.stringify(slim));
    } catch {
      console.warn('localStorage 空間不足，無法儲存更多縮圖', err);
    }
  }
}

/**
 * 壓縮圖片為輕量縮圖以安全儲存於後台清單
 */
async function createThumbnail(dataUrl, maxW = 320) {
  if (!dataUrl) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxW / Math.max(1, img.width));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

/**
 * 記錄一筆學生組別成果（並若有設定 Google Apps Script Webhook 則同步送往雲端試算表）
 */
export async function recordStudentSubmission({
  studentInfo,
  design,
  layout,
  analysis,
  originalScore,
  lastTestResult,
  groupPhotoDataUrl,
  model3DDataUrl,
  reportCardDataUrl
}) {
  const [groupPhotoThumb, modelThumb, reportCardThumb, reportCardStored] = await Promise.all([
    createThumbnail(groupPhotoDataUrl, 340),
    createThumbnail(model3DDataUrl, 300),
    createThumbnail(reportCardDataUrl, 200),
    createThumbnail(reportCardDataUrl, 960)
  ]);

  let testSummary = `預估耐受 ${analysis.maxMachineG} g / ${analysis.maxSurvived.label}`;
  if (lastTestResult) {
    if (lastTestResult.testKind === 'machine') {
      testSummary = lastTestResult.collapsed
        ? `ZH-VB60S 撐過 ${lastTestResult.maxPassedFreqHz}Hz（${lastTestResult.testedFreqHz}Hz破壞）`
        : `ZH-VB60S 通過 ${lastTestResult.maxPassedFreqHz}Hz（${lastTestResult.peakAccelG}g）`;
    } else if (lastTestResult.highestPassed) {
      testSummary = `台灣地震通過 ${lastTestResult.highestPassed.label}（完整度 ${lastTestResult.integrity}%）`;
    }
  }

  const entry = {
    id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    submittedAt: new Date().toLocaleString('zh-TW', { hour12: false }),
    program: studentInfo.program || '餐飲學程',
    teamName: (studentInfo.teamName || '').trim() || '未填隊名',
    studentName: (studentInfo.studentName || '').trim() || '未填姓名',
    studentId: (studentInfo.studentId || '').trim() || '未填學號',
    title: design.title || '薑餅屋',
    roofType: design.roofType,
    orientation: layout.orientation.label,
    dimsText: `${layout.metrics.actualSpanX}×${layout.metrics.actualSpanZ}×${layout.metrics.totalHeight} cm`,
    compliant: Boolean(layout.compliance?.ok),
    wallBricks: layout.counts.walls,
    gableBricks: layout.counts.gable ?? 0,
    reinforceBricks: layout.counts.reinforcement,
    netBricks: layout.counts.netTotal,
    totalBricksWithBuffer: layout.counts.withBuffer,
    icingGrams: layout.metrics.icingGrams,
    originalScore: originalScore ?? analysis.totalScore,
    finalScore: analysis.totalScore,
    grade: analysis.grade,
    resonanceHz: analysis.resonanceHz,
    testSummary,
    teacherGrade: '',
    teacherNote: '',
    hasReportCard: Boolean(reportCardStored || reportCardDataUrl),
    reportCardThumb,
    groupPhotoThumb,
    modelThumb
  };

  const list = loadSubmissions();
  // 若同學號＋同隊名重複提交，直接覆蓋更新成最新一次成果
  const existingIdx = list.findIndex(
    (x) => x.studentId !== '未填學號' && x.studentId === entry.studentId && x.teamName === entry.teamName
  );
  if (existingIdx >= 0) {
    entry.id = list[existingIdx].id; // 沿用同 ID 覆蓋 IndexedDB 報告
    entry.teacherGrade = list[existingIdx].teacherGrade || '';
    entry.teacherNote = list[existingIdx].teacherNote || '';
    list[existingIdx] = entry;
  } else {
    list.unshift(entry);
  }
  saveSubmissions(list);

  // 將高畫質認證報告存入 IndexedDB 供老師後台隨時放大檢視、下載與列印
  if (reportCardStored || reportCardDataUrl) {
    await saveReportImageToDB(entry.id, reportCardStored || reportCardDataUrl);
  }

  // 若老師有設定雲端試算表 Webhook，背景發送
  const cfg = getCourseConfig();
  let cloudSynced = false;
  if (cfg.webhookUrl) {
    try {
      const payload = { ...entry, groupPhotoThumb: undefined, modelThumb: undefined, reportCardThumb: undefined };
      await fetch(cfg.webhookUrl, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      cloudSynced = true;
    } catch (e) {
      console.warn('雲端試算表同步失敗：', e);
    }
  }

  return { entry, cloudSynced };
}

export function updateSubmissionFeedback(id, { teacherGrade, teacherNote }) {
  const list = loadSubmissions();
  const target = list.find((item) => item.id === id);
  if (!target) return false;
  if (teacherGrade !== undefined) target.teacherGrade = String(teacherGrade).trim();
  if (teacherNote !== undefined) target.teacherNote = String(teacherNote).trim();
  saveSubmissions(list);
  return true;
}

export function deleteSubmission(id) {
  deleteReportImageFromDB(id);
  const list = loadSubmissions().filter((item) => item.id !== id);
  saveSubmissions(list);
  return list;
}

export function clearAllSubmissions() {
  clearReportImagesInDB();
  localStorage.removeItem(KEY_SUBMISSIONS);
}

/**
 * 載入 3 組課堂示範資料供老師測試後台統計與匯出功能
 */
export function seedDemoSubmissions() {
  const existing = loadSubmissions();
  const demos = [
    {
      id: 'demo_1',
      submittedAt: new Date().toLocaleString('zh-TW', { hour12: false }),
      program: '餐飲學程',
      teamName: '焦糖糖霜建築隊',
      studentName: '陳雅婷',
      studentId: '1130108',
      title: '經典童話斜頂薑餅屋',
      roofType: 'gable',
      orientation: '薄牆立砌',
      dimsText: '13.1×16.3×16.6 cm',
      compliant: true,
      wallBricks: 107,
      gableBricks: 12,
      reinforceBricks: 16,
      netBricks: 135,
      totalBricksWithBuffer: 149,
      icingGrams: 139,
      originalScore: 76,
      finalScore: 91,
      grade: 'S',
      resonanceHz: 49,
      testSummary: 'ZH-VB60S 通過 60Hz（12.4g）',
      teacherGrade: '95',
      teacherNote: '扶壁避開夾具區設計極佳，糖霜配比精準！',
      groupPhotoThumb: null,
      modelThumb: null
    },
    {
      id: 'demo_2',
      submittedAt: new Date().toLocaleString('zh-TW', { hour12: false }),
      program: '營建學程',
      teamName: '鋼骨薑餅工程師',
      studentName: '林柏宇',
      studentId: '1130215',
      title: '現代平頂耐震堡壘',
      roofType: 'flat',
      orientation: '標準平砌',
      dimsText: '12.6×15.6×13.8 cm',
      compliant: true,
      wallBricks: 142,
      gableBricks: 0,
      reinforceBricks: 24,
      netBricks: 166,
      totalBricksWithBuffer: 183,
      icingGrams: 165,
      originalScore: 68,
      finalScore: 94,
      grade: 'S',
      resonanceHz: 54,
      testSummary: 'ZH-VB60S 通過 60Hz（14.0g）',
      teacherGrade: '96',
      teacherNote: '內部十字剪力牆結構完整，高頻抗振滿分！',
      groupPhotoThumb: null,
      modelThumb: null
    },
    {
      id: 'demo_3',
      submittedAt: new Date().toLocaleString('zh-TW', { hour12: false }),
      program: '餐飲學程',
      teamName: '童話尖塔甜點屋',
      studentName: '張家豪',
      studentId: '1130122',
      title: '夢幻高塔薑餅城堡',
      roofType: 'steep',
      orientation: '薄牆立砌',
      dimsText: '10.1×11.8×26.1 cm',
      compliant: true,
      wallBricks: 134,
      gableBricks: 18,
      reinforceBricks: 0,
      netBricks: 152,
      totalBricksWithBuffer: 168,
      icingGrams: 153,
      originalScore: 48,
      finalScore: 73,
      grade: 'B',
      resonanceHz: 33,
      testSummary: 'ZH-VB60S 撐過 38.5Hz（42Hz破壞）',
      teacherGrade: '84',
      teacherNote: '造型吸睛，建議實作時降低塔高並加前後扶壁。',
      groupPhotoThumb: null,
      modelThumb: null
    }
  ];
  const merged = [...demos.filter(d => !existing.some(e => e.id === d.id)), ...existing];
  saveSubmissions(merged);
  return merged;
}

/**
 * 計算全班統計與總烘焙備料（總磚塊數與糖霜克數）
 */
export function computeClassSummary(submissions) {
  const totalGroups = submissions.length;
  const culinaryCount = submissions.filter(s => s.program === '餐飲學程').length;
  const constructionCount = submissions.filter(s => s.program === '營建學程').length;
  const compliantCount = submissions.filter(s => s.compliant).length;
  const sumBricksWithBuffer = submissions.reduce((acc, s) => acc + (Number(s.totalBricksWithBuffer) || 0), 0);
  const sumIcingGrams = submissions.reduce((acc, s) => acc + (Number(s.icingGrams) || 0), 0);
  const avgScore = totalGroups
    ? Math.round(submissions.reduce((acc, s) => acc + (Number(s.finalScore) || 0), 0) / totalGroups)
    : 0;

  return {
    totalGroups,
    culinaryCount,
    constructionCount,
    compliantCount,
    sumBricksWithBuffer,
    sumIcingGrams,
    avgScore
  };
}

/**
 * 匯出全班 Excel 相容 CSV（含 UTF-8 BOM 確保中文完全不亂碼）
 */
export function exportSubmissionsCsv(submissions) {
  const headers = [
    '提交時間', '所屬學程', '隊名', '姓名', '學號', '作品名稱',
    '實測尺寸(cm)', '19.5cm裝箱與夾具合規', '砌法',
    '主牆磚數', '山形牆磚數', '補強磚數', '淨需磚數', '含損耗備料磚數', '糖霜估算(g)',
    '原始分數', '改良後分數', '評級', '共振頻率(Hz)', '振動實測結果', '教師評分', '教師評語'
  ];

  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = submissions.map(s => [
    s.submittedAt, s.program, s.teamName, s.studentName, s.studentId, s.title,
    s.dimsText, s.compliant ? '合規' : '超界', s.orientation,
    s.wallBricks, s.gableBricks, s.reinforceBricks, s.netBricks, s.totalBricksWithBuffer, s.icingGrams,
    s.originalScore, s.finalScore, s.grade, s.resonanceHz, s.testSummary, s.teacherGrade, s.teacherNote
  ].map(esc).join(','));

  // 最後附上一列「全班烘焙總備料加總」
  const sum = computeClassSummary(submissions);
  rows.push([
    '【全班加總】', `共 ${sum.totalGroups} 組`, `餐飲 ${sum.culinaryCount} / 營建 ${sum.constructionCount}`, '', '', '',
    '', `合規 ${sum.compliantCount} 組`, '',
    '', '', '', '', sum.sumBricksWithBuffer, sum.sumIcingGrams,
    '', `均分 ${sum.avgScore}`, '', '', '', '', ''
  ].map(esc).join(','));

  const csvContent = '\uFEFF' + [headers.map(esc).join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `三分力學七分甜_全班成果與備料總表_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const GOOGLE_SHEET_SCRIPT_SAMPLE = `function doPost(e) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  var d = JSON.parse(e.postData.contents);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(["時間","學程","隊名","姓名","學號","作品","尺寸","合規","淨磚數","備料磚數","糖霜(g)","原分","終分","評級","實測結果"]);
  }
  sheet.appendRow([d.submittedAt,d.program,d.teamName,d.studentName,d.studentId,d.title,d.dimsText,d.compliant?"合規":"超界",d.netBricks,d.totalBricksWithBuffer,d.icingGrams,d.originalScore,d.finalScore,d.grade,d.testSummary]);
  return ContentService.createTextOutput(JSON.stringify({ok:true})).setMimeType(ContentService.MimeType.JSON);
}`;
