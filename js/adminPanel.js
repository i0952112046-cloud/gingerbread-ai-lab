// ==========================================================================
// 三分力學七分甜 — 老師後台管理系統核心模組（支援 Netlify Blobs 雲端即時同步 ＋ 本機備援）
// 預設密碼：teacher888
// ==========================================================================

import { BOX_CONSTRAINTS, BRICK_SPEC } from './constants.js';

const KEY_ADMIN_PASS = 'gingerbread_admin_password_v1';
const KEY_SUBMISSIONS = 'gingerbread_class_submissions_v1';
const KEY_COURSE_CFG = 'gingerbread_course_config_v1';
const DEFAULT_PASS = 'teacher888';

// 雲端模式偵測狀態（上線 Netlify 後自動啟用 /api/*，本機靜態伺服器自動降級本機模式）
let cloudAvailable = false;
let cloudChecked = false;
let activeAdminPass = '';
let cloudAiState = { ready: false, source: 'none', model: 'gemini-3.8-flash' };

// --- IndexedDB 本機大容量報告儲存（離線／本機預覽備援）---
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

async function loadReportImageFromLocalDB(id) {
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

// --- 雲端 API 偵測與呼叫封裝 ---
export function isCloudEnabled() {
  return cloudAvailable;
}

export function getCloudAiStatus() {
  return { ...cloudAiState };
}

export async function initCloudConnection(forceRefresh = false) {
  if (cloudChecked && cloudAvailable && !forceRefresh) return cloudAvailable;
  cloudChecked = true;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6500);
    const res = await fetch('/api/health', { signal: ctrl.signal, cache: 'no-store' });
    clearTimeout(timer);
    if (res.ok) {
      const json = await res.json();
      cloudAvailable = Boolean(json?.cloud);
      cloudAiState = {
        ready: Boolean(json?.aiCloudReady),
        source: json?.aiSource || 'none',
        model: json?.aiModel || 'gemini-3.8-flash'
      };
    }
  } catch {
    cloudAvailable = false;
    cloudAiState = { ready: false, source: 'none', model: 'gemini-3.8-flash' };
  }

  // 若雲端已啟用，主動同步老師在雲端設定的課程規範給所有學生手機！
  if (cloudAvailable) {
    try {
      const res = await fetch('/api/config', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        if (json?.config) {
          localStorage.setItem(KEY_COURSE_CFG, JSON.stringify(json.config));
          applyCourseConfigToConstants(json.config);
        }
      }
    } catch { /* fallback to local config */ }
  }

  return cloudAvailable;
}

export async function fetchAdminAiConfig() {
  await initCloudConnection();
  if (!cloudAvailable || !activeAdminPass) {
    return { ok: false, offline: true, ...cloudAiState };
  }
  try {
    const res = await fetch('/api/admin/ai-config', {
      headers: authHeaders(),
      cache: 'no-store'
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.ok) {
      cloudAiState = {
        ready: Boolean(json.aiCloudReady),
        source: json.aiSource || 'none',
        model: json.model || 'gemini-2.5-flash'
      };
      return json;
    }
    return { ok: false, error: json.error || '讀取雲端 AI 設定失敗' };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

export async function saveAdminAiConfig({ apiKey = '', model = 'gemini-flash-latest', clearKey = false }) {
  await initCloudConnection();
  if (!cloudAvailable || !activeAdminPass) {
    return { ok: false, error: '目前為本機預覽模式，推上 Netlify 後即可雲端儲存全班共用 AI Key' };
  }
  try {
    const res = await fetch('/api/admin/ai-config', {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify({ apiKey, model, clearKey })
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.ok) {
      cloudAiState = {
        ready: Boolean(json.aiCloudReady),
        source: json.aiSource || 'none',
        model: json.model || 'gemini-2.5-flash'
      };
      return json;
    }
    return { ok: false, error: json.error || '儲存雲端 AI 設定失敗' };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

function authHeaders() {
  return {
    'content-type': 'application/json',
    'x-admin-password': activeAdminPass
  };
}

// --- 管理員密碼驗證與變更（優先雲端，本機備援）---
export function getLocalAdminPassword() {
  return localStorage.getItem(KEY_ADMIN_PASS) || DEFAULT_PASS;
}

export async function verifyAdminPassword(input) {
  const pass = String(input || '').trim();
  if (!pass) return false;
  await initCloudConnection();

  if (cloudAvailable) {
    try {
      const res = await fetch('/api/admin/auth', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'verify', password: pass })
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.ok) {
        activeAdminPass = pass;
        return true;
      }
      return false;
    } catch {
      // 網路異常退回本機驗證
    }
  }

  if (pass === getLocalAdminPassword()) {
    activeAdminPass = pass;
    return true;
  }
  return false;
}

export function clearActiveAdminSession() {
  activeAdminPass = '';
}

export async function updateAdminPassword(newPass) {
  const clean = String(newPass || '').trim();
  if (clean.length < 4) return { ok: false, message: '新密碼長度至少需 4 個字元' };

  if (cloudAvailable) {
    try {
      const res = await fetch('/api/admin/auth', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ action: 'change', newPassword: clean })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        return { ok: false, message: json.error || '雲端更新密碼失敗' };
      }
      activeAdminPass = clean;
      localStorage.setItem(KEY_ADMIN_PASS, clean);
      return { ok: true };
    } catch (e) {
      return { ok: false, message: `網路錯誤：${e.message}` };
    }
  }

  localStorage.setItem(KEY_ADMIN_PASS, clean);
  activeAdminPass = clean;
  return { ok: true };
}

export async function resetAdminPassword() {
  if (cloudAvailable) {
    try {
      await fetch('/api/admin/auth', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ action: 'reset' })
      });
    } catch { /* ignore */ }
  }
  localStorage.removeItem(KEY_ADMIN_PASS);
  activeAdminPass = DEFAULT_PASS;
}

