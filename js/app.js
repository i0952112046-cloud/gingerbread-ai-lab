// ==========================================================================
// 三分力學七分甜 — 主應用程式狀態管理與互動控制中心
// 整合：學生學程/隊名/姓名/學號、19.5×19.5×30 裝箱限界、山形計磚、ZH-VB60S、即時團隊合照
// ==========================================================================

import { CWA_INTENSITIES, SAMPLE_PRESETS, VIBRATION_MACHINE, BOX_CONSTRAINTS, ROOF_TYPE_META } from './constants.js';
import { generateBrickLayout } from './brickEngine.js';
import { analyzeSeismicStructure, computeMachineAccelG } from './seismicEngine.js';
import {
  getAiSettings,
  saveAiSettings,
  renderSampleSketchToCanvas,
  drawDetectionOverlay,
  analyzeUploadedImage
} from './imageAnalyzer.js';
import { Gingerbread3DEngine } from './scene3d.js';
import { generateGroupReportDataUrl } from './reportCard.js';
import {
  initCloudConnection,
  isCloudEnabled,
  getCloudAiStatus,
  fetchAdminAiConfig,
  saveAdminAiConfig,
  verifyAdminPassword,
  clearActiveAdminSession,
  updateAdminPassword,
  resetAdminPassword,
  getCourseConfig,
  applyCourseConfigToConstants,
  saveCourseConfig,
  resetCourseConfig,
  fetchSubmissions,
  loadReportImageById,
  recordStudentSubmission,
  updateSubmissionFeedback,
  deleteSubmission,
  clearAllSubmissions,
  seedDemoSubmissions,
  computeClassSummary,
  exportSubmissionsCsv,
  GOOGLE_SHEET_SCRIPT_SAMPLE
} from './adminPanel.js';

// 啟動時立即套用老師後台設定之課程規範（裝箱限界、夾具內縮、備料損耗率）
applyCourseConfigToConstants(getCourseConfig());

const STORAGE_KEY_STUDENT = 'gingerbread_student_info_v1';

function loadStudentInfo() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_STUDENT);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        program: parsed.program === '營建學程' ? '營建學程' : '餐飲學程',
        teamName: String(parsed.teamName || ''),
        studentName: String(parsed.studentName || ''),
        studentId: String(parsed.studentId || '')
      };
    }
  } catch { /* ignore */ }
  return { program: '餐飲學程', teamName: '', studentName: '', studentId: '' };
}

function persistStudentInfo(info) {
  try {
    localStorage.setItem(STORAGE_KEY_STUDENT, JSON.stringify(info));
  } catch { /* ignore */ }
}

// --- 全域應用狀態 ---
const state = {
  activeStep: 1,
  studentInfo: loadStudentInfo(),
  design: structuredClone(SAMPLE_PRESETS[0].design),
  originalDesign: null,
  originalScore: null,
  appliedFixes: [],
  layout: null,
  analysis: null,
  testMode: 'machine', // 'machine' | 'earthquake'
  machineFreqHz: 25,
  machineAmpMmPP: 2.0,
  selectedIntensityId: '5+',
  uploadedDataUrl: null,
  groupPhotoDataUrl: null,
  aiDetectedRoofType: 'gable',
  roofManuallyChanged: false,
  savedAiCustomBlueprint: null,
  lastUploadedImg: null,
  lastBoxInfo: { minX: 0.16, maxX: 0.84, minY: 0.14, maxY: 0.88 },
  lastTestResult: null,
  latestReportDataUrl: null,
  latestReportFileTag: '',
  seismoHistory: new Array(140).fill(0)
};

let engine3D = null;
let toastTimer = null;
let adminSessionAuthed = false;
let adminPollTimer = null;
let latestAdminSubmissions = [];

// 即時自拍鏡頭控制
let liveStream = null;
let cameraFacingMode = 'user'; // 'user' 前鏡頭 | 'environment' 後鏡頭
let countdownTimer = null;

const $ = (id) => document.getElementById(id);

function showToast(msg, duration = 2800) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), duration);
}

function syncStudentInfoUI() {
  const { program, teamName, studentName, studentId } = state.studentInfo;
  $('progCulinaryBtn').classList.toggle('active', program === '餐飲學程');
  $('progConstructionBtn').classList.toggle('active', program === '營建學程');
  $('teamNameInput').value = teamName;
  $('studentNameInput').value = studentName;
  $('studentIdInput').value = studentId;

  const icon = program === '餐飲學程' ? '🍰' : '🏗️';
  const labelParts = [teamName.trim(), studentName.trim()].filter(Boolean);
  $('headerStudentBadge').textContent = labelParts.length
    ? `${icon} ${program}｜${labelParts.join('・')}`
    : `${icon} ${program}｜點此填寫隊名姓名`;
}

/**
 * 一鍵自動縮放至符合 19.5×19.5×30 cm 裝箱限界與左右各 3 cm 夾具淨空（實際總寬 ≤ 13.5 cm）
 */
function autoFitDesignToCompliance() {
  const d = structuredClone(state.design);
  d.width = Math.min(d.width, 12);
  d.depth = Math.min(d.depth, d.reinforcements?.buttresses ? 13.5 : 15);
  const maxWallH = d.roofType === 'steep' ? 19 : 22;
  d.wallHeight = Math.min(d.wallHeight, maxWallH);
  state.design = d;
  if (!state.appliedFixes.includes('縮放至 19.5×19.5×30 裝箱與夾具淨空')) {
    state.appliedFixes.push('縮放至 19.5×19.5×30 裝箱與夾具淨空');
  }
  recomputeAndRender();
  showToast('已自動調整至符合 19.5×19.5×30 cm 裝箱限界與左右 3 cm 夾具淨空！');
}

// ==========================================================================
// 1. 狀態重算與 UI 同步
// ==========================================================================
function recomputeAndRender({ resetBaseline = false, resetCamera = false } = {}) {
  state.layout = generateBrickLayout(state.design);
  state.analysis = analyzeSeismicStructure(state.design, state.layout);

  if (resetBaseline) {
    state.originalDesign = structuredClone(state.design);
    state.originalScore = state.analysis.totalScore;
    state.appliedFixes = [];
  }

  syncPart1UI();
  syncPart2UI();
  syncPart3UI();

  if (state.lastUploadedImg) {
    drawDetectionOverlay($('uploadPreviewCanvas'), state.lastUploadedImg, state.lastBoxInfo, state.design);
  }

  if (engine3D) {
    engine3D.updateModel(state.design, state.layout, state.analysis);
    if (resetCamera) engine3D.resetCamera();
  }
}