// --- 課程可調參數 ---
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
    const params = new URLSearchParams(window.location.search);
    const urlWebhook = params.get('webhook');
    const saved = JSON.parse(localStorage.getItem(KEY_COURSE_CFG) || '{}');
    const merged = { ...defaults, ...saved };
    if (urlWebhook && !saved.webhookUrl) merged.webhookUrl = urlWebhook;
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

export async function saveCourseConfig(cfg) {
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

  if (cloudAvailable && activeAdminPass) {
    try {
      await fetch('/api/config', {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify(clean)
      });
    } catch (e) {
      console.warn('雲端課程規範儲存失敗：', e);
    }
  }
  return clean;
}

export async function resetCourseConfig() {
  const defaults = {
    boardWidth: 19.5,
    boardDepth: 19.5,
    maxHeight: 30.0,
    clampMarginX: 3.0,
    bufferPercent: 10,
    requireStudentInfo: false,
    webhookUrl: ''
  };
  return saveCourseConfig(defaults);
}

// --- 學生組別提交紀錄管理（雲端 Netlify Blobs 為主 ＋ 本機備援）---
export function loadLocalSubmissions() {
  try {
    const arr = JSON.parse(localStorage.getItem(KEY_SUBMISSIONS) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveLocalSubmissions(list) {
  try {
    localStorage.setItem(KEY_SUBMISSIONS, JSON.stringify(list));
  } catch (err) {
    const slim = list.map((item, idx) => idx > 4 ? { ...item, groupPhotoThumb: null, modelThumb: null, reportCardThumb: null } : item);
    try {
      localStorage.setItem(KEY_SUBMISSIONS, JSON.stringify(slim));
    } catch {
      console.warn('localStorage 空間不足', err);
    }
  }
}

export async function fetchSubmissions() {
  await initCloudConnection();
  if (cloudAvailable && activeAdminPass) {
    try {
      const res = await fetch('/api/submissions', {
        headers: authHeaders(),
        cache: 'no-store'
      });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.submissions)) {
          return { submissions: json.submissions, source: 'cloud' };
        }
      }
    } catch (e) {
      console.warn('讀取雲端繳交紀錄失敗，改顯示本機快取：', e);
    }
  }
  return { submissions: loadLocalSubmissions(), source: 'local' };
}

export async function loadReportImageById(id) {
  await initCloudConnection();
  if (cloudAvailable && activeAdminPass) {
    try {
      const res = await fetch(`/api/report/${encodeURIComponent(id)}`, {
        headers: authHeaders(),
        cache: 'no-store'
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.dataUrl) return json.dataUrl;
      }
    } catch (e) {
      console.warn('雲端讀取報告圖檔失敗：', e);
    }
  }
  return loadReportImageFromLocalDB(id);
}

async function createThumbnail(dataUrl, maxW = 320, quality = 0.72) {
  if (!dataUrl) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxW / Math.max(1, img.width));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function stableTeamKey(studentId, teamName) {
  const s = `${String(studentId || '').trim()}_${String(teamName || '').trim()}`;
  if (!studentId || studentId === '未填學號') {
    return `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  }
  // 產生安全的 ASCII 鍵值，讓同一組重複修改後再次提交會自動覆蓋更新成最新版本
  let hash = 2166136261;
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const cleanId = String(studentId).replace(/[^a-zA-Z0-9]/g, '').slice(0, 16) || 'stu';
  return `sub_${cleanId}_${(hash >>> 0).toString(36)}`;
}

/**
 * 記錄一筆學生組別成果（優先寫入 Netlify Blobs 雲端讓老師後台即時可見，並同時存本機與選配 Google 試算表）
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
  await initCloudConnection();

  const [groupPhotoThumb, modelThumb, reportCardThumb, reportCardStored] = await Promise.all([
    createThumbnail(groupPhotoDataUrl, 280, 0.72),
    createThumbnail(model3DDataUrl, 260, 0.72),
    createThumbnail(reportCardDataUrl, 190, 0.72),
    createThumbnail(reportCardDataUrl, 960, 0.84)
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

  const teamNameClean = (studentInfo.teamName || '').trim() || '未填隊名';
  const studentIdClean = (studentInfo.studentId || '').trim() || '未填學號';
  const entryId = stableTeamKey(studentIdClean, teamNameClean);

  const entry = {
    id: entryId,
    createdAtTs: Date.now(),
    submittedAt: new Date().toLocaleString('zh-TW', { hour12: false }),
    program: studentInfo.program || '餐飲學程',
    teamName: teamNameClean,
    studentName: (studentInfo.studentName || '').trim() || '未填姓名',
    studentId: studentIdClean,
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

  // 1. 優先送到 Netlify Blobs 雲端後端（全班手機即時進老師後台！）
  let netlifySynced = false;
  if (cloudAvailable) {
    try {
      const res = await fetch('/api/submissions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          entry,
          reportCardDataUrl: reportCardStored || reportCardDataUrl
        })
      });
      if (res.ok) netlifySynced = true;
    } catch (e) {
      console.warn('Netlify 雲端提交失敗：', e);
    }
  }

  // 2. 同時保留一份本機備份
  const list = loadLocalSubmissions();
  const existingIdx = list.findIndex((x) => x.id === entry.id);
  if (existingIdx >= 0) {
    entry.teacherGrade = list[existingIdx].teacherGrade || '';
    entry.teacherNote = list[existingIdx].teacherNote || '';
    list[existingIdx] = entry;
  } else {
    list.unshift(entry);
  }
  saveLocalSubmissions(list);
  if (reportCardStored || reportCardDataUrl) {
    await saveReportImageToDB(entry.id, reportCardStored || reportCardDataUrl);
  }

  // 3. 若老師另有設定 Google 試算表 Webhook，亦一併備份
  const cfg = getCourseConfig();
  let sheetSynced = false;
  if (cfg.webhookUrl) {
    try {
      const payload = { ...entry, groupPhotoThumb: undefined, modelThumb: undefined, reportCardThumb: undefined };
      await fetch(cfg.webhookUrl, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      sheetSynced = true;
    } catch (e) {
      console.warn('Google 試算表同步失敗：', e);
    }
  }

  return { entry, cloudSynced: netlifySynced || sheetSynced, netlifySynced };
}

export async function updateSubmissionFeedback(id, { teacherGrade, teacherNote }) {
  if (cloudAvailable && activeAdminPass) {
    try {
      await fetch(`/api/submissions/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({ teacherGrade, teacherNote })
      });
    } catch (e) {
      console.warn('雲端更新評分失敗：', e);
    }
  }
  const list = loadLocalSubmissions();
  const target = list.find((item) => item.id === id);
  if (target) {
    if (teacherGrade !== undefined) target.teacherGrade = String(teacherGrade).trim();
    if (teacherNote !== undefined) target.teacherNote = String(teacherNote).trim();
    saveLocalSubmissions(list);
  }
  return true;
}

export async function deleteSubmission(id) {
  if (cloudAvailable && activeAdminPass) {
    try {
      await fetch(`/api/submissions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: authHeaders()
      });
    } catch (e) {
      console.warn('雲端刪除失敗：', e);
    }
  }
  deleteReportImageFromDB(id);
  const list = loadLocalSubmissions().filter((item) => item.id !== id);
  saveLocalSubmissions(list);
  return list;
}

export async function clearAllSubmissions() {
  if (cloudAvailable && activeAdminPass) {
    try {
      await fetch('/api/submissions', {
        method: 'DELETE',
        headers: authHeaders()
      });
    } catch (e) {
      console.warn('雲端清空失敗：', e);
    }
  }
  clearReportImagesInDB();
  localStorage.removeItem(KEY_SUBMISSIONS);
}

export async function seedDemoSubmissions() {
  const demos = [
    {
      id: 'demo_1',
      createdAtTs: Date.now() - 3000,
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
      hasReportCard: false,
      reportCardThumb: null,
      groupPhotoThumb: null,
      modelThumb: null
    },
    {
      id: 'demo_2',
      createdAtTs: Date.now() - 2000,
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
      hasReportCard: false,
      reportCardThumb: null,
      groupPhotoThumb: null,
      modelThumb: null
    },
    {
      id: 'demo_3',
      createdAtTs: Date.now() - 1000,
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
      hasReportCard: false,
      reportCardThumb: null,
      groupPhotoThumb: null,
      modelThumb: null
    }
  ];

  if (cloudAvailable) {
    await Promise.all(
      demos.map((entry) =>
        fetch('/api/submissions', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ entry })
        }).catch(() => null)
      )
    );
  }
  const existing = loadLocalSubmissions();
  const merged = [...demos.filter(d => !existing.some(e => e.id === d.id)), ...existing];
  saveLocalSubmissions(merged);
  return merged;
}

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