function syncPart1UI() {
  const { design, layout } = state;

  $('totalBricksWithBuffer').textContent = layout.counts.withBuffer;
  $('netBricksNum').textContent = layout.counts.netTotal;
  $('icingGramsNum').textContent = layout.metrics.icingGrams;
  $('totalWeightNum').textContent = layout.metrics.totalWeightGrams;

  $('bomWalls').textContent = `${layout.counts.walls} 塊`;
  const gableCount = layout.counts.gable ?? 0;
  $('bomRoof').textContent = `${gableCount} 塊`;
  $('bomRoofSub').textContent = gableCount > 0
    ? `山形面積計磚・屋頂大平面不計磚`
    : `平/四坡頂無山牆・屋頂大平面不計磚`;
  $('bomExtra').textContent = `${layout.counts.reinforcement} 塊`;
  $('bomCourses').textContent = layout.counts.gableCourses
    ? `${layout.counts.courses}+${layout.counts.gableCourses} 層`
    : `${layout.counts.courses} 層`;

  // 19.5×19.5×30 cm（或老師自訂）裝箱限界與左右夾具淨空合規檢核卡
  const comp = layout.compliance;
  const compBox = $('complianceBoxPart1');
  compBox.classList.toggle('violation', !comp.ok);
  $('autoFitComplianceBtn').style.display = comp.ok ? 'none' : 'inline-flex';
  const boxStr = `${BOX_CONSTRAINTS.boardWidth}×${BOX_CONSTRAINTS.boardDepth}×${BOX_CONSTRAINTS.maxHeight} cm`;
  $('complianceTitlePart1').textContent = comp.ok
    ? `✓ 符合 ${boxStr} 裝箱限界與左右 ${BOX_CONSTRAINTS.clampMarginX} cm 夾具淨空規範`
    : `⚠️ 尺寸超界！侵犯左右 ${BOX_CONSTRAINTS.clampMarginX} cm 夾具區或超過 ${boxStr} 限界`;
  $('complianceDescPart1').textContent = comp.ok
    ? `底板 ${BOX_CONSTRAINTS.boardWidth}×${BOX_CONSTRAINTS.boardDepth} cm 左右已安全留空各 ${comp.leftClearanceCm} cm（規定 ≥ ${BOX_CONSTRAINTS.clampMarginX} cm），可直接鎖固於 ZH-VB60S 振動測試台並裝入保護盒！`
    : comp.issues.join('；');
  $('complianceDimsPart1').innerHTML = `
    <span>實測總寬(含屋簷): <strong>${layout.metrics.actualSpanX}</strong> / ${BOX_CONSTRAINTS.maxBuildWidth} cm</span>
    <span>實測總深: <strong>${layout.metrics.actualSpanZ}</strong> / ${BOX_CONSTRAINTS.maxBuildDepth} cm</span>
    <span>實測總高: <strong>${layout.metrics.totalHeight}</strong> / ${BOX_CONSTRAINTS.maxHeight} cm</span>
  `;

  const rec = layout.orientAdvice.recommended;
  const activeOrient = layout.orientation.id;
  $('orientFlatBtn').classList.toggle('active', activeOrient === 'flat');
  $('orientEdgeBtn').classList.toggle('active', activeOrient === 'edge');
  $('orientFlatBtn').classList.toggle('recommended', rec === 'flat');
  $('orientEdgeBtn').classList.toggle('recommended', rec === 'edge');
  $('orientReasonText').textContent = layout.orientAdvice.reason;

  $('inputWidth').value = design.width;
  $('valWidth').textContent = `${design.width} cm`;
  $('inputDepth').value = design.depth;
  $('valDepth').textContent = `${design.depth} cm`;
  $('inputHeight').value = design.wallHeight;
  $('valHeight').textContent = `${design.wallHeight} cm`;
  $('inputOpening').value = design.openingRatio;
  $('valOpening').textContent = `${design.openingRatio}%`;

  $('selectRoofType').value = design.roofType;
  const activeBp = design.customBlueprint;
  const savedBp = state.savedAiCustomBlueprint;
  const aiLabel = ROOF_TYPE_META[state.aiDetectedRoofType]?.short || state.aiDetectedRoofType;
  const badgeText = activeBp?.volumes?.length
    ? `✨ AI 多量體 3D 重建（${activeBp.volumes.length} 件）`
    : ((state.roofManuallyChanged && design.roofType !== state.aiDetectedRoofType)
      ? `✏️ 手動選擇（原AI：${aiLabel}）`
      : `🤖 AI 自動判別：${aiLabel}`);
  const badgeColor = activeBp?.volumes?.length
    ? '#0369A1'
    : ((state.roofManuallyChanged && design.roofType !== state.aiDetectedRoofType)
      ? 'var(--bp-blue)'
      : 'var(--safe)');

  for (const id of ['roofAiBadge', 'roofAiBadgeTop']) {
    const el = $(id);
    if (el) {
      el.textContent = badgeText;
      el.style.color = badgeColor;
    }
  }

  const bpBanner = $('customBlueprintBanner');
  if (bpBanner) {
    if (activeBp?.volumes?.length) {
      bpBanner.style.display = 'block';
      $('customBpTitle').textContent = `✨ AI 自由多量體 3D 重建啟用中（共 ${activeBp.volumes.length} 個 3×1.5×1 cm 結構量體）`;
      $('customBpSummary').textContent = activeBp.summary || '已依原圖自動拆解建築主體、屋頂配色與開窗位置；下方滑桿可即時等比微調！';
      $('customBpParts').innerHTML = activeBp.volumes
        .map((v) => `<span class="pill-tag" style="background:#fff; color:#1E4D7B; border:1px solid #BAE6FD; font-size:0.72rem;">🧱 ${v.label}</span>`)
        .join('');
      $('toggleCustomBpBtn').style.display = 'none';
    } else if (savedBp?.volumes?.length) {
      bpBanner.style.display = 'block';
      $('customBpTitle').textContent = '🏛️ 目前顯示標準建築原型（已保留 AI 多量體重建資料）';
      $('customBpSummary').textContent = `原 AI 拆解：${savedBp.summary || ''}（隨時可一鍵切回）`;
      $('customBpParts').innerHTML = '';
      $('toggleCustomBpBtn').style.display = 'inline-flex';
    } else {
      bpBanner.style.display = 'none';
    }
  }

  document.querySelectorAll('.arch-card').forEach((card) => {
    const k = card.dataset.arch;
    card.classList.toggle('active', !activeBp && k === design.roofType);
    card.classList.toggle('ai-picked', k === state.aiDetectedRoofType);
  });
  $('selectBondType').value = design.bondType;
  $('selectRoofWeight').value = design.roofWeight || 'medium';
  $('selectSymmetry').value = design.symmetry;
}

function syncPart2UI() {
  const { design, layout, analysis } = state;

  $('part2BrickBadge').textContent = `淨需 ${layout.counts.netTotal} 塊（備料 ${layout.counts.withBuffer} 塊）`;
  const compFlag = layout.compliance.ok ? '✓合規' : '⚠️超界';
  $('hudDimText').textContent = `實測 ${layout.metrics.actualSpanX}×${layout.metrics.actualSpanZ}×H${layout.metrics.totalHeight} cm (${compFlag})`;
  $('hudCenterText').textContent = `重心 ${layout.metrics.centerOfGravityY} cm｜共振約 ${analysis.resonanceHz} Hz`;

  const rfLabels = [];
  if (design.reinforcements?.buttresses) rfLabels.push('前後向扶壁');
  if (design.reinforcements?.shearWall) rfLabels.push('內部剪力牆');
  if (design.reinforcements?.basePlinth) rfLabels.push('擴大基礎');
  $('activeReinforceSummary').textContent = rfLabels.length
    ? `已加裝補強：${rfLabels.join(' ＋ ')}`
    : '尚未加裝額外結構補強構件';

  const ring = $('seismicGradeRing');
  ring.textContent = analysis.totalScore;
  ring.className = `score-ring grade-${analysis.grade}`;

  $('seismicHeadline').textContent = `評級 ${analysis.grade}｜ZH-VB60S 耐受 ${analysis.maxMachineG} g・台灣 ${analysis.maxSurvived.label}`;
  $('seismicSummaryText').textContent = !layout.compliance.ok
    ? '⚠️ 請先修正超出左右 3 cm 夾具淨空或 19.5×19.5×30 cm 限界盒框的尺寸問題，再進行上機實測！'
    : (analysis.totalScore >= 85
      ? `結構相當穩固（自然共振點約 ${analysis.resonanceHz} Hz），快到 Part 3 挑戰 ZH-VB60S 15→60 Hz 掃頻吧！`
      : '已標出高風險應力區域，點擊下方「套用建議」可即時查看 3D 補強變化（已自動避開左右 3 cm 夾具區）。');

  const diffPill = $('improvementDiffPill');
  const restoreBtn = $('restoreOriginalBtn');
  if (state.originalScore !== null && state.appliedFixes.length > 0) {
    const delta = analysis.totalScore - state.originalScore;
    diffPill.style.display = 'inline-flex';
    diffPill.textContent = `✨ 改良對比：原始設計 ${state.originalScore} 分 → 目前 ${analysis.totalScore} 分（${delta >= 0 ? '+' : ''}${delta} 分）`;
    restoreBtn.style.display = 'inline-flex';
  } else {
    diffPill.style.display = 'none';
    restoreBtn.style.display = 'none';
  }

  const barsEl = $('metricBarsContainer');
  barsEl.innerHTML = '';
  for (const m of analysis.subMetrics) {
    const color = m.score >= 78 ? 'var(--safe)' : (m.score >= 58 ? 'var(--warn)' : 'var(--danger)');
    const row = document.createElement('div');
    row.className = 'metric-row';
    row.innerHTML = `
      <span class="metric-name">${m.name}</span>
      <div class="metric-track"><div class="metric-fill" style="width:${m.score}%; background:${color};"></div></div>
      <span class="metric-val" style="color:${color};">${m.score}</span>
    `;
    barsEl.appendChild(row);
  }

  const listEl = $('weakPointsList');
  listEl.innerHTML = '';
  if (analysis.weakPoints.length === 0) {
    listEl.innerHTML = `
      <div class="weak-card safe">
        <div class="weak-card-top">
          <strong>🏆 完美抗震結構！完全合規且無顯著弱點</strong>
          <span class="pill-tag safe">S 級建築師</span>
        </div>
        <p style="margin-bottom:0;">完全符合 19.5×19.5×30 cm 裝箱限界與左右 3 cm 夾具淨空，且各項力學指標均達高標準，立刻前往 Part 3 挑戰 ZH-VB60S 滿頻測試！</p>
      </div>
    `;
  } else {
    for (const wp of analysis.weakPoints) {
      const card = document.createElement('div');
      card.className = `weak-card ${wp.severity}`;
      const badgeCls = wp.severity === 'high' ? 'danger' : 'warn';
      const badgeText = wp.severity === 'high' ? '高風險弱點' : '建議優化';
      card.innerHTML = `
        <div class="weak-card-top">
          <strong>${wp.title}</strong>
          <span class="pill-tag ${badgeCls}">${wp.zoneLabel}・${badgeText}</span>
        </div>
        <p>${wp.diagnosis}</p>
        <div class="weak-fix-box">
          <span class="weak-fix-text">💡 建議：${wp.suggestion}</span>
          <button class="btn btn-blueprint btn-sm apply-fix-btn" type="button">✨ ${wp.actionLabel}</button>
        </div>
      `;
      card.querySelector('.apply-fix-btn').addEventListener('click', () => {
        state.design = wp.patch(structuredClone(state.design));
        if (!state.appliedFixes.includes(wp.actionLabel)) {
          state.appliedFixes.push(wp.actionLabel);
        }
        recomputeAndRender();
        showToast(`已套用「${wp.actionLabel}」，3D 模型與抗震評分已即時更新！`);
      });
      listEl.appendChild(card);
    }
  }
}

function syncPart3UI() {
  const { layout, analysis } = state;

  const alertEl = $('complianceAlertPart3');
  if (layout && !layout.compliance.ok) {
    alertEl.style.display = 'block';
    $('complianceAlertPart3Text').textContent = layout.compliance.issues.join('；');
  } else {
    alertEl.style.display = 'none';
  }

  const isMachine = state.testMode === 'machine';
  $('tabMachineBtn').classList.toggle('active', isMachine);
  $('tabQuakeBtn').classList.toggle('active', !isMachine);
  $('panelMachineMode').style.display = isMachine ? 'block' : 'none';
  $('panelQuakeMode').style.display = isMachine ? 'none' : 'block';

  $('startShakeBtn').textContent = isMachine ? '⚡ 啟動定頻振動測試' : '⚡ 啟動選定震度測試';
  $('startRampBtn').textContent = isMachine ? '📈 15→60Hz 掃頻共振' : '📈 3→7 級極限測試';

  $('predResonanceHz').textContent = `${analysis?.resonanceHz ?? '--'} Hz（預估耐受 ${analysis?.maxMachineG ?? '--'} g）`;
  $('inputMachineFreq').value = state.machineFreqHz;
  $('valMachineFreq').textContent = `${state.machineFreqHz} Hz`;
  $('inputMachineAmp').value = state.machineAmpMmPP;
  $('valMachineAmp').textContent = `${state.machineAmpMmPP.toFixed(1)} mm`;
  const accelG = computeMachineAccelG(state.machineFreqHz, state.machineAmpMmPP);
  $('calcAccelG').textContent = `${accelG.toFixed(2)} g`;

  document.querySelectorAll('.machine-preset-btn').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.freq) === state.machineFreqHz);
  });

  document.querySelectorAll('.intensity-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.id === state.selectedIntensityId);
  });
}

// ==========================================================================
// 2. 步驟切換與 3D 引擎初始化
// ==========================================================================
function setActiveStep(step) {
  state.activeStep = Number(step);

  document.querySelectorAll('.part-section').forEach((sec) => {
    sec.classList.toggle('active', sec.id === `part-${step}`);
  });
  document.querySelectorAll('.step-tab, .mobile-nav-btn').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.step) === Number(step));
  });

  const viewportEl = $('shared3DViewport');
  if (step === 2) {
    $('viewportHostPart2').appendChild(viewportEl);
    init3DIfNeeded();
    engine3D.stopSimulation(true);
    engine3D.setOption('heatmap', $('toggleHeatmapBtn').classList.contains('active'));
    setTimeout(() => engine3D.resize(), 40);
  } else if (step === 3) {
    $('viewportHostPart3').appendChild(viewportEl);
    init3DIfNeeded();
    engine3D.setOption('heatmap', false);
    $('toggleHeatmapBtn').classList.remove('active');
    setTimeout(() => engine3D.resize(), 40);
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function init3DIfNeeded() {
  if (engine3D) return;
  engine3D = new Gingerbread3DEngine($('shared3DViewport'));
  engine3D.updateModel(state.design, state.layout, state.analysis);
  engine3D.resetCamera();
}

// ==========================================================================
// 3. 上傳圖片、範例處理 & 即時團隊合照相機
// ==========================================================================
async function processImageDataUrl(dataUrl, presetOverride = null) {
  state.uploadedDataUrl = dataUrl;
  const pip = $('refPhotoPip');
  if (pip) {
    $('refPhotoPipImg').src = dataUrl;
    pip.style.display = 'block';
  }
  $('uploadPreviewWrap').classList.add('has-image');
  $('reanalyzeBtn').disabled = false;
  $('visionBadge').textContent = 'AI 辨識分析中...';
  $('aiInsightText').textContent = '正在分析圖稿比例、屋頂山形與開窗位置，並檢核 19.5×19.5×30 cm 與左右 3 cm 夾具淨空...';

  try {
    if (presetOverride) {
      const img = await new Promise((resolve) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.src = dataUrl;
      });
      state.lastUploadedImg = img;
      state.lastBoxInfo = { minX: 0.21, maxX: 0.79, minY: 0.14, maxY: 0.87 };
      state.design = structuredClone(presetOverride.design);
      state.design.customBlueprint = null;
      state.savedAiCustomBlueprint = null;
      state.aiDetectedRoofType = state.design.roofType;
      state.roofManuallyChanged = false;
      $('visionBadge').textContent = `課堂範例｜${presetOverride.name}`;
      $('aiInsightText').textContent = presetOverride.aiNote;
      recomputeAndRender({ resetBaseline: true, resetCamera: true });
      showToast(`已載入「${presetOverride.name}」，算出需 ${state.layout.counts.withBuffer} 塊磚！`);
      return;
    }

    const result = await analyzeUploadedImage(dataUrl);
    state.lastUploadedImg = result.img;
    state.lastBoxInfo = result.boxInfo;
    state.design = structuredClone(result.design);
    state.savedAiCustomBlueprint = result.design.customBlueprint
      ? structuredClone(result.design.customBlueprint)
      : null;
    state.aiDetectedRoofType = result.detectedRoofType || state.design.roofType;
    state.roofManuallyChanged = false;

    const detectedRoofName = ROOF_TYPE_META[state.aiDetectedRoofType]?.short || state.aiDetectedRoofType;
    const volCount = state.design.customBlueprint?.volumes?.length || 0;
    if (result.modeUsed === 'cloud_ai') {
      $('visionBadge').textContent = volCount
        ? `✨ 雲端 AI 自由重建：${volCount} 個 3D 量體`
        : `✨ 雲端多模態 AI：${detectedRoofName}`;
    } else if (result.modeUsed === 'gemini') {
      $('visionBadge').textContent = volCount
        ? `✨ Gemini AI 自由重建：${volCount} 個 3D 量體`
        : `✨ Gemini AI 判別：${detectedRoofName}`;
    } else if (result.modeUsed === 'local_fallback') {
      $('visionBadge').textContent = `智慧辨識：${detectedRoofName}（離線備援）`;
      const reason = result.fallbackReason ? `（${String(result.fallbackReason).slice(0, 60)}）` : '';
      showToast(`雲端 AI 暫時無回應${reason}，已改用內建引擎完成辨識！`, 4200);
    } else {
      $('visionBadge').textContent = `✓ AI 自動判別造型：${detectedRoofName}`;
    }

    $('aiInsightText').textContent = result.aiNote;
    recomputeAndRender({ resetBaseline: true, resetCamera: true });
    showToast(volCount
      ? `✨ AI 已拆解出 ${volCount} 個 3D 結構量體並精算出 ${state.layout.counts.withBuffer} 塊磚！`
      : `AI 已判別造型為「${detectedRoofName}」並自動選取！預估需 ${state.layout.counts.withBuffer} 塊磚`);
  } catch (err) {
    console.error(err);
    $('visionBadge').textContent = '辨識發生錯誤';
    showToast('圖片讀取失敗，請確認圖片格式後重試');
  }
}

function handleFileUpload(file) {
  if (!file || !file.type.startsWith('image/')) {
    showToast('請選擇圖片檔案（JPG / PNG / WebP）');
    return;
  }
  document.querySelectorAll('.sample-btn').forEach(b => b.classList.remove('selected'));

  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 960;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      processImageDataUrl(c.toDataURL('image/jpeg', 0.88));
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function setGroupPhoto(dataUrl) {
  state.groupPhotoDataUrl = dataUrl;
  $('selfiePreviewImg').src = dataUrl;
  $('selfiePreviewWrap').classList.add('has-photo');
  const tag = $('selfieStatusTag');
  tag.textContent = '✓ 已完成組別合照';
  tag.className = 'pill-tag safe';
  showToast('📸 組別合照已儲存！生成報告時將自動印在報告中！');
}

function handleSelfieFileUpload(file) {
  if (!file || !file.type.startsWith('image/')) {
    showToast('請選擇合照圖片檔案');
    return;
  }
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      setGroupPhoto(c.toDataURL('image/jpeg', 0.9));
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

async function startLiveCamera() {
  stopLiveCamera();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showToast('此瀏覽器不支援網頁即時鏡頭，請改點「📷 手機相機拍合照」', 3600);
    return false;
  }
  try {
    liveStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: cameraFacingMode, width: { ideal: 1280 }, height: { ideal: 960 } },
      audio: false
    });
    const video = $('liveCameraVideo');
    video.srcObject = liveStream;
    video.classList.toggle('mirrored', cameraFacingMode === 'user');
    await video.play();
    return true;
  } catch (err) {
    console.warn('無法開啟即時相機：', err);
    showToast('無法開啟即時相機（請允許權限，或改點「📷 手機相機拍合照」）', 3800);
    return false;
  }
}

function stopLiveCamera() {
  clearInterval(countdownTimer);
  $('countdownOverlay').classList.remove('show');
  if (liveStream) {
    liveStream.getTracks().forEach(t => t.stop());
    liveStream = null;
  }
  const video = $('liveCameraVideo');
  if (video) video.srcObject = null;
}

function captureFromLiveVideo() {
  const video = $('liveCameraVideo');
  if (!video || !video.videoWidth) {
    showToast('鏡頭尚未就緒，請稍候再拍');
    return;
  }
  const c = document.createElement('canvas');
  c.width = video.videoWidth;
  c.height = video.videoHeight;
  const ctx = c.getContext('2d');
  if (cameraFacingMode === 'user') {
    ctx.translate(c.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, 0, 0, c.width, c.height);
  setGroupPhoto(c.toDataURL('image/jpeg', 0.92));
  stopLiveCamera();
  $('cameraModal').classList.remove('open');
}

// ==========================================================================
// 4. Part 3 波形繪製與雙模式振動測試
// ==========================================================================
function drawSeismograph(waveVal = 0, isDanger = false) {
  state.seismoHistory.push(waveVal);
  if (state.seismoHistory.length > 140) state.seismoHistory.shift();

  const canvas = $('seismographCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;

  ctx.fillStyle = '#0E1A26';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(104, 165, 224, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2);
  ctx.stroke();

  ctx.strokeStyle = (isDanger || Math.abs(waveVal) > 0.78) ? '#FF5252' : '#38BDF8';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  const stepX = w / (state.seismoHistory.length - 1);
  for (let i = 0; i < state.seismoHistory.length; i++) {
    const x = i * stepX;
    const y = h / 2 - state.seismoHistory[i] * (h * 0.42);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

function updateIntegrityUI(pct) {
  $('integrityPctText').textContent = `${pct}%`;
  const fill = $('integrityFill');
  fill.style.width = `${pct}%`;
  if (pct >= 75) fill.style.background = 'linear-gradient(90deg, #188B57, #2BB673)';
  else if (pct >= 40) fill.style.background = 'linear-gradient(90deg, #D48806, #F5A623)';
  else fill.style.background = 'linear-gradient(90deg, #B82528, #EE4444)';
}

function runVibrationTest(isSecondarySweepOrRamp = false) {
  init3DIfNeeded();

  $('startShakeBtn').disabled = true;
  $('startRampBtn').disabled = true;
  $('testResultBanner').className = 'test-result-banner';
  $('shakeStatusPill').className = 'pill-tag danger';
  state.seismoHistory.fill(0);
  updateIntegrityUI(100);

  if (state.testMode === 'machine') {
    const mode = isSecondarySweepOrRamp ? 'sweep' : 'fixed';
    $('shakeStatusPill').textContent = mode === 'sweep'
      ? 'ZH-VB60S 15→60Hz 掃頻中...'
      : `ZH-VB60S ${state.machineFreqHz}Hz 定頻振動中...`;

    engine3D.startMachineTest({
      mode,
      freqHz: state.machineFreqHz,
      ampMmPP: state.machineAmpMmPP,
      onTick: (tick) => {
        drawSeismograph(tick.wave, tick.inResonance);
        updateIntegrityUI(tick.integrity);
        const resTag = tick.inResonance ? ' ⚡進入共振區!' : '';
        $('seismoReadout').textContent = `ZH-VB60S: ${tick.freqHz} Hz ｜ ${tick.accelG} g ｜ 位移 ${tick.driftMm} mm${resTag}`;
        if (tick.collapsed) {
          $('shakeStatusPill').textContent = `💥 於 ${tick.freqHz} Hz 振動解體！`;
        } else if (tick.inResonance) {
          $('shakeStatusPill').textContent = `⚡ ${tick.freqHz} Hz 進入共振區！`;
        }
      },
      onComplete: (res) => {
        $('startShakeBtn').disabled = false;
        $('startRampBtn').disabled = false;
        state.lastTestResult = res;

        const banner = $('testResultBanner');
        const titleEl = $('testResultTitle');
        const bodyEl = $('testResultBody');
        const modeLabel = res.machineMode === 'sweep' ? '15→60 Hz 掃頻測試' : `${res.testedFreqHz} Hz 定頻測試`;

        if (res.collapsed) {
          $('shakeStatusPill').className = 'pill-tag danger';
          $('shakeStatusPill').textContent = `於 ${res.testedFreqHz} Hz 解體`;
          banner.className = 'test-result-banner show fail';
          titleEl.textContent = `💥 ZH-VB60S ${modeLabel}：在 ${res.testedFreqHz} Hz（${res.peakAccelG} g）發生崩塌！`;
          bodyEl.textContent = `最高安然撐過 ${res.maxPassedFreqHz} Hz，最大頂部振動位移 ${res.peakDriftMm} mm。建議回到 Part 2 加裝內部剪力牆、改交丁錯縫或減輕屋頂後再上機重測！`;
        } else if (res.integrity < 75) {
          $('shakeStatusPill').className = 'pill-tag warn';
          $('shakeStatusPill').textContent = '撐過但出現裂縫';
          banner.className = 'test-result-banner show warn';
          titleEl.textContent = `⚠️ 驚險通過 ZH-VB60S ${modeLabel}！（完整度 ${res.integrity}%）`;
          bodyEl.textContent = `峰值加速度達 ${res.peakAccelG} g，雖然未倒塌但糖霜接縫已有應力裂痕（位移 ${res.peakDriftMm} mm），實作時務必加強轉角糖霜與烘烤風乾時間！`;
        } else {
          $('shakeStatusPill').className = 'pill-tag safe';
          $('shakeStatusPill').textContent = `✓ 通過 ${res.maxPassedFreqHz} Hz 認證`;
          banner.className = 'test-result-banner show pass';
          titleEl.textContent = `🏆 完美通過 ZH-VB60S ${modeLabel}！（峰值 ${res.peakAccelG} g・完整度 ${res.integrity}%）`;
          bodyEl.textContent = `薑餅屋順利克服共振區考驗，最大位移僅 ${res.peakDriftMm} mm！快拍張團隊合照並生成你們組別的抗震認證報告吧！`;
        }
      }
    });
    return;
  }

  const intensity = CWA_INTENSITIES.find(i => i.id === state.selectedIntensityId) || CWA_INTENSITIES[3];
  $('shakeStatusPill').textContent = isSecondarySweepOrRamp ? '3→7級極限地震測試中...' : `${intensity.label} 地震測試中...`;

  engine3D.startEarthquake({
    intensity,
    rampList: isSecondarySweepOrRamp ? CWA_INTENSITIES : null,
    onTick: (tick) => {
      drawSeismograph(tick.wave);
      updateIntegrityUI(tick.integrity);
      $('seismoReadout').textContent = `台灣震度: ${tick.intensity.label} ｜ PGA: ${tick.pga} gal ｜ 位移: ${tick.driftMm} mm`;
      if (isSecondarySweepOrRamp) {
        state.selectedIntensityId = tick.intensity.id;
        syncPart3UI();
      }
      if (tick.collapsed) {
        $('shakeStatusPill').textContent = `💥 於 ${tick.intensity.label} 發生倒塌！`;
      }
    },
    onComplete: (res) => {
      $('startShakeBtn').disabled = false;
      $('startRampBtn').disabled = false;
      state.lastTestResult = res;

      const banner = $('testResultBanner');
      const titleEl = $('testResultTitle');
      const bodyEl = $('testResultBody');

      if (res.collapsed) {
        $('shakeStatusPill').className = 'pill-tag danger';
        $('shakeStatusPill').textContent = '結構破壞倒塌';
        banner.className = 'test-result-banner show fail';
        const passedMsg = res.highestPassed ? `最高安然度過 ${res.highestPassed.label}，` : '';
        titleEl.textContent = `💥 地震測試結果：在 ${res.testedIntensity.label}（${res.testedIntensity.pga} gal）發生崩塌！`;
        bodyEl.textContent = `${passedMsg}最大頂層位移達 ${res.peakDriftMm} mm。建議點選「回去補強結構」改良弱點後再次挑戰！`;
      } else if (res.integrity < 75) {
        $('shakeStatusPill').className = 'pill-tag warn';
        $('shakeStatusPill').textContent = '撐過但出現裂縫';
        banner.className = 'test-result-banner show warn';
        titleEl.textContent = `⚠️ 驚險過關！撐過 ${res.testedIntensity.label} 震度（完整度 ${res.integrity}%）`;
        bodyEl.textContent = `房屋沒有倒塌，但糖霜接縫出現裂痕（最大位移 ${res.peakDriftMm} mm）。`;
      } else {
        $('shakeStatusPill').className = 'pill-tag safe';
        $('shakeStatusPill').textContent = `✓ 通過 ${res.highestPassed.label} 認證`;
        banner.className = 'test-result-banner show pass';
        titleEl.textContent = `🏆 恭喜通過！完美承受台灣 ${res.highestPassed.label} 震度（完整度 ${res.integrity}%）`;
        bodyEl.textContent = `結構剛性與重心配置表現出色，最大頂層位移僅 ${res.peakDriftMm} mm！`;
      }
    }
  });
}

// ==========================================================================
// 5. 初始化與事件監聽
// ==========================================================================
function refreshAiBadge() {
  const { apiKey, model } = getAiSettings();
  const cloudAi = getCloudAiStatus();
  const btn = $('openAiSettingsBtn');
  if (apiKey) {
    btn.classList.add('connected');
    $('aiModeLabel').textContent = `個人 Gemini (${model.replace('gemini-', '')})`;
  } else if (cloudAi.ready) {
    btn.classList.add('connected');
    $('aiModeLabel').textContent = '☁️ 雲端多模態 AI（全班免 Key）';
  } else {
    btn.classList.remove('connected');
    $('aiModeLabel').textContent = '免 Key 智慧辨識｜點此連 Gemini';
  }
}

function bindEvents() {
  // 學生個人與隊伍資訊（餐飲學程 / 營建學程、隊名、姓名、學號）
  const setProgram = (prog) => {
    state.studentInfo.program = prog;
    persistStudentInfo(state.studentInfo);
    syncStudentInfoUI();
  };
  $('progCulinaryBtn').addEventListener('click', () => setProgram('餐飲學程'));
  $('progConstructionBtn').addEventListener('click', () => setProgram('營建學程'));

  const bindStudentField = (id, key) => {
    $(id).addEventListener('input', (e) => {
      state.studentInfo[key] = e.target.value;
      persistStudentInfo(state.studentInfo);
      syncStudentInfoUI();
    });
  };
  bindStudentField('teamNameInput', 'teamName');
  bindStudentField('studentNameInput', 'studentName');
  bindStudentField('studentIdInput', 'studentId');

  $('headerStudentBadge').addEventListener('click', () => {
    setActiveStep(1);
    setTimeout(() => $('studentInfoCard').scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
  });

  // 步驟切換
  document.querySelectorAll('.step-tab, .mobile-nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => setActiveStep(Number(btn.dataset.step)));
  });
  $('goPart2Btn').addEventListener('click', () => setActiveStep(2));
  $('backPart1Btn').addEventListener('click', () => setActiveStep(1));
  $('goPart3Btn').addEventListener('click', () => setActiveStep(3));
  $('backPart2Btn').addEventListener('click', () => setActiveStep(2));

  $('autoFitComplianceBtn').addEventListener('click', autoFitDesignToCompliance);
  $('autoFitPart3Btn').addEventListener('click', autoFitDesignToCompliance);

  // 上傳與拖放
  $('cameraInput').addEventListener('change', (e) => handleFileUpload(e.target.files?.[0]));
  $('fileInput').addEventListener('change', (e) => handleFileUpload(e.target.files?.[0]));
  const dz = $('uploadZone');
  dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
  dz.addEventListener('drop', (e) => {
    e.preventDefault();
    dz.classList.remove('dragover');
    handleFileUpload(e.dataTransfer.files?.[0]);
  });

  $('reanalyzeBtn').addEventListener('click', () => {
    if (state.uploadedDataUrl) processImageDataUrl(state.uploadedDataUrl);
  });

  // 12 大建築造型原型快選盤
  const archGrid = $('archPickerGrid');
  if (archGrid) {
    archGrid.innerHTML = '';
    for (const [key, meta] of Object.entries(ROOF_TYPE_META)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'arch-card';
      btn.dataset.arch = key;
      btn.title = meta.desc;
      btn.innerHTML = `
        <span class="ai-pick-dot">AI</span>
        <span class="arch-icon">${meta.icon}</span>
        <span class="arch-name">${meta.short}</span>
      `;
      btn.addEventListener('click', () => {
        state.design.roofType = key;
        state.design.customBlueprint = null;
        state.roofManuallyChanged = (key !== state.aiDetectedRoofType);
        recomputeAndRender({ resetCamera: true });
        showToast(`已切換 3D 建築造型為「${meta.icon} ${meta.short}」並重新計算磚塊！`);
      });
      archGrid.appendChild(btn);
    }
  }

  $('toggleCustomBpBtn')?.addEventListener('click', () => {
    if (!state.savedAiCustomBlueprint) return;
    state.design.customBlueprint = structuredClone(state.savedAiCustomBlueprint);
    state.design.width = state.savedAiCustomBlueprint.baseW || state.design.width;
    state.design.depth = state.savedAiCustomBlueprint.baseD || state.design.depth;
    state.design.wallHeight = state.savedAiCustomBlueprint.baseH || state.design.wallHeight;
    recomputeAndRender({ resetCamera: true });
    showToast('✨ 已切回 AI 自由多量體 3D 重建模型！');
  });

  // 課堂範例
  const sampleGrid = $('sampleGrid');
  SAMPLE_PRESETS.forEach((preset, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `sample-btn ${idx === 0 ? 'selected' : ''}`;
    btn.innerHTML = `<strong>${preset.name}</strong><span>${preset.tag}</span>`;
    btn.addEventListener('click', () => {
      document.querySelectorAll('.sample-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      const tempCanvas = document.createElement('canvas');
      const dataUrl = renderSampleSketchToCanvas(preset.id, tempCanvas);
      processImageDataUrl(dataUrl, preset);
    });
    sampleGrid.appendChild(btn);
  });

  // 磚塊方向切換
  $('orientFlatBtn').addEventListener('click', () => {
    state.design.orientation = 'flat';
    recomputeAndRender();
    showToast('已切換為「標準平砌（厚 1.5 cm・層高 1.0 cm）」');
  });
  $('orientEdgeBtn').addEventListener('click', () => {
    state.design.orientation = 'edge';
    recomputeAndRender();
    showToast('已切換為「薄牆立砌（厚 1.0 cm・層高 1.5 cm）」');
  });

  // 參數微調
  const bindRange = (id, key) => {
    $(id).addEventListener('input', (e) => {
      state.design[key] = Number(e.target.value);
      recomputeAndRender();
    });
  };
  bindRange('inputWidth', 'width');
  bindRange('inputDepth', 'depth');
  bindRange('inputHeight', 'wallHeight');
  bindRange('inputOpening', 'openingRatio');

  const bindSelect = (id, key) => {
    $(id).addEventListener('change', (e) => {
      state.design[key] = e.target.value;
      recomputeAndRender();
    });
  };
  $('selectRoofType').addEventListener('change', (e) => {
    state.design.roofType = e.target.value;
    state.design.customBlueprint = null;
    state.roofManuallyChanged = (e.target.value !== state.aiDetectedRoofType);
    recomputeAndRender();
    const label = ROOF_TYPE_META[e.target.value]?.short || e.target.value;
    showToast(`已手動切換屋頂型式為「${label}」，磚數與 3D 模型已即時更新！`);
  });
  bindSelect('selectBondType', 'bondType');
  bindSelect('selectRoofWeight', 'roofWeight');
  bindSelect('selectSymmetry', 'symmetry');

  $('restoreOriginalBtn').addEventListener('click', () => {
    if (!state.originalDesign) return;
    state.design = structuredClone(state.originalDesign);
    state.appliedFixes = [];
    recomputeAndRender();
    showToast('已還原為修改前的原始設計');
  });

  // 3D 工具列
  const bindToggleChip = (id, optKey) => {
    $(id).addEventListener('click', () => {
      const btn = $(id);
      const next = !btn.classList.contains('active');
      btn.classList.toggle('active', next);
      if (engine3D) engine3D.setOption(optKey, next);
    });
  };
  bindToggleChip('toggleHeatmapBtn', 'heatmap');
  bindToggleChip('toggleBoxFrameBtn', 'boxFrame');
  bindToggleChip('toggleCutawayBtn', 'cutaway');
  bindToggleChip('toggleMarkersBtn', 'markers');
  bindToggleChip('toggleBlueprintBtn', 'blueprint');
  $('resetCameraBtn').addEventListener('click', () => engine3D?.resetCamera());

  // Part 3 模式切換
  $('tabMachineBtn').addEventListener('click', () => {
    state.testMode = 'machine';
    syncPart3UI();
  });
  $('tabQuakeBtn').addEventListener('click', () => {
    state.testMode = 'earthquake';
    syncPart3UI();
  });

  // ZH-VB60S 預設頻率按鈕與滑桿
  const presetGrid = $('machinePresetGrid');
  VIBRATION_MACHINE.presets.forEach((p) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `machine-preset-btn ${p.freqHz === state.machineFreqHz ? 'active' : ''}`;
    btn.dataset.freq = p.freqHz;
    btn.title = `${p.label} (${p.title})：${p.desc}`;
    btn.innerHTML = `<strong>${p.label}</strong><span>${p.title}</span>`;
    btn.addEventListener('click', () => {
      state.machineFreqHz = p.freqHz;
      state.machineAmpMmPP = p.ampMmPP;
      syncPart3UI();
    });
    presetGrid.appendChild(btn);
  });

  $('inputMachineFreq').addEventListener('input', (e) => {
    state.machineFreqHz = Number(e.target.value);
    syncPart3UI();
  });
  $('inputMachineAmp').addEventListener('input', (e) => {
    state.machineAmpMmPP = Number(e.target.value);
    syncPart3UI();
  });

  const intGrid = $('intensityGrid');
  CWA_INTENSITIES.forEach((lvl) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `intensity-btn ${lvl.id === state.selectedIntensityId ? 'active' : ''}`;
    btn.dataset.id = lvl.id;
    btn.title = `${lvl.label} (${lvl.title})：約 ${lvl.pga} gal — ${lvl.desc}`;
    btn.innerHTML = `<strong>${lvl.label}</strong><span>${lvl.pga}gal</span>`;
    btn.addEventListener('click', () => {
      state.selectedIntensityId = lvl.id;
      syncPart3UI();
    });
    intGrid.appendChild(btn);
  });

  $('startShakeBtn').addEventListener('click', () => runVibrationTest(false));
  $('startRampBtn').addEventListener('click', () => runVibrationTest(true));
  $('resetShakeBtn').addEventListener('click', () => {
    if (!engine3D) return;
    engine3D.stopSimulation(true);
    state.seismoHistory.fill(0);
    drawSeismograph(0);
    updateIntegrityUI(100);
    $('startShakeBtn').disabled = false;
    $('startRampBtn').disabled = false;
    $('shakeStatusPill').className = 'pill-tag safe';
    $('shakeStatusPill').textContent = '待命中';
    $('seismoReadout').textContent = 'ZH-VB60S: 待命中 ｜ 位移: 0.0 mm';
    $('testResultBanner').className = 'test-result-banner';
  });

  // 即時組別合照相機事件
  $('selfieCaptureInput').addEventListener('change', (e) => handleSelfieFileUpload(e.target.files?.[0]));
  $('selfieGalleryInput').addEventListener('change', (e) => handleSelfieFileUpload(e.target.files?.[0]));

  $('openLiveCameraBtn').addEventListener('click', async () => {
    $('cameraModal').classList.add('open');
    const ok = await startLiveCamera();
    if (!ok) $('cameraModal').classList.remove('open');
  });
  $('closeCameraModalBtn').addEventListener('click', () => {
    stopLiveCamera();
    $('cameraModal').classList.remove('open');
  });
  $('flipCameraBtn').addEventListener('click', async () => {
    cameraFacingMode = cameraFacingMode === 'user' ? 'environment' : 'user';
    await startLiveCamera();
  });
  $('shutterNowBtn').addEventListener('click', () => captureFromLiveVideo());
  $('shutterTimerBtn').addEventListener('click', () => {
    clearInterval(countdownTimer);
    let sec = 3;
    const overlay = $('countdownOverlay');
    overlay.textContent = String(sec);
    overlay.classList.add('show');
    countdownTimer = setInterval(() => {
      sec--;
      if (sec <= 0) {
        clearInterval(countdownTimer);
        overlay.classList.remove('show');
        captureFromLiveVideo();
      } else {
        overlay.textContent = String(sec);
      }
    }, 900);
  });

  // AI Settings Modal
  $('openAiSettingsBtn').addEventListener('click', () => {
    const { apiKey, model } = getAiSettings();
    $('geminiKeyInput').value = apiKey;
    $('geminiModelSelect').value = model;
    $('aiSettingsModal').classList.add('open');
  });
  $('closeAiModalBtn').addEventListener('click', () => $('aiSettingsModal').classList.remove('open'));
  $('saveAiSettingsBtn').addEventListener('click', () => {
    saveAiSettings($('geminiKeyInput').value, $('geminiModelSelect').value);
    refreshAiBadge();
    $('aiSettingsModal').classList.remove('open');
    showToast(getAiSettings().apiKey ? '已啟用 Gemini AI 深度圖稿辨識！' : '已切換為免 Key 內建智慧辨識');
  });
  $('clearAiKeyBtn').addEventListener('click', () => {
    saveAiSettings('', 'gemini-2.5-flash');
    $('geminiKeyInput').value = '';
    refreshAiBadge();
    showToast('已清除 API Key，切回免 Key 內建模式');
  });

  // 提交成果給老師 & 報告圖卡生成
  const checkStudentInfoRequired = () => {
    const cfg = getCourseConfig();
    if (!cfg.requireStudentInfo) return true;
    const { teamName, studentName, studentId } = state.studentInfo;
    if (!teamName.trim() || !studentName.trim() || !studentId.trim()) {
      showToast('⚠️ 老師已開啟報到檢查：請先回到 Part 1 填寫隊名、姓名與學號！', 3800);
      setActiveStep(1);
      setTimeout(() => $('studentInfoCard').scrollIntoView({ behavior: 'smooth', block: 'center' }), 100);
      return false;
    }
    return true;
  };

  const buildFileTag = (info) => {
    return [info.program, info.teamName || '未填隊名', info.studentName || '未填姓名', info.studentId].filter(Boolean).join('_');
  };

  const submitCurrentWork = async ({ silent = false } = {}) => {
    init3DIfNeeded();
    const model3DDataUrl = engine3D.captureSnapshot();
    // 一併自動產生完整「組別抗震認證報告」圖卡附於繳交成果中！
    const reportCardDataUrl = await generateGroupReportDataUrl({
      studentInfo: state.studentInfo,
      design: state.design,
      layout: state.layout,
      analysis: state.analysis,
      originalScore: state.originalScore,
      lastTestResult: state.lastTestResult,
      sketchDataUrl: state.uploadedDataUrl,
      model3DDataUrl,
      groupPhotoDataUrl: state.groupPhotoDataUrl,
      appliedFixes: state.appliedFixes
    });

    const res = await recordStudentSubmission({
      studentInfo: state.studentInfo,
      design: state.design,
      layout: state.layout,
      analysis: state.analysis,
      originalScore: state.originalScore,
      lastTestResult: state.lastTestResult,
      groupPhotoDataUrl: state.groupPhotoDataUrl,
      model3DDataUrl,
      reportCardDataUrl
    });

    if (!silent) {
      showToast(res.netlifySynced
        ? '☁️ 已即時上傳至老師雲端後台（含完整組別抗震認證報告）！'
        : (res.cloudSynced
          ? '📤 已提交成果與完整抗震認證報告給老師（並同步雲端試算表）！'
          : '📤 已儲存成果與認證報告於本機（正式上線 Netlify 後將自動雲端同步至老師後台）'), 3600);
    }
    return { ...res, model3DDataUrl, reportCardDataUrl };
  };

  $('submitToTeacherBtn').addEventListener('click', async () => {
    if (!checkStudentInfoRequired()) return;
    const { reportCardDataUrl } = await submitCurrentWork({ silent: false });
    state.latestReportDataUrl = reportCardDataUrl;
    state.latestReportFileTag = buildFileTag(state.studentInfo);
  });

  $('generateReportBtn').addEventListener('click', async () => {
    if (!checkStudentInfoRequired()) return;
    const { reportCardDataUrl } = await submitCurrentWork({ silent: true });
    state.latestReportDataUrl = reportCardDataUrl;
    state.latestReportFileTag = buildFileTag(state.studentInfo);
    $('reportPreviewImg').src = reportCardDataUrl;
    $('reportModal').classList.add('open');
    showToast('✓ 已生成報告並同步附檔提交至老師後台！');
  });

  // ========================================================================
  // 老師後台管理系統（雲端即時同步 Netlify Blobs ＋ 10 秒自動輪詢）
  // ========================================================================
  const renderAdminDashboard = async ({ fromPoll = false } = {}) => {
    // 若老師正在輸入評分或評語，自動輪詢暫時跳過重繪以免打斷打字
    if (fromPoll && document.activeElement && $('adminSubmissionsList')?.contains(document.activeElement)) {
      return;
    }

    const { submissions: allSubs, source } = await fetchSubmissions();
    latestAdminSubmissions = allSubs;
    const sum = computeClassSummary(allSubs);

    const cloudBadge = $('adminCloudBadge');
    if (cloudBadge) {
      if (source === 'cloud') {
        cloudBadge.className = 'pill-tag safe';
        cloudBadge.textContent = '☁️ 雲端即時連線中（全班手機跨裝置同步）';
      } else {
        cloudBadge.className = 'pill-tag warm';
        cloudBadge.textContent = '💻 本機預覽模式（推上 Netlify 後自動啟用雲端同步）';
      }
    }

    $('kpiTotalGroups').textContent = `${sum.totalGroups} 組`;
    $('kpiProgramSplit').textContent = `餐飲 ${sum.culinaryCount} ｜ 營建 ${sum.constructionCount}`;
    $('kpiTotalBricks').textContent = `${sum.sumBricksWithBuffer} 塊`;
    $('kpiTotalIcing').textContent = `${sum.sumIcingGrams} g`;
    $('kpiAvgScore').textContent = `${sum.avgScore} 分`;
    $('kpiCompliantCount').textContent = `裝箱合規 ${sum.compliantCount} / ${sum.totalGroups} 組`;

    const filterProg = $('adminFilterProgram').value;
    const sortBy = $('adminSortBy').value;

    let filtered = allSubs.filter(s => filterProg === 'all' || s.program === filterProg);
    if (sortBy === 'score') filtered.sort((a, b) => b.finalScore - a.finalScore);
    else if (sortBy === 'bricks') filtered.sort((a, b) => b.totalBricksWithBuffer - a.totalBricksWithBuffer);

    const listEl = $('adminSubmissionsList');
    listEl.innerHTML = '';

    if (filtered.length === 0) {
      listEl.innerHTML = `
        <div style="text-align:center; padding:26px 14px; color:var(--cocoa-muted); background:var(--bg-cream); border-radius:12px; border:1.5px dashed var(--border-warm);">
          <p style="font-weight:800; font-size:0.95rem;">目前尚無符合條件的學生繳交紀錄</p>
          <p style="font-size:0.8rem; margin-top:4px;">全班學生在各自手機 Part 3 點選「提交成果給老師」或「生成認證報告」後，資料會即時出現在這裡！</p>
        </div>
      `;
    } else {
      for (const item of filtered) {
        const card = document.createElement('div');
        card.className = 'sub-card';
        const progIcon = item.program === '營建學程' ? '🏗️' : '🍰';
        const compBadge = item.compliant
          ? '<span class="pill-tag safe">✓ 裝箱合規</span>'
          : '<span class="pill-tag danger">⚠️ 尺寸超界</span>';
        const diff = item.finalScore - item.originalScore;
        const diffStr = diff > 0 ? ` (+${diff})` : '';

        card.innerHTML = `
          <div class="sub-card-top">
            <div>
              <strong style="font-size:0.96rem;">${progIcon} ${item.teamName}</strong>
              <span style="font-size:0.8rem; color:var(--cocoa-muted); margin-left:6px;">${item.program}・${item.studentName}（${item.studentId}）</span>
            </div>
            <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
              ${compBadge}
              <span class="pill-tag warm">評級 ${item.grade}・${item.finalScore} 分${diffStr}</span>
              <button class="btn btn-secondary btn-sm del-sub-btn" type="button" title="刪除此筆紀錄">✕</button>
            </div>
          </div>
          <div class="sub-card-body">
            <div style="font-size:0.8rem; color:var(--cocoa-ink); line-height:1.6;">
              <div><strong>作品：</strong>${item.title}（${item.orientation}｜${item.dimsText}）</div>
              <div><strong>磚塊備料：</strong><strong style="color:var(--ginger-dark);">${item.totalBricksWithBuffer} 塊</strong>（淨需 ${item.netBricks}：主牆 ${item.wallBricks}＋山形 ${item.gableBricks}＋補強 ${item.reinforceBricks}｜糖霜 ${item.icingGrams}g）</div>
              <div><strong>振動實測：</strong>${item.testSummary}｜<span style="color:var(--cocoa-muted);">提交：${item.submittedAt}</span></div>
              <div class="sub-grade-row">
                <input class="input-text sub-grade-input" style="margin-top:0; padding:6px 8px; font-size:0.82rem;" type="text" placeholder="評分" value="${item.teacherGrade || ''}" />
                <input class="input-text sub-note-input" style="margin-top:0; padding:6px 8px; font-size:0.82rem;" type="text" placeholder="輸入老師評語或備註..." value="${item.teacherNote || ''}" />
                <button class="btn btn-blueprint btn-sm save-fb-btn" type="button">儲存</button>
              </div>
            </div>
            <div style="display:flex; flex-direction:column; gap:8px;">
              <div class="sub-thumbs">
                ${item.reportCardThumb ? `<img src="${item.reportCardThumb}" alt="認證報告" title="點選查看完整抗震認證報告" class="open-report-thumb" style="cursor:pointer; border-color:var(--ginger-main);" />` : ''}
                ${item.groupPhotoThumb ? `<img src="${item.groupPhotoThumb}" alt="組別合照" title="組別即時合照" />` : ''}
                ${item.modelThumb ? `<img src="${item.modelThumb}" alt="3D模型" title="3D結構截圖" />` : ''}
              </div>
              ${item.hasReportCard ? `
                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                  <button class="btn btn-primary btn-sm view-report-btn" type="button">📄 查看認證報告</button>
                  <button class="btn btn-secondary btn-sm dl-report-btn" type="button">⬇️ 下載報告</button>
                </div>
              ` : `<span style="font-size:0.72rem; color:var(--cocoa-muted);">（示範資料無附圖報告）</span>`}
            </div>
          </div>
        `;

        const openTeamReport = async (downloadOnly = false) => {
          showToast('正在載入該組完整抗震認證報告...', 1400);
          const fullUrl = (await loadReportImageById(item.id)) || item.reportCardThumb;
          if (!fullUrl) {
            showToast('找不到該組的認證報告圖檔');
            return;
          }
          const tag = buildFileTag(item);
          if (downloadOnly) {
            const ext = fullUrl.startsWith('data:image/jpeg') ? 'jpg' : 'png';
            const a = document.createElement('a');
            a.href = fullUrl;
            a.download = `三分力學七分甜_${tag}_抗震報告.${ext}`;
            a.click();
            showToast(`⬇️ 已下載「${item.teamName}」的抗震認證報告！`);
            return;
          }
          state.latestReportDataUrl = fullUrl;
          state.latestReportFileTag = tag;
          $('reportPreviewImg').src = fullUrl;
          $('reportModal').classList.add('open');
        };

        card.querySelector('.view-report-btn')?.addEventListener('click', () => openTeamReport(false));
        card.querySelector('.open-report-thumb')?.addEventListener('click', () => openTeamReport(false));
        card.querySelector('.dl-report-btn')?.addEventListener('click', () => openTeamReport(true));

        card.querySelector('.save-fb-btn').addEventListener('click', async () => {
          await updateSubmissionFeedback(item.id, {
            teacherGrade: card.querySelector('.sub-grade-input').value,
            teacherNote: card.querySelector('.sub-note-input').value
          });
          showToast(`已雲端儲存「${item.teamName}」的教師評分與評語！`);
        });
        card.querySelector('.del-sub-btn').addEventListener('click', async () => {
          await deleteSubmission(item.id);
          await renderAdminDashboard();
          showToast('已刪除該筆繳交紀錄');
        });
        listEl.appendChild(card);
      }
    }

    if (!fromPoll) {
      const cfg = getCourseConfig();
      $('cfgBoardWidth').value = cfg.boardWidth;
      $('cfgBoardDepth').value = cfg.boardDepth;
      $('cfgMaxHeight').value = cfg.maxHeight;
      $('cfgClampMargin').value = cfg.clampMarginX;
      $('cfgBufferPct').value = cfg.bufferPercent;
      $('cfgRequireStudent').checked = cfg.requireStudentInfo;
      $('cfgWebhookUrl').value = cfg.webhookUrl;
      $('gasCodeSnippet').textContent = GOOGLE_SHEET_SCRIPT_SAMPLE;

      // 同步讀取雲端共用多模態 AI 引擎狀態
      const aiCfg = await fetchAdminAiConfig();
      const aiBadge = $('adminAiStatusBadge');
      const aiDesc = $('adminAiStatusDesc');
      if (aiBadge && aiDesc) {
        if (aiCfg.offline) {
          aiBadge.className = 'pill-tag warm';
          aiBadge.textContent = '💻 本機預覽（上線 Netlify 後自動啟用雲端 AI）';
        } else if (aiCfg.hasTeacherKey) {
          aiBadge.className = 'pill-tag safe';
          aiBadge.textContent = `✓ 老師雲端金鑰已就緒 (${aiCfg.keyHint})`;
          aiDesc.textContent = `目前全班手機皆透過老師雲端儲存的金鑰呼叫 ${aiCfg.model}（金鑰安全保存在 Netlify 伺服器端，學生端完全不可見）。`;
        } else if (aiCfg.hasGateway) {
          aiBadge.className = 'pill-tag safe';
          aiBadge.textContent = `✓ Netlify AI Gateway 免設定自動就緒`;
          aiDesc.textContent = `目前全班手機已自動接通 Netlify AI Gateway (${aiCfg.model})，老師不需填金鑰也能直接享有任意造型多量體 3D AI 拆解！`;
        } else {
          aiBadge.className = 'pill-tag warn';
          aiBadge.textContent = '⚠️ 尚未設定雲端金鑰';
          aiDesc.textContent = '請在此貼上您的 Google AI Studio 免費 Gemini API Key（或開啟 Netlify AI Gateway），設定一次後全班手機即可免 Key 使用！';
        }
        if (aiCfg.model && $('adminCloudGeminiModel')) {
          $('adminCloudGeminiModel').value = aiCfg.model;
        }
      }
    }
  };

  const startAdminPolling = () => {
    clearInterval(adminPollTimer);
    adminPollTimer = setInterval(() => {
      if ($('adminDashboardModal').classList.contains('open') && adminSessionAuthed) {
        renderAdminDashboard({ fromPoll: true });
      }
    }, 10000);
  };

  const stopAdminPolling = () => {
    clearInterval(adminPollTimer);
    adminPollTimer = null;
  };

  const openAdminDashboard = async () => {
    $('adminLoginModal').classList.remove('open');
    $('adminDashboardModal').classList.add('open');
    await renderAdminDashboard();
    startAdminPolling();
  };

  const setAdminTab = (tab) => {
    $('adminTabSubsBtn').classList.toggle('active', tab === 'subs');
    $('adminTabRulesBtn').classList.toggle('active', tab === 'rules');
    $('adminTabSecBtn').classList.toggle('active', tab === 'sec');
    $('adminPanelSubs').style.display = tab === 'subs' ? 'block' : 'none';
    $('adminPanelRules').style.display = tab === 'rules' ? 'block' : 'none';
    $('adminPanelSec').style.display = tab === 'sec' ? 'block' : 'none';
  };

  $('openAdminBtn').addEventListener('click', () => {
    if (adminSessionAuthed) {
      openAdminDashboard();
      return;
    }
    $('adminPasswordInput').value = '';
    $('adminLoginError').style.display = 'none';
    $('adminLoginModal').classList.add('open');
    setTimeout(() => $('adminPasswordInput').focus(), 80);
  });

  const handleAdminLogin = async () => {
    $('adminLoginSubmitBtn').disabled = true;
    const ok = await verifyAdminPassword($('adminPasswordInput').value);
    $('adminLoginSubmitBtn').disabled = false;
    if (ok) {
      adminSessionAuthed = true;
      $('adminLoginError').style.display = 'none';
      await openAdminDashboard();
      showToast(isCloudEnabled() ? '☁️ 已連線老師雲端後台管理系統！' : '🔓 歡迎進入老師後台管理系統！');
    } else {
      $('adminLoginError').style.display = 'block';
      $('adminPasswordInput').select();
    }
  };

  $('adminLoginSubmitBtn').addEventListener('click', handleAdminLogin);
  $('adminPasswordInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleAdminLogin();
  });
  $('closeAdminLoginBtn').addEventListener('click', () => $('adminLoginModal').classList.remove('open'));
  $('cancelAdminLoginBtn').addEventListener('click', () => $('adminLoginModal').classList.remove('open'));

  $('adminRefreshBtn').addEventListener('click', async () => {
    await renderAdminDashboard();
    showToast('🔄 已同步最新各組繳交資料！');
  });

  $('closeAdminDashBtn').addEventListener('click', () => {
    stopAdminPolling();
    $('adminDashboardModal').classList.remove('open');
  });
  $('adminLogoutBtn').addEventListener('click', () => {
    stopAdminPolling();
    adminSessionAuthed = false;
    clearActiveAdminSession();
    $('adminDashboardModal').classList.remove('open');
    showToast('已登出老師後台');
  });

  $('adminTabSubsBtn').addEventListener('click', () => setAdminTab('subs'));
  $('adminTabRulesBtn').addEventListener('click', () => setAdminTab('rules'));
  $('adminTabSecBtn').addEventListener('click', () => setAdminTab('sec'));

  $('adminFilterProgram').addEventListener('change', () => renderAdminDashboard());
  $('adminSortBy').addEventListener('change', () => renderAdminDashboard());
  $('adminSeedDemoBtn').addEventListener('click', async () => {
    await seedDemoSubmissions();
    await renderAdminDashboard();
    showToast('✨ 已載入 3 組跨域示範資料！');
  });
  $('adminExportCsvBtn').addEventListener('click', () => {
    if (latestAdminSubmissions.length === 0) {
      showToast('目前尚無繳交資料可匯出');
      return;
    }
    exportSubmissionsCsv(latestAdminSubmissions);
    showToast('⬇️ 已匯出 Excel 相容 CSV 全班成績與備料總表！');
  });
  $('adminClearAllBtn').addEventListener('click', async () => {
    if (!window.confirm('確定要清空老師後台的所有繳交紀錄（包含雲端資料）嗎？此動作無法復原。')) return;
    await clearAllSubmissions();
    await renderAdminDashboard();
    showToast('已清空所有繳交紀錄');
  });

  $('saveCourseCfgBtn').addEventListener('click', async () => {
    await saveCourseConfig({
      boardWidth: $('cfgBoardWidth').value,
      boardDepth: $('cfgBoardDepth').value,
      maxHeight: $('cfgMaxHeight').value,
      clampMarginX: $('cfgClampMargin').value,
      bufferPercent: $('cfgBufferPct').value,
      requireStudentInfo: $('cfgRequireStudent').checked,
      webhookUrl: $('cfgWebhookUrl').value
    });
    recomputeAndRender();
    await renderAdminDashboard();
    showToast('💾 課程規範已同步儲存並立即套用！');
  });

  $('saveCloudAiBtn')?.addEventListener('click', async () => {
    const keyVal = $('adminCloudGeminiKey').value.trim();
    const modelVal = $('adminCloudGeminiModel').value;
    const res = await saveAdminAiConfig({ apiKey: keyVal, model: modelVal, clearKey: false });
    if (!res.ok) {
      showToast(`❌ ${res.error || '儲存失敗'}`, 3600);
      return;
    }
    $('adminCloudGeminiKey').value = '';
    refreshAiBadge();
    await renderAdminDashboard();
    showToast('🤖 全班雲端多模態 AI 設定已更新！學生手機即刻免 Key 生效！', 3600);
  });

  $('clearCloudAiKeyBtn')?.addEventListener('click', async () => {
    const modelVal = $('adminCloudGeminiModel').value;
    const res = await saveAdminAiConfig({ model: modelVal, clearKey: true });
    if (!res.ok) {
      showToast(`❌ ${res.error || '清除失敗'}`, 3600);
      return;
    }
    $('adminCloudGeminiKey').value = '';
    refreshAiBadge();
    await renderAdminDashboard();
    showToast('↺ 已清除老師自訂金鑰（將自動改用 Netlify AI Gateway）');
  });

  $('copyStudentShareUrlBtn').addEventListener('click', async () => {
    const webhook = $('cfgWebhookUrl').value.trim();
    const base = `${window.location.origin}${window.location.pathname}`;
    const shareUrl = webhook ? `${base}?webhook=${encodeURIComponent(webhook)}` : base;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('🔗 已複製學生專屬連結！');
    } catch {
      window.prompt('請複製以下學生專屬連結：', shareUrl);
    }
  });

  $('resetCourseCfgBtn').addEventListener('click', async () => {
    await resetCourseConfig();
    recomputeAndRender();
    await renderAdminDashboard();
    showToast('↺ 已恢復預設規範（19.5×19.5×30 cm・左右 3cm 夾具・10% 損耗）');
  });

  $('changeAdminPassBtn').addEventListener('click', async () => {
    const p1 = $('newAdminPassInput').value.trim();
    const p2 = $('confirmAdminPassInput').value.trim();
    if (p1 !== p2) {
      showToast('❌ 兩次輸入的新密碼不一致！');
      return;
    }
    const res = await updateAdminPassword(p1);
    if (!res.ok) {
      showToast(`❌ ${res.message}`);
      return;
    }
    $('newAdminPassInput').value = '';
    $('confirmAdminPassInput').value = '';
    showToast('🔑 老師後台密碼已雲端更新成功！');
  });

  $('resetAdminPassBtn').addEventListener('click', async () => {
    await resetAdminPassword();
    showToast('↺ 已將老師後台密碼重設回 teacher888');
  });

  $('closeReportModalBtn').addEventListener('click', () => $('reportModal').classList.remove('open'));
  $('downloadReportBtn').addEventListener('click', () => {
    if (!state.latestReportDataUrl) return;
    const tag = state.latestReportFileTag || buildFileTag(state.studentInfo);
    const ext = state.latestReportDataUrl.startsWith('data:image/jpeg') ? 'jpg' : 'png';
    const a = document.createElement('a');
    a.href = state.latestReportDataUrl;
    a.download = `三分力學七分甜_${tag}_抗震報告.${ext}`;
    a.click();
    showToast('報告圖卡已開始下載！');
  });
  $('printReportBtn').addEventListener('click', () => {
    if (!state.latestReportDataUrl) return;
    const win = window.open('', '_blank');
    if (win) {
      win.document.write(`<html><head><title>三分力學七分甜報告列印</title></head><body style="margin:0;text-align:center;"><img src="${state.latestReportDataUrl}" style="max-width:100%;height:auto;" onload="window.print()" /></body></html>`);
      win.document.close();
    }
  });
}

async function bootstrap() {
  refreshAiBadge();
  syncStudentInfoUI();
  bindEvents();
  drawSeismograph(0);

  const firstPreset = SAMPLE_PRESETS[0];
  const tempCanvas = document.createElement('canvas');
  const dataUrl = renderSampleSketchToCanvas(firstPreset.id, tempCanvas);
  processImageDataUrl(dataUrl, firstPreset);

  // 背景偵測並同步 Netlify 雲端設定與多模態 AI 狀態
  const hasCloud = await initCloudConnection();
  refreshAiBadge();
  if (hasCloud) {
    recomputeAndRender();
  }
}

bootstrap();
