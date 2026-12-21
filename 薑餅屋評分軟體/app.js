(() => {
  "use strict";

  const STORAGE_KEY = "gingerbread_contest_v2";
  const FIREBASE_URL_STORAGE_KEY = "gingerbread_firebase_db_url";
  const GEMINI_KEY_STORAGE_KEY = "gingerbread_gemini_api_key";
  // Firebase 公開專案設定（驗證與權限由 Google Firebase Authentication 與伺服器端 Security Rules 強制控管，前端不含任何教師密碼）
  const FIREBASE_DB_URL = "https://gingerbread-contest-2026-default-rtdb.asia-southeast1.firebasedatabase.app";
  const FIREBASE_WEB_API_KEY = "AIzaSyCvsw9bavgsMWjo_j-tGCjamJmdQrQPTL4";
  const TEACHER_AUTH_EMAIL = "teacher@gingerbread.contest";
  const DEFAULT_TEAMS = [
    "汪汪隊力大工（營建）",
    "老大教（營建）",
    "薑竟文說不會倒（營建）",
    "薑介石(營建）",
    "震麼薑單（營建）",
    "廖會贏天崩開局穿越整頓南大附中薑餅屋（營建）",
    "你震你的我穩我的（餐飲）",
    "薑來會更好（餐飲）",
    "triangle boy 愛吃烏梅汁風味薑餅屋爆哭爆氣 愛吃育政大肉丸（ 餐飲）",
    "回到高中，我打造了抗震安全屋，拯救了全班（餐飲）",
    "全場最高分(餐飲)",
  ];
  const TEAM_COUNT = DEFAULT_TEAMS.length;

  const WEIGHTS = {
    student: 0.2,
    ai: 0.2,
    teacher: 0.6,
  };

  // 共用美感評分項目（滿分 100 分）
  const CRITERIA = [
    {
      id: "difficulty",
      name: "外觀難易度與結構精細度",
      desc: "建築層次感、屋頂與牆面結構複雜度、糖霜擠花與裝飾細節",
      max: 25,
      defaultVal: 20,
    },
    {
      id: "color",
      name: "色彩美感與搭配",
      desc: "配色和諧度、節慶色彩點綴、糖果與糖霜的視覺對比",
      max: 25,
      defaultVal: 20,
    },
    {
      id: "overall",
      name: "整體造型與構圖平衡",
      desc: "比例協調性、對稱或視覺重心穩定度、整體第一眼美感",
      max: 25,
      defaultVal: 20,
    },
    {
      id: "creativity",
      name: "創意表現與主題契合",
      desc: "造型巧思、故事氛圍營造與薑餅屋美感主題完整度",
      max: 25,
      defaultVal: 20,
    },
  ];

  // 學生互評精簡 2 項（合計 100 分，手機快速評分、維持專注度）
  const STUDENT_CRITERIA = [
    {
      id: "appearance",
      name: "外觀美感與精緻度",
      desc: "整體吸睛程度、配色協調與裝飾細節",
      max: 50,
      defaultVal: 40,
      presets: [
        { label: "普通 30", val: 30 },
        { label: "不錯 38", val: 38 },
        { label: "很棒 44", val: 44 },
        { label: "超讚 50", val: 50 },
      ],
    },
    {
      id: "creativity",
      name: "創意特色與喜愛度",
      desc: "造型巧思、主題趣味性與你想投給這組的程度",
      max: 50,
      defaultVal: 40,
      presets: [
        { label: "普通 30", val: 30 },
        { label: "不錯 38", val: 38 },
        { label: "很棒 44", val: 44 },
        { label: "超讚 50", val: 50 },
      ],
    },
  ];

  // ==================== State ====================
  function createDefaultState() {
    const teams = DEFAULT_TEAMS.map((name, idx) => ({
      id: idx + 1,
      name,
    }));
    return {
      teams,
      // studentScores[fromTeamId][targetTeamId] = { scores: {...}, total, comment, updatedAt }
      studentScores: {},
      // aiScores[teamId] = { scores: {...}, total, comment, mode, thumbnail, updatedAt }
      aiScores: {},
      // teacherScores[teacherName][teamId] = { scores: {...}, total, comment, updatedAt }
      teacherScores: {},
      // seismicScores[teamId] = { intensity, height, comment, updatedAt }
      seismicScores: {},
    };
  }

  const SEISMIC_TEACHER_BUCKET = "__SEISMIC__";

  let state = loadState();
  let activeTeacher = null;
  let isBackendUnlocked = false;
  let isAiUnlocked = false;
  let isSeismicUnlocked = false;
  let rankingMode = "aesthetic"; // "aesthetic" | "combined" | "seismic"
  let teacherTeamCodes = {};
  let verifiedStudentTeamId = 0;
  let verifiedStudentTeamCode = "";
  let pendingAiResult = null;
  let currentAiImageDataUrl = null;
  let isLiveBackend = false;
  let serverVersion = 0;
  let lastFirebaseHash = "";
  const syncChannel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("gingerbread_sync") : null;

  function sanitizeFirebaseUrl(raw) {
    const trimmed = String(raw || "").trim().replace(/\/+$/, "");
    if (!trimmed) return "";
    if (!/^https:\/\/[a-z0-9.-]+(firebaseio\.com|firebasedatabase\.app)$/i.test(trimmed)) {
      return "";
    }
    return trimmed;
  }

  function resolveFirebaseUrl() {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromParam = sanitizeFirebaseUrl(params.get("fb"));
      if (fromParam) {
        localStorage.setItem(FIREBASE_URL_STORAGE_KEY, fromParam);
        return fromParam;
      }
    } catch {}
    const fromConst = sanitizeFirebaseUrl(FIREBASE_DB_URL);
    if (fromConst) return fromConst;
    try {
      return sanitizeFirebaseUrl(localStorage.getItem(FIREBASE_URL_STORAGE_KEY));
    } catch {
      return "";
    }
  }

  let activeFirebaseUrl = resolveFirebaseUrl();

  // ==================== Firebase Authentication（伺服器端驗證） ====================
  let anonSession = null;    // { idToken, refreshToken, expiresAt }
  let teacherSession = null; // { idToken, refreshToken, expiresAt }

  function isTeacherAuthenticated() {
    return Boolean(teacherSession && teacherSession.idToken);
  }

  async function refreshFirebaseSession(session) {
    if (!session || !session.refreshToken) return null;
    const res = await fetch(
      `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(FIREBASE_WEB_API_KEY)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(session.refreshToken)}`,
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    session.idToken = data.id_token;
    session.refreshToken = data.refresh_token || session.refreshToken;
    session.expiresAt = Date.now() + Math.max(60, Number(data.expires_in) - 120) * 1000;
    return session.idToken;
  }

  async function ensureAnonToken() {
    if (anonSession && anonSession.idToken) {
      if (Date.now() < anonSession.expiresAt) return anonSession.idToken;
      const refreshed = await refreshFirebaseSession(anonSession);
      if (refreshed) return refreshed;
    }
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(FIREBASE_WEB_API_KEY)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ returnSecureToken: true }),
      }
    );
    if (!res.ok) throw new Error(`匿名驗證失敗 (${res.status})`);
    const data = await res.json();
    anonSession = {
      idToken: data.idToken,
      refreshToken: data.refreshToken,
      expiresAt: Date.now() + Math.max(60, Number(data.expiresIn) - 120) * 1000,
    };
    return anonSession.idToken;
  }

  async function signInTeacherWithFirebase(password) {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(FIREBASE_WEB_API_KEY)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: TEACHER_AUTH_EMAIL,
          password: String(password || ""),
          returnSecureToken: true,
        }),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.idToken) {
      throw new Error("密碼錯誤，請確認教師密碼。");
    }
    teacherSession = {
      idToken: data.idToken,
      refreshToken: data.refreshToken,
      expiresAt: Date.now() + Math.max(60, Number(data.expiresIn) - 120) * 1000,
    };
    return teacherSession.idToken;
  }

  async function getFirebaseToken(requireTeacher = false) {
    if (teacherSession && teacherSession.idToken) {
      if (Date.now() < teacherSession.expiresAt) return teacherSession.idToken;
      const refreshed = await refreshFirebaseSession(teacherSession);
      if (refreshed) return refreshed;
      teacherSession = null;
    }
    if (requireTeacher) {
      throw new Error("需要教師身分驗證，請先輸入教師密碼登入。");
    }
    return ensureAnonToken();
  }

  function signOutTeacherSession() {
    teacherSession = null;
  }

  function encodeFbKey(str) {
    return encodeURIComponent(String(str)).replace(/\./g, "%2E");
  }

  function decodeFbKey(str) {
    try {
      return decodeURIComponent(String(str));
    } catch {
      return String(str);
    }
  }

  // 資料安全型別轉型與 XSS 防護
  function safeNum(v, fallback = 0) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function safeScore(v) {
    return Math.max(0, Math.min(100, safeNum(v, 0)));
  }

  function safeCriterion(v) {
    return Math.max(0, Math.min(25, safeNum(v, 0)));
  }

  function safeImageDataUrl(v) {
    const str = String(v || "").trim();
    if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(str)) {
      return str;
    }
    return "";
  }

  function sanitizeScoreRecord(rec) {
    if (!rec || typeof rec !== "object") return null;
    const rawScores = rec.scores && typeof rec.scores === "object" ? rec.scores : {};
    const scores = {
      difficulty: safeCriterion(rawScores.difficulty),
      color: safeCriterion(rawScores.color),
      overall: safeCriterion(rawScores.overall),
      creativity: safeCriterion(rawScores.creativity),
    };
    return {
      scores,
      total: safeScore(rec.total),
      comment: typeof rec.comment === "string" ? rec.comment : "",
      mode: typeof rec.mode === "string" ? rec.mode : "",
      thumbnail: safeImageDataUrl(rec.thumbnail),
      updatedAt: typeof rec.updatedAt === "string" ? rec.updatedAt : "",
    };
  }

  // Firebase 對純數字鍵可能會回傳陣列（含 null），此函式統一轉回一般物件並做安全淨化
  function normalizeMap(raw, decodeKeys = false, sanitizeRecords = false) {
    const out = {};
    if (!raw || typeof raw !== "object") return out;
    const assignEntry = (k, v) => {
      if (v === null || v === undefined) return;
      const val = sanitizeRecords ? sanitizeScoreRecord(v) : v;
      if (val !== null) out[decodeKeys ? decodeFbKey(k) : k] = val;
    };
    if (Array.isArray(raw)) {
      raw.forEach((val, idx) => assignEntry(String(idx), val));
    } else {
      Object.entries(raw).forEach(([k, v]) => assignEntry(k, v));
    }
    return out;
  }

  function normalizeNestedMap(raw, decodeOuter = false) {
    const outer = normalizeMap(raw, decodeOuter, false);
    const out = {};
    Object.entries(outer).forEach(([k, v]) => {
      out[k] = normalizeMap(v, false, true);
    });
    return out;
  }

  function updateSyncPill(live, timeText) {
    const pill = document.getElementById("sync-status-pill");
    if (!pill) return;
    if (live) {
      pill.className = "sync-pill live";
      const label = activeFirebaseUrl
        ? (isTeacherAuthenticated() ? "Firebase 安全連線（教師）" : "Firebase 安全連線")
        : "即時同步";
      pill.textContent = timeText ? `🟢 ${label} (${timeText})` : `🟢 ${label}中`;
    } else {
      pill.className = "sync-pill offline";
      pill.textContent = "🟡 本機離線模式";
    }
  }

  const SEISMIC_WEIGHT_INTENSITY = 0.7;
  const SEISMIC_WEIGHT_HEIGHT = 0.3;

  function sanitizeSeismicRecord(raw) {
    if (!raw || typeof raw !== "object") return null;
    const src = raw.seismic && typeof raw.seismic === "object" ? raw.seismic : raw;
    const intensity = Math.max(0, Math.min(1000, safeNum(src.intensity, 0)));
    const height = Math.max(0, Math.min(200, safeNum(src.height, 0)));
    return {
      intensity,
      height,
      comment: typeof raw.comment === "string" ? raw.comment : "",
      updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
    };
  }

  function splitTeacherAndSeismic(rawTeacherScores) {
    const outer = normalizeMap(rawTeacherScores, true, false);
    const teacherScores = {};
    const seismicScores = {};
    Object.entries(outer).forEach(([k, v]) => {
      if (k === SEISMIC_TEACHER_BUCKET) {
        const sMap = normalizeMap(v, false, false);
        Object.entries(sMap).forEach(([tid, rec]) => {
          const clean = sanitizeSeismicRecord(rec);
          if (clean) seismicScores[tid] = clean;
        });
      } else {
        teacherScores[k] = normalizeMap(v, false, true);
      }
    });
    return { teacherScores, seismicScores };
  }

  function applyRemoteState(nextState, nextVersion, updatedAt) {
    if (!nextState) return;
    state = {
      teams: Array.isArray(nextState.teams) && nextState.teams.length === TEAM_COUNT ? nextState.teams : state.teams,
      studentScores: nextState.studentScores || {},
      aiScores: nextState.aiScores || {},
      teacherScores: nextState.teacherScores || {},
      seismicScores: nextState.seismicScores || {},
    };
    if (typeof nextVersion === "number") serverVersion = nextVersion;
    try {
      // 僅在教師已驗證或本機模式快取完整成績；學生端不快取他組總成績
      if (isTeacherAuthenticated() || !activeFirebaseUrl) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      }
    } catch {}
    const tStr = updatedAt ? new Date(updatedAt).toLocaleTimeString("zh-TW", { hour12: false }) : "";
    updateSyncPill(isLiveBackend, tStr);

    // 重新整理各頁籤顯示（不打斷使用者目前選擇的下拉選單）
    populateStudentOwnTeams();
    populateStudentTargetTeams(studentOwnSelect.value);
    populateAiTeams();
    renderAiOverview();
    populateTeacherTeams();
    renderTeacherHistory();
    populateSeismicTeams();
    renderSeismicOverview();
    renderResults();
  }

  async function firebaseRequest(subPath, method = "GET", value = undefined, requireTeacher = false) {
    const token = await getFirebaseToken(requireTeacher);
    const sep = subPath.includes("?") ? "&" : "?";
    const url = `${activeFirebaseUrl}/contest/${subPath}${sep}auth=${encodeURIComponent(token)}`;
    const opts = { method, cache: "no-store" };
    if (value !== undefined) {
      opts.headers = { "Content-Type": "application/json" };
      opts.body = JSON.stringify(value);
    }
    const res = await fetch(url, opts);
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw new Error("權限不足或驗證已逾時，請重新登入教師密碼");
      }
      throw new Error(`Firebase 請求失敗 (${res.status})`);
    }
    return res.json();
  }

  async function firebasePut(subPath, value, requireTeacher = false) {
    return firebaseRequest(`${subPath}.json`, "PUT", value, requireTeacher);
  }

  async function firebaseDelete(subPath, requireTeacher = true) {
    return firebaseRequest(`${subPath}.json`, "DELETE", undefined, requireTeacher);
  }

  async function firebaseFetchState() {
    const base = createDefaultState();

    // 1. 教師已通過伺服器端 Firebase Auth 驗證：讀取完整競賽狀態
    if (isTeacherAuthenticated()) {
      const raw = await firebaseRequest(`.json?t=${Date.now()}`, "GET", undefined, true);
      if (!raw) {
        return { state: base, updatedAt: new Date().toISOString() };
      }
      const teamsArr = Array.isArray(raw.teams) && raw.teams.length === TEAM_COUNT
        ? raw.teams.map((t, i) => ({ id: safeNum(t?.id, i + 1), name: String(t?.name || base.teams[i].name) }))
        : base.teams;
      const { teacherScores, seismicScores } = splitTeacherAndSeismic(raw.teacherScores);
      return {
        state: {
          teams: teamsArr,
          studentScores: normalizeNestedMap(raw.studentScores, false),
          aiScores: normalizeMap(raw.aiScores, false, true),
          teacherScores,
          seismicScores,
        },
        updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : new Date().toISOString(),
      };
    }

    // 2. 學生／未驗證教師端：依最小權限原則，僅讀取組別清單與「自己所選組別」的已送出紀錄（完全無法窺探總成績或他人分數）
    const token = await getFirebaseToken(false);
    const teamsRes = await fetch(`${activeFirebaseUrl}/contest/teams.json?t=${Date.now()}`, { cache: "no-store" });
    if (!teamsRes.ok) throw new Error(`Firebase 讀取組別失敗 (${teamsRes.status})`);
    const rawTeams = await teamsRes.json();
    const teamsArr = Array.isArray(rawTeams) && rawTeams.length === TEAM_COUNT
      ? rawTeams.map((t, i) => ({ id: safeNum(t?.id, i + 1), name: String(t?.name || base.teams[i].name) }))
      : base.teams;

    const studentScores = {};
    const ownId = studentOwnSelect ? studentOwnSelect.value : "";
    if (ownId) {
      const ownRes = await fetch(
        `${activeFirebaseUrl}/contest/studentScores/${encodeURIComponent(ownId)}.json?auth=${encodeURIComponent(token)}&t=${Date.now()}`,
        { cache: "no-store" }
      );
      if (ownRes.ok) {
        const ownRaw = await ownRes.json();
        studentScores[ownId] = normalizeMap(ownRaw, false, true);
      }
    }

    return {
      state: {
        teams: teamsArr,
        studentScores,
        aiScores: {},
        teacherScores: {},
        seismicScores: {},
      },
      updatedAt: new Date().toISOString(),
    };
  }

  async function apiPost(endpoint, payload) {
    if (activeFirebaseUrl) {
      const now = new Date().toISOString();
      if (endpoint === "/api/score/student") {
        await firebasePut(`studentScores/${payload.fromTeamId}/${payload.targetTeamId}`, payload.record, false);
        await firebasePut("updatedAt", now, false);
      } else if (endpoint === "/api/score/ai") {
        await firebasePut(`aiScores/${payload.teamId}`, payload.record, true);
        await firebasePut("updatedAt", now, true);
      } else if (endpoint === "/api/score/teacher") {
        await firebasePut(`teacherScores/${encodeFbKey(payload.teacherName)}/${payload.teamId}`, payload.record, true);
        await firebasePut("updatedAt", now, true);
      } else if (endpoint === "/api/score/seismic") {
        // 存於伺服器端僅限教師讀寫的 __SEISMIC__ 專用分區，完全受 Firebase Rules 保護
        const wrapped = wrapSeismicRecordForFirebase(payload.record, now);
        await firebasePut(`teacherScores/${SEISMIC_TEACHER_BUCKET}/${payload.teamId}`, wrapped, true);
        await firebasePut("updatedAt", now, true);
      } else if (endpoint === "/api/teams") {
        await firebasePut("teams", payload.teams, true);
        await firebasePut("updatedAt", now, true);
      } else if (endpoint === "/api/import") {
        const current = (await firebaseFetchState()).state;
        if (payload.studentScores) {
          Object.entries(payload.studentScores).forEach(([fId, targets]) => {
            if (!current.studentScores[fId]) current.studentScores[fId] = {};
            Object.assign(current.studentScores[fId], normalizeMap(targets, false, true));
          });
          await firebasePut("studentScores", current.studentScores, true);
        }
        if (payload.aiScores) {
          Object.assign(current.aiScores, normalizeMap(payload.aiScores, false, true));
          await firebasePut("aiScores", current.aiScores, true);
        }
        if (payload.teacherScores || payload.seismicScores) {
          const encodedMap = {};
          Object.entries(current.teacherScores).forEach(([tName, targets]) => {
            encodedMap[encodeFbKey(tName)] = targets;
          });
          if (payload.teacherScores) {
            Object.entries(payload.teacherScores).forEach(([tName, targets]) => {
              if (tName === SEISMIC_TEACHER_BUCKET) return;
              const k = encodeFbKey(tName);
              if (!encodedMap[k]) encodedMap[k] = {};
              Object.assign(encodedMap[k], normalizeMap(targets, false, true));
            });
          }
          // 保留既有抗震紀錄並合併匯入的 seismicScores
          const mergedSeismic = { ...(current.seismicScores || {}) };
          if (payload.seismicScores) {
            Object.entries(payload.seismicScores).forEach(([tid, rec]) => {
              const clean = sanitizeSeismicRecord(rec);
              if (clean) mergedSeismic[tid] = clean;
            });
          }
          if (Object.keys(mergedSeismic).length > 0) {
            encodedMap[SEISMIC_TEACHER_BUCKET] = {};
            Object.entries(mergedSeismic).forEach(([tid, rec]) => {
              encodedMap[SEISMIC_TEACHER_BUCKET][tid] = wrapSeismicRecordForFirebase(rec, now);
            });
          }
          await firebasePut("teacherScores", encodedMap, true);
        }
        await firebasePut("updatedAt", now, true);
      } else if (endpoint === "/api/reset") {
        // 根節點已鎖死禁止刪除，僅由驗證後的教師逐一清空三個成績子節點
        await firebaseDelete("studentScores", true);
        await firebaseDelete("aiScores", true);
        await firebaseDelete("teacherScores", true);
        await firebasePut("updatedAt", now, true);
      }
      const fresh = await firebaseFetchState();
      isLiveBackend = true;
      lastFirebaseHash = JSON.stringify(fresh.state);
      applyRemoteState(fresh.state, serverVersion + 1, fresh.updatedAt);
      return { ok: true, state: fresh.state, updatedAt: fresh.updatedAt };
    }

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    isLiveBackend = true;
    applyRemoteState(data.state, data.version, data.updatedAt);
    return data;
  }

  async function pollServerState(forceRefresh = false) {
    if (activeFirebaseUrl) {
      try {
        const fresh = await firebaseFetchState();
        const hash = JSON.stringify(fresh.state);
        const wasOffline = !isLiveBackend;
        isLiveBackend = true;
        if (forceRefresh || wasOffline || hash !== lastFirebaseHash) {
          lastFirebaseHash = hash;
          applyRemoteState(fresh.state, serverVersion + 1, fresh.updatedAt);
        } else {
          updateSyncPill(true);
        }
      } catch {
        if (isLiveBackend) {
          isLiveBackend = false;
          updateSyncPill(false);
        }
      }
      return;
    }

    if (window.location.protocol === "file:") {
      updateSyncPill(false);
      return;
    }
    try {
      const res = await fetch(`/api/state?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) throw new Error("not ok");
      const data = await res.json();
      const wasOffline = !isLiveBackend;
      isLiveBackend = true;
      if (forceRefresh || wasOffline || (typeof data.version === "number" && data.version > serverVersion)) {
        applyRemoteState(data.state, data.version, data.updatedAt);
      } else {
        updateSyncPill(true);
      }
    } catch {
      if (isLiveBackend) {
        isLiveBackend = false;
        updateSyncPill(false);
      }
    }
  }

  if (syncChannel) {
    syncChannel.onmessage = (ev) => {
      if (ev.data && ev.data.type === "STATE_UPDATED" && !isLiveBackend) {
        state = loadState();
        applyRemoteState(state, serverVersion);
      }
    };
  }
  window.addEventListener("storage", (ev) => {
    if (ev.key === STORAGE_KEY && !isLiveBackend) {
      state = loadState();
      applyRemoteState(state, serverVersion);
    }
  });

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw);
      const base = createDefaultState();
        return {
        teams: Array.isArray(parsed.teams) && parsed.teams.length === TEAM_COUNT ? parsed.teams : base.teams,
        studentScores: parsed.studentScores || {},
        aiScores: parsed.aiScores || {},
        teacherScores: parsed.teacherScores || {},
        seismicScores: parsed.seismicScores || {},
      };
    } catch {
      return createDefaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      if (syncChannel) syncChannel.postMessage({ type: "STATE_UPDATED" });
    } catch (err) {
      showToast("儲存空間已滿，建議先匯出備份並清除部分照片", "error");
      console.error(err);
    }
  }

  // ==================== Helpers ====================
  function getTeamName(teamId) {
    const found = state.teams.find((t) => t.id === Number(teamId));
    return found ? found.name : `第 ${teamId} 組`;
  }

  function showToast(message, type = "info") {
    const container = document.getElementById("toast-container");
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3200);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getCriteriaList(prefix) {
    return prefix === "student" ? STUDENT_CRITERIA : CRITERIA;
  }

  function renderCriteriaSliders(containerId, prefix, onChange) {
    const list = getCriteriaList(prefix);
    const container = document.getElementById(containerId);
    container.innerHTML = list
      .map(
        (c) => `
      <div class="criterion-item">
        <div class="criterion-top">
          <span class="criterion-name">${escapeHtml(c.name)}</span>
          <span class="criterion-score"><span id="${prefix}-val-${c.id}">${safeNum(c.defaultVal)}</span> / ${safeNum(c.max)}</span>
        </div>
        <p class="criterion-desc">${escapeHtml(c.desc)}</p>
        <input
          type="range"
          min="0"
          max="${safeNum(c.max)}"
          value="${safeNum(c.defaultVal)}"
          id="${prefix}-input-${c.id}"
          data-criterion="${c.id}"
          class="range-slider"
        />
        ${
          Array.isArray(c.presets)
            ? `<div class="preset-row">${c.presets
                .map(
                  (p) =>
                    `<button type="button" class="preset-btn" data-criterion="${c.id}" data-val="${safeNum(p.val)}">${escapeHtml(p.label)}</button>`
                )
                .join("")}</div>`
            : ""
        }
      </div>
    `
      )
      .join("");

    const syncPresetHighlight = (cid, valNum) => {
      container.querySelectorAll(`.preset-btn[data-criterion="${cid}"]`).forEach((btn) => {
        btn.classList.toggle("active", Number(btn.dataset.val) === valNum);
      });
    };

    container.querySelectorAll(".range-slider").forEach((slider) => {
      slider.addEventListener("input", () => {
        const cid = slider.dataset.criterion;
        document.getElementById(`${prefix}-val-${cid}`).textContent = slider.value;
        syncPresetHighlight(cid, Number(slider.value));
        onChange();
      });
    });

    container.querySelectorAll(".preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cid = btn.dataset.criterion;
        const val = btn.dataset.val;
        const slider = document.getElementById(`${prefix}-input-${cid}`);
        if (slider) {
          slider.value = val;
          document.getElementById(`${prefix}-val-${cid}`).textContent = val;
          syncPresetHighlight(cid, Number(val));
          onChange();
        }
      });
    });
    onChange();
  }

  function readCriteriaValues(prefix) {
    if (prefix === "student") {
      const appearance = Math.max(0, Math.min(50, Number(document.getElementById("student-input-appearance")?.value) || 0));
      const creativityVal = Math.max(0, Math.min(50, Number(document.getElementById("student-input-creativity")?.value) || 0));
      // 精準對應至伺服器驗證之 4 項 0–25 結構，總分完全等於 appearance + creativityVal
      return {
        scores: {
          difficulty: Math.floor(appearance / 2),
          color: Math.ceil(appearance / 2),
          overall: Math.floor(creativityVal / 2),
          creativity: Math.ceil(creativityVal / 2),
        },
        total: appearance + creativityVal,
      };
    }
    const scores = {};
    let total = 0;
    CRITERIA.forEach((c) => {
      const val = Number(document.getElementById(`${prefix}-input-${c.id}`).value) || 0;
      scores[c.id] = val;
      total += val;
    });
    return { scores, total };
  }

  function setCriteriaValues(prefix, scores, onChange) {
    if (prefix === "student") {
      const appVal = scores
        ? Math.max(0, Math.min(50, safeCriterion(scores.difficulty) + safeCriterion(scores.color)))
        : STUDENT_CRITERIA[0].defaultVal;
      const creVal = scores
        ? Math.max(0, Math.min(50, safeCriterion(scores.overall) + safeCriterion(scores.creativity)))
        : STUDENT_CRITERIA[1].defaultVal;
      const vals = { appearance: appVal, creativity: creVal };
      STUDENT_CRITERIA.forEach((c) => {
        const input = document.getElementById(`student-input-${c.id}`);
        const label = document.getElementById(`student-val-${c.id}`);
        if (input && label) {
          input.value = vals[c.id];
          label.textContent = vals[c.id];
        }
        document.querySelectorAll(`#student-criteria-list .preset-btn[data-criterion="${c.id}"]`).forEach((btn) => {
          btn.classList.toggle("active", Number(btn.dataset.val) === vals[c.id]);
        });
      });
      onChange();
      return;
    }
    CRITERIA.forEach((c) => {
      const val = scores && scores[c.id] !== undefined ? scores[c.id] : c.defaultVal;
      const input = document.getElementById(`${prefix}-input-${c.id}`);
      const label = document.getElementById(`${prefix}-val-${c.id}`);
      if (input && label) {
        input.value = val;
        label.textContent = val;
      }
    });
    onChange();
  }

  // ==================== Navigation ====================
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.dataset.tab;
      document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(`tab-${tab}`).classList.add("active");
      if (tab === "results") renderResults();
      if (tab === "ai") renderAiOverview();
    });
  });

  // ==================== 1. Student Scoring (20%) ====================
  const studentOwnSelect = document.getElementById("student-own-team");
  const studentTargetSelect = document.getElementById("student-target-team");
  const studentTargetWrapper = document.getElementById("student-target-wrapper");
  const studentSubmitBtn = document.getElementById("student-submit-btn");
  const studentCodeBox = document.getElementById("student-code-box");
  const studentTeamCodeInput = document.getElementById("student-team-code");
  const studentVerifyCodeBtn = document.getElementById("student-verify-code-btn");
  const studentCodeError = document.getElementById("student-code-error");
  const studentVerifiedBanner = document.getElementById("student-verified-banner");
  const studentVerifiedLabel = document.getElementById("student-verified-label");

  function isStudentTeamReady(ownId) {
    const idNum = Number(ownId);
    if (!idNum) return false;
    if (!activeFirebaseUrl) return true; // 本機離線模式免代碼驗證
    return verifiedStudentTeamId === idNum && Boolean(verifiedStudentTeamCode);
  }

  async function verifyStudentTeamCode(teamId, rawCode) {
    const idNum = Number(teamId);
    const code = String(rawCode || "").trim().toUpperCase();
    if (!idNum) throw new Error("請先選擇自己的組別");
    if (!/^[A-Z0-9]{4,10}$/.test(code)) throw new Error("代碼格式錯誤，請輸入 6 碼英數組別代碼");

    const token = await getFirebaseToken(false);
    const res = await fetch(
      `${activeFirebaseUrl}/teamCodeLookup/${encodeURIComponent(`${idNum}_${code}`)}.json?auth=${encodeURIComponent(token)}&t=${Date.now()}`,
      { cache: "no-store" }
    );
    if (!res.ok) throw new Error(`伺服器驗證失敗 (${res.status})`);
    const ok = await res.json();
    if (ok !== true) throw new Error("組別代碼錯誤！請確認是否選對自己的組別或向老師確認代碼。");

    verifiedStudentTeamId = idNum;
    verifiedStudentTeamCode = code;
    studentOwnSelect.value = String(idNum);
    studentOwnSelect.disabled = true;
    const qrQuickRow = document.getElementById("student-qr-quick-row");
    if (qrQuickRow) qrQuickRow.classList.add("hidden");
    studentCodeBox.classList.add("hidden");
    studentCodeError.classList.add("hidden");
    studentVerifiedLabel.textContent = `✅ 已驗證：【${getTeamName(idNum)}】`;
    studentVerifiedBanner.classList.remove("hidden");
    await pollServerState(true);
    populateStudentTargetTeams(String(idNum));
    handleStudentTargetChange();
  }

  function resetStudentVerification() {
    verifiedStudentTeamId = 0;
    verifiedStudentTeamCode = "";
    studentOwnSelect.disabled = false;
    studentOwnSelect.value = "";
    studentTeamCodeInput.value = "";
    const qrQuickRow = document.getElementById("student-qr-quick-row");
    if (qrQuickRow) qrQuickRow.classList.remove("hidden");
    studentCodeBox.classList.add("hidden");
    studentCodeError.classList.add("hidden");
    studentVerifiedBanner.classList.add("hidden");
    populateStudentTargetTeams("");
    handleStudentTargetChange();
  }

  studentVerifyCodeBtn.addEventListener("click", async () => {
    const ownId = studentOwnSelect.value;
    const code = studentTeamCodeInput.value.trim().toUpperCase();
    studentVerifyCodeBtn.disabled = true;
    studentVerifyCodeBtn.textContent = "驗證中...";
    try {
      await verifyStudentTeamCode(ownId, code);
      showToast(`身分驗證成功！歡迎【${getTeamName(ownId)}】開始互評`, "success");
    } catch (err) {
      studentCodeError.textContent = err.message || "代碼驗證失敗";
      studentCodeError.classList.remove("hidden");
    } finally {
      studentVerifyCodeBtn.disabled = false;
      studentVerifyCodeBtn.textContent = "🔑 驗證身分";
    }
  });

  studentTeamCodeInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      studentVerifyCodeBtn.click();
    }
  });

  document.getElementById("student-switch-team-btn").addEventListener("click", () => {
    resetStudentVerification();
  });

  // ==================== 學生 QR Code 相機掃描（支援 iPhone / Android + 拍照備援） ====================
  const qrScannerModal = document.getElementById("qr-scanner-modal");
  const qrVideo = document.getElementById("qr-video");
  const qrStatusEl = document.getElementById("qr-scanner-status");
  const qrScanCanvas = document.getElementById("qr-scan-canvas");
  const qrPhotoFallbackInput = document.getElementById("qr-photo-fallback-input");
  let qrStream = null;
  let qrRafId = 0;
  let qrTimerId = 0;
  let qrScanActive = false;
  let qrBarcodeDetector = null;
  let jsQrLoadPromise = null;

  function loadJsQrLibrary() {
    if (typeof window.jsQR === "function") return Promise.resolve(window.jsQR);
    if (jsQrLoadPromise) return jsQrLoadPromise;
    jsQrLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js";
      script.async = true;
      script.onload = () => {
        if (typeof window.jsQR === "function") resolve(window.jsQR);
        else reject(new Error("QR 解碼模組載入失敗"));
      };
      script.onerror = () => {
        jsQrLoadPromise = null;
        reject(new Error("無法載入 QR 解碼模組，請檢查網路連線"));
      };
      document.head.appendChild(script);
    });
    return jsQrLoadPromise;
  }

  async function initQrDecoder() {
    if (!qrBarcodeDetector && "BarcodeDetector" in window) {
      try {
        const supported = typeof window.BarcodeDetector.getSupportedFormats === "function"
          ? await window.BarcodeDetector.getSupportedFormats()
          : ["qr_code"];
        if (supported.includes("qr_code")) {
          qrBarcodeDetector = new window.BarcodeDetector({ formats: ["qr_code"] });
        }
      } catch {
        qrBarcodeDetector = null;
      }
    }
    if (!qrBarcodeDetector) {
      await loadJsQrLibrary();
    }
  }

  async function decodeQrFromCanvas(canvas, attemptInverted = false) {
    if (qrBarcodeDetector) {
      try {
        const hits = await qrBarcodeDetector.detect(canvas);
        if (hits && hits.length > 0 && hits[0].rawValue) {
          return String(hits[0].rawValue).trim();
        }
      } catch {}
    }
    if (typeof window.jsQR === "function") {
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const res = window.jsQR(imgData.data, canvas.width, canvas.height, {
        inversionAttempts: attemptInverted ? "attemptBoth" : "dontInvert",
      });
      if (res && res.data) return String(res.data).trim();
    }
    return "";
  }

  function parseScannedTeamQr(rawText) {
    const text = String(rawText || "").trim();
    if (!text) return null;
    try {
      const u = new URL(text);
      const team = u.searchParams.get("team");
      const code = (u.searchParams.get("code") || "").trim().toUpperCase();
      if (team && /^[A-Z0-9]{4,10}$/.test(code)) {
        return { teamId: Number(team), code };
      }
    } catch {}
    const pairMatch = text.match(/team=(\d+).*?code=([A-Za-z0-9]{4,10})/i);
    if (pairMatch) {
      return { teamId: Number(pairMatch[1]), code: pairMatch[2].toUpperCase() };
    }
    const pureCode = text.toUpperCase();
    if (/^[A-Z0-9]{4,10}$/.test(pureCode) && studentOwnSelect.value) {
      return { teamId: Number(studentOwnSelect.value), code: pureCode };
    }
    return null;
  }

  function stopQrCamera() {
    qrScanActive = false;
    if (qrRafId) {
      cancelAnimationFrame(qrRafId);
      qrRafId = 0;
    }
    if (qrTimerId) {
      clearTimeout(qrTimerId);
      qrTimerId = 0;
    }
    if (qrStream) {
      qrStream.getTracks().forEach((t) => {
        try { t.stop(); } catch {}
      });
      qrStream = null;
    }
    if (qrVideo) {
      qrVideo.srcObject = null;
    }
  }

  function closeQrScannerModal() {
    stopQrCamera();
    if (qrScannerModal) qrScannerModal.classList.add("hidden");
  }

  async function applyDecodedQrText(rawText) {
    const parsed = parseScannedTeamQr(rawText);
    if (!parsed || !parsed.teamId || parsed.teamId < 1 || parsed.teamId > TEAM_COUNT) {
      qrStatusEl.textContent = "偵測到非本競賽專用 QR Code，請對準老師發的組別 QR 小卡！";
      return false;
    }
    closeQrScannerModal();
    studentOwnSelect.value = String(parsed.teamId);
    studentTeamCodeInput.value = parsed.code;
    if (!activeFirebaseUrl) {
      populateStudentTargetTeams(String(parsed.teamId));
      handleStudentTargetChange();
      showToast(`已透過 QR Code 選擇【${getTeamName(parsed.teamId)}】！`, "success");
      return true;
    }
    try {
      await verifyStudentTeamCode(parsed.teamId, parsed.code);
      showToast(`📷 QR Code 掃描驗證成功！歡迎【${getTeamName(parsed.teamId)}】`, "success");
      return true;
    } catch (err) {
      studentCodeBox.classList.remove("hidden");
      studentCodeError.textContent = err.message || "掃描到的代碼已失效，請向老師確認最新代碼。";
      studentCodeError.classList.remove("hidden");
      showToast(err.message || "QR Code 代碼驗證失敗", "error");
      return true;
    }
  }

  async function qrScanLoop() {
    if (!qrScanActive) return;
    if (qrVideo.readyState >= 2 && qrVideo.videoWidth > 0 && qrVideo.videoHeight > 0) {
      const targetW = Math.min(640, qrVideo.videoWidth);
      const scale = targetW / qrVideo.videoWidth;
      const targetH = Math.max(1, Math.round(qrVideo.videoHeight * scale));
      qrScanCanvas.width = targetW;
      qrScanCanvas.height = targetH;
      const ctx = qrScanCanvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(qrVideo, 0, 0, targetW, targetH);
      const decoded = await decodeQrFromCanvas(qrScanCanvas, false);
      if (decoded) {
        const handled = await applyDecodedQrText(decoded);
        if (handled) return;
      }
    }
    if (qrScanActive) {
      qrRafId = requestAnimationFrame(() => {
        qrTimerId = setTimeout(qrScanLoop, 180);
      });
    }
  }

  async function openQrScannerModal() {
    qrScannerModal.classList.remove("hidden");
    qrStatusEl.textContent = "正在啟動後鏡頭並準備解碼器...";
    try {
      await initQrDecoder();
    } catch (err) {
      qrStatusEl.textContent = `${err.message}；您仍可直接手動輸入小卡上的 6 碼。`;
    }

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      qrStatusEl.textContent = "目前瀏覽器未開放即時鏡頭，請點下方「拍照／選照片辨識 QR」，或改用手機相機掃描／手動輸入 6 碼。";
      return;
    }

    try {
      qrStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      qrVideo.srcObject = qrStream;
      await qrVideo.play();
      qrScanActive = true;
      qrStatusEl.textContent = "請將鏡頭對準老師發的本組 QR Code 小卡...";
      qrScanLoop();
    } catch {
      stopQrCamera();
      qrStatusEl.textContent = "未能開啟即時鏡頭（可能權限被拒或無相機）。請點下方「拍照／選照片辨識 QR」，或直接輸入小卡上的 6 碼。";
    }
  }

  const studentScanQrBtn = document.getElementById("student-scan-qr-btn");
  const studentScanQrInlineBtn = document.getElementById("student-scan-qr-inline-btn");
  if (studentScanQrBtn) studentScanQrBtn.addEventListener("click", openQrScannerModal);
  if (studentScanQrInlineBtn) studentScanQrInlineBtn.addEventListener("click", openQrScannerModal);
  document.getElementById("qr-modal-close-btn").addEventListener("click", closeQrScannerModal);
  document.getElementById("qr-modal-cancel-btn").addEventListener("click", closeQrScannerModal);
  document.getElementById("qr-modal-backdrop").addEventListener("click", closeQrScannerModal);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && qrScannerModal && !qrScannerModal.classList.contains("hidden")) {
      closeQrScannerModal();
    }
  });

  qrPhotoFallbackInput.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    qrStatusEl.textContent = "正在解析照片中的 QR Code...";
    try {
      await initQrDecoder();
      if (!qrBarcodeDetector) await loadJsQrLibrary();
      const imgUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = async () => {
        try {
          const maxDim = 960;
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          qrScanCanvas.width = Math.max(1, Math.round(img.width * scale));
          qrScanCanvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = qrScanCanvas.getContext("2d", { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, qrScanCanvas.width, qrScanCanvas.height);
          let decoded = await decodeQrFromCanvas(qrScanCanvas, true);
          if (!decoded && typeof window.jsQR !== "function") {
            await loadJsQrLibrary();
            decoded = await decodeQrFromCanvas(qrScanCanvas, true);
          }
          if (!decoded) {
            qrStatusEl.textContent = "照片中找不到清晰的 QR Code，請靠近重拍一次或直接手動輸入 6 碼。";
            showToast("無法從照片辨識 QR Code，請重拍或手動輸入 6 碼", "error");
          } else {
            await applyDecodedQrText(decoded);
          }
        } finally {
          URL.revokeObjectURL(imgUrl);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(imgUrl);
        qrStatusEl.textContent = "無法讀取所選圖片，請重試或手動輸入 6 碼。";
      };
      img.src = imgUrl;
    } catch (err) {
      qrStatusEl.textContent = `解析失敗（${err.message}），請直接手動輸入小卡上的 6 碼。`;
    }
  });

  function updateStudentPreviewTotal() {
    const { total } = readCriteriaValues("student");
    document.getElementById("student-preview-total").textContent = `${total} 分`;
  }

  function populateStudentOwnTeams() {
    const prev = studentOwnSelect.value;
    studentOwnSelect.innerHTML = `<option value="">-- 請先選擇自己的組別 --</option>` +
      state.teams.map((t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join("");
    if (prev) studentOwnSelect.value = prev;
  }

  function populateStudentTargetTeams(ownId) {
    const prevTarget = studentTargetSelect.value;
    if (!ownId || !isStudentTeamReady(ownId)) {
      studentTargetWrapper.classList.add("disabled");
      studentTargetSelect.disabled = true;
      studentTargetSelect.innerHTML = ownId
        ? `<option value="">-- 請先輸入本組 6 碼專屬代碼完成驗證 --</option>`
        : `<option value="">-- 請先選擇自己的組別 --</option>`;
      document.getElementById("student-team-chips").innerHTML = "";
      document.getElementById("student-progress-chip").textContent = ownId ? "🔒 請驗證組別代碼" : "尚未選擇組別";
      studentSubmitBtn.disabled = true;
      renderStudentHistory("");
      return;
    }

    studentTargetWrapper.classList.remove("disabled");

    // 核心規則：排除自己的組別，且排除已評分過的組別（評完即從選單消失，移至下方紀錄）
    const myScores = state.studentScores[ownId] || {};
    const remainingTeams = state.teams.filter((t) => t.id !== Number(ownId) && !myScores[t.id]);
    const scoredCount = Object.keys(myScores).length;

    document.getElementById("student-progress-chip").textContent =
      `${getTeamName(ownId)}：已評 ${scoredCount} / ${TEAM_COUNT - 1} 組`;

    const chipsContainer = document.getElementById("student-team-chips");

    if (remainingTeams.length === 0) {
      studentTargetSelect.disabled = true;
      studentTargetSelect.innerHTML = `<option value="">🎉 本組已完成所有組別的評分！</option>`;
      studentTargetSelect.value = "";
      chipsContainer.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1;">🎉 太棒了！本組已完成所有 ${TEAM_COUNT - 1} 個組別的互評，請於下方檢視「本組已送出的評分紀錄」。</div>`;
      renderStudentHistory(ownId);
      return;
    }

    studentTargetSelect.disabled = false;
    studentTargetSelect.innerHTML =
      `<option value="">-- 請選擇尚未評分的組別（剩餘 ${remainingTeams.length} 組） --</option>` +
      remainingTeams
        .map((t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`)
        .join("");

    if (prevTarget && remainingTeams.some((t) => t.id === Number(prevTarget))) {
      studentTargetSelect.value = prevTarget;
    } else {
      studentTargetSelect.value = "";
    }

    const chipsHtml = remainingTeams
      .map((t) => {
        const isActive = Number(studentTargetSelect.value) === t.id;
        return `
          <button type="button" class="team-chip ${isActive ? "active" : ""}" data-target="${t.id}">
            <strong>${escapeHtml(t.name)}</strong>
            <span class="team-chip-status">待評分</span>
          </button>
        `;
      })
      .join("");

    chipsContainer.innerHTML = chipsHtml;
    chipsContainer.querySelectorAll(".team-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        studentTargetSelect.value = chip.dataset.target;
        handleStudentTargetChange();
      });
    });

    renderStudentHistory(ownId);
  }

  function handleStudentTargetChange() {
    const ownId = Number(studentOwnSelect.value);
    const targetId = Number(studentTargetSelect.value);

    // 更新 chip active 狀態
    document.querySelectorAll("#student-team-chips .team-chip").forEach((c) => {
      c.classList.toggle("active", Number(c.dataset.target) === targetId);
    });

    if (!ownId || !targetId) {
      studentSubmitBtn.disabled = true;
      document.getElementById("student-scoring-subtitle").textContent =
        "請先選擇自己的組別與受評組別後開始評分";
      return;
    }

    if (ownId === targetId) {
      showToast("不可以評分自己的組別！", "error");
      studentTargetSelect.value = "";
      studentSubmitBtn.disabled = true;
      return;
    }

    studentSubmitBtn.disabled = false;
    const existing = state.studentScores[ownId]?.[targetId];
    document.getElementById("student-scoring-subtitle").textContent =
      `正在由【${getTeamName(ownId)}】評分【${getTeamName(targetId)}】${existing ? "（修改先前評分）" : ""}`;

    if (existing) {
      setCriteriaValues("student", existing.scores, updateStudentPreviewTotal);
      document.getElementById("student-comment").value = existing.comment || "";
    } else {
      setCriteriaValues("student", null, updateStudentPreviewTotal);
      document.getElementById("student-comment").value = "";
    }
  }

  function renderStudentHistory(ownId) {
    const listEl = document.getElementById("student-history-list");
    const myScores = state.studentScores[ownId] || {};
    const entries = Object.entries(myScores);
    if (!ownId) {
      listEl.className = "history-list empty-state";
      listEl.textContent = "尚未選擇組別";
      return;
    }
    if (entries.length === 0) {
      listEl.className = "history-list empty-state";
      listEl.textContent = `${getTeamName(ownId)} 尚未送出任何評分紀錄`;
      return;
    }
    listEl.className = "history-list";
    listEl.innerHTML = entries
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map(
        ([targetId, rec]) => `
        <div class="history-item">
          <div class="history-top">
            <span>${escapeHtml(getTeamName(targetId))}</span>
            <span class="history-score">${safeScore(rec.total)} 分</span>
          </div>
          <div class="history-meta">
            外觀美感 ${safeCriterion(rec.scores?.difficulty) + safeCriterion(rec.scores?.color)} / 50 · 創意喜愛 ${safeCriterion(rec.scores?.overall) + safeCriterion(rec.scores?.creativity)} / 50
          </div>
          ${rec.comment ? `<div class="history-meta mt-xs">評語：${escapeHtml(rec.comment)}</div>` : ""}
        </div>
      `
      )
      .join("");
  }

  studentOwnSelect.addEventListener("change", () => {
    const ownId = studentOwnSelect.value;
    studentTargetSelect.value = "";
    studentCodeError.classList.add("hidden");
    if (activeFirebaseUrl && ownId && !isStudentTeamReady(ownId)) {
      studentCodeBox.classList.remove("hidden");
      studentVerifiedBanner.classList.add("hidden");
      studentTeamCodeInput.value = "";
      studentTeamCodeInput.focus();
    } else if (!ownId) {
      studentCodeBox.classList.add("hidden");
      studentVerifiedBanner.classList.add("hidden");
    }
    populateStudentTargetTeams(ownId);
    handleStudentTargetChange();
    if (activeFirebaseUrl && ownId && isStudentTeamReady(ownId)) {
      pollServerState(true);
    }
  });

  studentTargetSelect.addEventListener("change", handleStudentTargetChange);

  document.getElementById("student-score-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const ownId = Number(studentOwnSelect.value);
    const targetId = Number(studentTargetSelect.value);
    if (!ownId || !targetId) return;
    if (!isStudentTeamReady(ownId)) {
      showToast("請先輸入本組 6 碼專屬代碼完成身分驗證！", "error");
      return;
    }
    if (ownId === targetId) {
      showToast("違反規則：不可以評分自己的組別", "error");
      return;
    }

    const { scores, total } = readCriteriaValues("student");
    const comment = document.getElementById("student-comment").value.trim();
    const record = {
      scores,
      total,
      comment,
      updatedAt: new Date().toISOString(),
    };
    if (activeFirebaseUrl) {
      record.teamCode = verifiedStudentTeamCode;
    }

    if (isLiveBackend) {
      try {
        await apiPost("/api/score/student", { fromTeamId: ownId, targetTeamId: targetId, record });
        studentTargetSelect.value = "";
        document.getElementById("student-comment").value = "";
        setCriteriaValues("student", null, updateStudentPreviewTotal);
        handleStudentTargetChange();
        showToast(`已即時同步對「${getTeamName(targetId)}」的學生評分（${total} 分）`, "success");
        return;
      } catch (err) {
        showToast(`即時同步失敗：${err.message}`, "error");
        return;
      }
    }

    if (!state.studentScores[ownId]) state.studentScores[ownId] = {};
    state.studentScores[ownId][targetId] = record;
    saveState();
    studentTargetSelect.value = "";
    document.getElementById("student-comment").value = "";
    setCriteriaValues("student", null, updateStudentPreviewTotal);
    populateStudentTargetTeams(ownId);
    handleStudentTargetChange();
    showToast(`已儲存對「${getTeamName(targetId)}」的學生評分（${total} 分）`, "success");
  });

  // ==================== 2. AI Aesthetic Scoring (20%，教師限定) ====================
  const aiLoginCard = document.getElementById("ai-login-card");
  const aiWorkspace = document.getElementById("ai-workspace");
  const aiTargetSelect = document.getElementById("ai-target-team");
  const aiUploadZone = document.getElementById("ai-upload-zone");
  const aiPhotoInput = document.getElementById("ai-photo-input");
  const aiPreviewImg = document.getElementById("ai-preview-img");
  const aiUploadPlaceholder = document.getElementById("ai-upload-placeholder");
  const aiAnalyzeBtn = document.getElementById("ai-analyze-btn");

  function unlockAiTab() {
    isAiUnlocked = true;
    aiLoginCard.classList.add("hidden");
    aiWorkspace.classList.remove("hidden");
    populateAiTeams();
    renderAiOverview();
  }

  function lockAiTab() {
    isAiUnlocked = false;
    aiWorkspace.classList.add("hidden");
    aiLoginCard.classList.remove("hidden");
    document.getElementById("ai-password").value = "";
    document.getElementById("ai-progress-chip").textContent = "🔒 教師限定";
  }

  document.getElementById("ai-login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pwd = document.getElementById("ai-password").value;
    const errEl = document.getElementById("ai-login-error");
    const submitBtn = e.target.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = "伺服器驗證中...";
    try {
      await signInTeacherWithFirebase(pwd);
      errEl.classList.add("hidden");
      document.getElementById("ai-password").value = "";
      await pollServerState(true);
      unlockAiTab();
      showToast("已通過教師驗證，進入 AI 美感評分系統", "success");
    } catch (err) {
      errEl.textContent = err.message || "密碼錯誤，請確認教師密碼。";
      errEl.classList.remove("hidden");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "驗證並進入 AI 評分";
    }
  });

  function wrapSeismicRecordForFirebase(rec, fallbackTime) {
    return {
      scores: { difficulty: 0, color: 0, overall: 0, creativity: 0 },
      total: 0,
      seismic: {
        intensity: safeNum(rec?.intensity, 0),
        height: safeNum(rec?.height, 0),
      },
      comment: String(rec?.comment || ""),
      updatedAt: rec?.updatedAt || fallbackTime,
    };
  }

  function hasAnyTeacherPanelOpen() {
    const revealOpen = Boolean(revealWorkspace && !revealWorkspace.classList.contains("hidden"));
    return Boolean(activeTeacher || isAiUnlocked || isSeismicUnlocked || isBackendUnlocked || revealOpen);
  }

  document.getElementById("ai-lock-btn").addEventListener("click", () => {
    lockAiTab();
    if (!hasAnyTeacherPanelOpen()) {
      signOutTeacherSession();
      pollServerState(true);
    }
    showToast("已鎖定 AI 美感評分", "info");
  });

  function populateAiTeams() {
    const prev = aiTargetSelect.value;
    aiTargetSelect.innerHTML =
      `<option value="">-- 請選擇要進行 AI 評分的組別 --</option>` +
      state.teams
        .map((t) => {
          const done = state.aiScores[t.id] ? ` ✓ (${safeScore(state.aiScores[t.id].total)}分)` : "";
          return `<option value="${safeNum(t.id)}">${escapeHtml(t.name)}${done}</option>`;
        })
        .join("");
    if (prev) aiTargetSelect.value = prev;
  }

  function updateAiButtonState() {
    aiAnalyzeBtn.disabled = !(aiTargetSelect.value && currentAiImageDataUrl);
  }

  function handleAiImageFile(file) {
    if (!file || !file.type.startsWith("image/")) {
      showToast("請選擇有效的圖片檔案（JPG / PNG / WebP）", "error");
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      currentAiImageDataUrl = ev.target.result;
      aiPreviewImg.src = currentAiImageDataUrl;
      aiPreviewImg.classList.remove("hidden");
      aiUploadPlaceholder.classList.add("hidden");
      updateAiButtonState();
    };
    reader.readAsDataURL(file);
  }

  aiUploadZone.addEventListener("click", () => aiPhotoInput.click());
  aiUploadZone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") aiPhotoInput.click();
  });
  aiPhotoInput.addEventListener("change", (e) => {
    if (e.target.files[0]) handleAiImageFile(e.target.files[0]);
  });
  aiUploadZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    aiUploadZone.classList.add("dragover");
  });
  aiUploadZone.addEventListener("dragleave", () => aiUploadZone.classList.remove("dragover"));
  aiUploadZone.addEventListener("drop", (e) => {
    e.preventDefault();
    aiUploadZone.classList.remove("dragover");
    if (e.dataTransfer.files[0]) handleAiImageFile(e.dataTransfer.files[0]);
  });

  aiTargetSelect.addEventListener("change", () => {
    updateAiButtonState();
    const tid = Number(aiTargetSelect.value);
    if (tid && state.aiScores[tid]) {
      displayAiResult(tid, state.aiScores[tid]);
    }
  });

  // 內建本地端電腦視覺美感分析引擎（聚焦中央薑餅屋主體，過濾背景雜物）
  async function analyzeWithLocalVision(dataUrl) {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = dataUrl;
    });

    const size = 200;
    const canvas = document.getElementById("ai-analysis-canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);

    const gray = new Float32Array(size * size);
    const isSubject = new Uint8Array(size * size);
    const isAccent = new Uint8Array(size * size);

    // 聚焦中央主體區域 (x: 20%~80%, y: 18%~82%)，排除四周背景道具與植物
    const xMin = Math.floor(size * 0.2);
    const xMax = Math.floor(size * 0.8);
    const yMin = Math.floor(size * 0.18);
    const yMax = Math.floor(size * 0.82);

    let roiPixels = 0;
    let subjectPixels = 0;
    let icingPixels = 0;
    let candyAccentPixels = 0;
    let sumSatSubject = 0;
    const hueBinsSubject = new Int32Array(12);
    let leftSubjectLuma = 0;
    let rightSubjectLuma = 0;
    let leftCount = 0;
    let rightCount = 0;
    let lumaSum = 0;
    let lumaSqSum = 0;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const pIdx = y * size + x;
        const idx = pIdx * 4;
        const r = data[idx] / 255;
        const g = data[idx + 1] / 255;
        const b = data[idx + 2] / 255;

        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const delta = max - min;
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        const sat = max === 0 ? 0 : delta / max;

        gray[pIdx] = luma;

        // 僅統計中央主體 ROI
        if (x < xMin || x >= xMax || y < yMin || y >= yMax) continue;
        roiPixels++;

        let hue = 0;
        if (delta > 0.01) {
          if (max === r) hue = ((g - b) / delta) % 6;
          else if (max === g) hue = (b - r) / delta + 2;
          else hue = (r - g) / delta + 4;
          hue *= 60;
          if (hue < 0) hue += 360;
        }

        // 排除深色背景/松枝/陰影 (低亮度或暗綠色)
        const isDarkBackground = luma < 0.20 || (hue >= 75 && hue <= 165 && luma < 0.45);
        if (isDarkBackground) continue;

        // 識別薑餅屋主體：薑餅暖棕、糖霜白、糖果高飽和點綴
        const isGingerbread = hue >= 15 && hue <= 48 && sat >= 0.22 && sat <= 0.78 && luma >= 0.22 && luma <= 0.74;
        const isIcing = luma >= 0.78 && sat <= 0.18;
        const isCandy = sat >= 0.42 && luma >= 0.30;

        if (isGingerbread || isIcing || isCandy) {
          isSubject[pIdx] = 1;
          subjectPixels++;
          if (isIcing) icingPixels++;
          if (isCandy) {
            isAccent[pIdx] = 1;
            candyAccentPixels++;
          }
          sumSatSubject += sat;
          if (sat > 0.18) {
            hueBinsSubject[Math.min(11, Math.floor(hue / 30))]++;
          }
          lumaSum += luma;
          lumaSqSum += luma * luma;
          if (x < size / 2) {
            leftSubjectLuma += luma;
            leftCount++;
          } else {
            rightSubjectLuma += luma;
            rightCount++;
          }
        }
      }
    }

    // 若主體遮罩像素太少（例如極特殊色系作品），退回中央 ROI 全體非暗部像素
    const effectiveSubject = Math.max(subjectPixels, Math.floor(roiPixels * 0.2));

    // 1. 僅計算「薑餅屋主體區域內」的細節邊緣密度（過濾背景松針/裝飾球邊緣）
    let subjectStrongEdges = 0;
    let subjectEdgeSum = 0;
    for (let y = yMin + 1; y < yMax - 1; y++) {
      for (let x = xMin + 1; x < xMax - 1; x++) {
        const pIdx = y * size + x;
        if (!isSubject[pIdx]) continue;
        // 確保周圍也是主體，避免只算到屋子與背景交界輪廓
        if (!isSubject[pIdx - 1] || !isSubject[pIdx + 1] || !isSubject[pIdx - size] || !isSubject[pIdx + size]) continue;

        const gx =
          -gray[(y - 1) * size + (x - 1)] +
          gray[(y - 1) * size + (x + 1)] -
          2 * gray[y * size + (x - 1)] +
          2 * gray[y * size + (x + 1)] -
          gray[(y + 1) * size + (x - 1)] +
          gray[(y + 1) * size + (x + 1)];
        const gy =
          -gray[(y - 1) * size + (x - 1)] -
          2 * gray[(y - 1) * size + x] -
          gray[(y - 1) * size + (x + 1)] +
          gray[(y + 1) * size + (x - 1)] +
          2 * gray[(y + 1) * size + x] +
          gray[(y + 1) * size + (x + 1)];
        const mag = Math.sqrt(gx * gx + gy * gy);
        subjectEdgeSum += mag;
        if (mag > 0.26) subjectStrongEdges++;
      }
    }

    const detailDensity = subjectStrongEdges / effectiveSubject; // 純屋身內部細節密度 (約 0.02 ~ 0.22)
    const candyRatio = candyAccentPixels / effectiveSubject;    // 糖果/彩色點綴比例 (約 0.01 ~ 0.18)
    const icingRatio = icingPixels / effectiveSubject;          // 糖霜比例
    const activeColorBins = hueBinsSubject.filter((c) => c > effectiveSubject * 0.012).length;
    const avgSat = subjectPixels > 0 ? sumSatSubject / subjectPixels : 0.2;

    const lumaMean = subjectPixels > 0 ? lumaSum / subjectPixels : 0.5;
    const lumaStd = subjectPixels > 0 ? Math.sqrt(Math.max(0, lumaSqSum / subjectPixels - lumaMean * lumaMean)) : 0.15;
    const leftAvg = leftCount > 0 ? leftSubjectLuma / leftCount : lumaMean;
    const rightAvg = rightCount > 0 ? rightSubjectLuma / rightCount : lumaMean;
    const symmetryRatio = 1 - Math.min(1, Math.abs(leftAvg - rightAvg) / 0.25);
    const subjectCoverage = Math.min(1, subjectPixels / (roiPixels * 0.68));

    // 更嚴謹且具鑑別度的分數映射 (單項 12~25，總分約 55~96)
    const clamp = (v, min, max) => Math.round(Math.max(min, Math.min(max, v)));

    const difficulty = clamp(
      12 + Math.min(1, detailDensity / 0.18) * 9.5 + Math.min(1, icingRatio / 0.35) * 3.5,
      12,
      25
    );
    const color = clamp(
      12 + Math.min(1, activeColorBins / 6) * 5.5 + Math.min(1, candyRatio / 0.14) * 4.5 + Math.min(1, avgSat / 0.42) * 3,
      12,
      25
    );
    const overall = clamp(
      13 + symmetryRatio * 5 + Math.min(1, lumaStd / 0.24) * 4 + subjectCoverage * 3,
      13,
      25
    );
    const creativity = clamp(
      12 + Math.min(1, detailDensity / 0.16) * 5.5 + Math.min(1, candyRatio / 0.12) * 4.5 + Math.min(1, (subjectEdgeSum / effectiveSubject) / 0.38) * 3,
      12,
      25
    );

    const scores = { difficulty, color, overall, creativity };
    const total = difficulty + color + overall + creativity;

    // 依據實際屋身指標生成精準講評
    const remarks = [];
    if (difficulty >= 22) remarks.push("薑餅屋本體結構層次豐富，屋身與糖霜細節密度高");
    else if (difficulty >= 18) remarks.push("薑餅屋本體輪廓清楚，具備基礎糖霜裝飾與結構感");
    else remarks.push("薑餅屋造型較為簡約素雅，若能增加屋瓦紋理、立體門窗或繁複糖霜擠花會更具難度感");

    if (color >= 21) remarks.push("屋身色彩點綴繽紛和諧，糖果與糖霜對比鮮明");
    else if (color >= 17) remarks.push("屋身配色溫潤自然，但彩色糖果或裝飾點綴可再更豐富");
    else remarks.push("屋身色調偏單一素面，建議多運用色彩糖果提升視覺亮點");

    if (overall >= 21) remarks.push("主體構圖置中穩重、比例協調");
    else remarks.push("整體造型尚穩，可再強化立體層次與視覺張力");

    const thumbnail = canvas.toDataURL("image/jpeg", 0.72);

    return {
      scores,
      total,
      comment: `${remarks.join("；")}。（已自動過濾背景道具，僅針對中央薑餅屋主體評估）`,
      mode: "本地 AI 視覺引擎（主體聚焦版）",
      thumbnail,
    };
  }

  async function analyzeWithGemini(dataUrl, apiKey) {
    const { base64, mimeType, thumbnail } = await resizeImageForUpload(dataUrl, 512);

    const prompt = `你是一位專業且公正的「三分力學七分甜薑餅屋美感競賽」評審老師。
請仔細觀察照片中的「薑餅屋作品本體」，嚴格忽略背景的桌子、松枝、松果、背景燈串、牆面或非作品本身的擺設道具。
請拉開作品之間的鑑別度，嚴格依據以下標準給予 4 項整數分數（每項 0~25 分）：
1. difficulty（外觀難易度與結構精細度）：10~15 分為簡易基礎小屋（如雙片 A 字屋／合掌屋或未完成單牆）；16~19 分為一般單層屋；20~22 分為多面細節結構；23~25 分為高難度立體建築（多層高塔／燈塔／教堂／金字塔／城堡、透光設計、附屬景觀等）。
2. color（色彩美感與搭配）：僅評估屋身與糖霜糖果本身配色層次。
3. overall（整體造型與構圖平衡）：評估比例協調性、工整度與驚豔感。
4. creativity（創意表現與主題契合）：評估造型巧思與故事性。
請用親切具體像真人評審的繁體中文撰寫約 70~110 字的 comment 總評，嚴格只回傳 JSON：
{"difficulty": 18, "color": 19, "overall": 18, "creativity": 17, "comment": "..."}`;

    // 優先使用高配額輕量視覺模型，若單一模型達每日免費上限（429）自動接力切換其他模型池
    const modelsToTry = [
      "gemini-3.1-flash-lite",
      "gemini-flash-lite-latest",
      "gemini-3-flash-preview",
      "gemini-3.7-flash",
      "gemini-3.8-flash",
      "gemini-flash-latest",
    ];
    let json = null;
    let usedModel = "";
    let lastError = "";
    let sawQuotaExceeded = false;

    for (const model of modelsToTry) {
      aiAnalyzeBtn.textContent = `⏳ 雲端 AI 評審中（${model}）...`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 18000);
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey,
            },
            signal: controller.signal,
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: prompt },
                    { inline_data: { mime_type: mimeType, data: base64 } },
                  ],
                },
              ],
              generationConfig: {
                responseMimeType: "application/json",
                temperature: 0.35,
                maxOutputTokens: 400,
              },
            }),
          }
        );

        clearTimeout(timeoutId);
        if (res.ok) {
          json = await res.json();
          usedModel = model;
          break;
        }
        if (res.status === 429) sawQuotaExceeded = true;
        lastError = `HTTP ${res.status}`;
        try {
          const errJson = await res.json();
          if (errJson?.error?.message) lastError = `${res.status}: ${errJson.error.message}`;
        } catch {}
      } catch (err) {
        clearTimeout(timeoutId);
        lastError = err.name === "AbortError" ? "連線逾時 (18秒)" : err.message;
      }
    }

    if (!json) {
      if (sawQuotaExceeded) {
        throw new Error("此組 Gemini 金鑰今日免費額度已用完（429），請更換另一組免費 API Key 或改用其他 Google 帳號建立新金鑰。");
      }
      throw new Error(lastError || "無法連線至 Gemini API");
    }
    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("無法解析 AI 回傳格式");
    const parsed = JSON.parse(jsonMatch[0]);

    const clamp25 = (n) => Math.max(0, Math.min(25, Math.round(Number(n) || 0)));
    const scores = {
      difficulty: clamp25(parsed.difficulty),
      color: clamp25(parsed.color),
      overall: clamp25(parsed.overall),
      creativity: clamp25(parsed.creativity),
    };
    const total = scores.difficulty + scores.color + scores.overall + scores.creativity;

    return {
      scores,
      total,
      comment: parsed.comment || "AI 已完成美感外觀評估。",
      mode: `Gemini Vision AI (${usedModel})`,
      thumbnail,
    };
  }

  function displayAiResult(teamId, result) {
    document.getElementById("ai-result-empty").classList.add("hidden");
    document.getElementById("ai-result-panel").classList.remove("hidden");
    document.getElementById("ai-mode-badge").textContent = result.mode;
    document.getElementById("ai-result-team-name").textContent = getTeamName(teamId);
    document.getElementById("ai-total-score").textContent = result.total;
    document.getElementById("ai-comment-text").textContent = result.comment;

    document.getElementById("ai-breakdown-list").innerHTML = CRITERIA.map((c) => {
      const val = result.scores[c.id] || 0;
      const pct = Math.round((val / c.max) * 100);
      return `
        <div class="ai-bar-item">
          <div class="ai-bar-top">
            <span>${c.name}</span>
            <span>${val} / ${c.max}</span>
          </div>
          <div class="ai-bar-track">
            <div class="ai-bar-fill" style="width: ${pct}%"></div>
          </div>
        </div>
      `;
    }).join("");
  }

  async function resizeImageForUpload(dataUrl, maxDim = 768) {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = dataUrl;
    });
    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    if (w > maxDim || h > maxDim) {
      const scale = maxDim / Math.max(w, h);
      w = Math.round(w * scale);
      h = Math.round(h * scale);
    }
    const canvas = document.getElementById("ai-analysis-canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);
    const resizedUrl = canvas.toDataURL("image/jpeg", 0.82);

    // 同步產生 180px 小縮圖供成績明細使用
    const thumbCanvas = document.createElement("canvas");
    const tScale = 180 / Math.max(w, h);
    thumbCanvas.width = Math.max(1, Math.round(w * tScale));
    thumbCanvas.height = Math.max(1, Math.round(h * tScale));
    thumbCanvas.getContext("2d").drawImage(img, 0, 0, thumbCanvas.width, thumbCanvas.height);
    const thumbnail = thumbCanvas.toDataURL("image/jpeg", 0.72);

    return {
      base64: resizedUrl.split(",")[1],
      mimeType: "image/jpeg",
      thumbnail,
    };
  }

  async function analyzeWithCloudGateway(dataUrl, teamName) {
    const { base64, mimeType, thumbnail } = await resizeImageForUpload(dataUrl, 768);
    const res = await fetch("/api/ai-evaluate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageBase64: base64, mimeType, teamName }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return {
      scores: data.scores,
      total: data.total,
      comment: data.comment,
      mode: data.mode || "雲端 Gemini AI 視覺評審",
      thumbnail,
    };
  }

  aiAnalyzeBtn.addEventListener("click", async () => {
    const teamId = Number(aiTargetSelect.value);
    if (!teamId || !currentAiImageDataUrl) return;

    aiAnalyzeBtn.disabled = true;
    aiAnalyzeBtn.textContent = "⏳ 雲端 AI 視覺評審分析中（約 3–8 秒）...";

    try {
      const rawKey = document.getElementById("gemini-api-key").value.trim();
      // 防止瀏覽器自動填入一般密碼誤當成 Gemini API Key（支援 AIza 與新版 AQ. 金鑰）
      const apiKey = (rawKey.startsWith("AIza") || rawKey.startsWith("AQ.")) ? rawKey : "";
      if (rawKey && !apiKey) {
        document.getElementById("gemini-api-key").value = "";
      }
      let result;
      if (apiKey) {
        try {
          result = await analyzeWithGemini(currentAiImageDataUrl, apiKey);
        } catch (err) {
          showToast(`自訂 Gemini API 連線失敗（${err.message}），改試內建評審`, "error");
          result = await analyzeWithLocalVision(currentAiImageDataUrl);
        }
      } else if (window.location.protocol !== "file:" && !window.location.hostname.endsWith("github.io")) {
        try {
          result = await analyzeWithCloudGateway(currentAiImageDataUrl, getTeamName(teamId));
        } catch (err) {
          showToast(`雲端 AI 暫時繁忙（${err.message}），已切換本地視覺引擎`, "error");
          result = await analyzeWithLocalVision(currentAiImageDataUrl);
        }
      } else {
        if (window.location.hostname.endsWith("github.io")) {
          showToast("GitHub Pages 需在「進階選項」貼上免費 Gemini API Key 才能啟用真人級雲端 AI 評審（目前使用本地簡易引擎）", "info");
        }
        result = await analyzeWithLocalVision(currentAiImageDataUrl);
      }

      pendingAiResult = { teamId, ...result };
      displayAiResult(teamId, result);
      showToast(`AI 分析完成！總分 ${result.total} 分，請確認並儲存`, "success");
    } catch (err) {
      showToast("影像分析失敗，請換一張照片重試", "error");
      console.error(err);
    } finally {
      aiAnalyzeBtn.disabled = false;
      aiAnalyzeBtn.textContent = "🪄 啟動 AI 美感視覺評分";
    }
  });

  document.getElementById("ai-save-btn").addEventListener("click", async () => {
    if (!pendingAiResult) {
      const tid = Number(aiTargetSelect.value);
      if (tid && state.aiScores[tid]) {
        showToast("此組 AI 成績已儲存", "info");
      }
      return;
    }
    const { teamId, ...rest } = pendingAiResult;
    const record = {
      ...rest,
      updatedAt: new Date().toISOString(),
    };

    if (activeFirebaseUrl && !isTeacherAuthenticated()) {
      const pwd = prompt("儲存 AI 美感成績至雲端資料庫需要教師密碼驗證，請輸入教師密碼：");
      if (pwd === null) return;
      try {
        await signInTeacherWithFirebase(pwd);
        await pollServerState(true);
      } catch (err) {
        showToast(err.message || "教師密碼驗證失敗，無法寫入雲端", "error");
        return;
      }
    }

    if (isLiveBackend) {
      try {
        await apiPost("/api/score/ai", { teamId, record });
        showToast(`已即時同步「${getTeamName(teamId)}」的 AI 美感成績（${safeScore(rest.total)} 分）`, "success");
        return;
      } catch (err) {
        showToast(`即時同步失敗：${err.message}`, "error");
        return;
      }
    }

    state.aiScores[teamId] = record;
    saveState();
    populateAiTeams();
    renderAiOverview();
    showToast(`已儲存「${getTeamName(teamId)}」的 AI 美感成績（${safeScore(rest.total)} 分）`, "success");
  });

  function renderAiOverview() {
    const chip = document.getElementById("ai-progress-chip");
    if (!isAiUnlocked) {
      chip.textContent = "🔒 教師限定";
      return;
    }
    const doneCount = Object.keys(state.aiScores).length;
    chip.textContent = `已完成 ${doneCount} / ${TEAM_COUNT} 組`;

    const grid = document.getElementById("ai-overview-grid");
    grid.innerHTML = state.teams
      .map((t) => {
        const rec = state.aiScores[t.id];
        return `
          <div class="overview-card ${rec ? "done" : ""}" data-team="${safeNum(t.id)}">
            <div class="history-top">
              <span>${escapeHtml(t.name)}</span>
              <span class="history-score">${rec ? `${safeScore(rec.total)} 分` : "—"}</span>
            </div>
            <div class="history-meta">${rec ? escapeHtml(rec.mode) : "尚未進行 AI 評分"}</div>
          </div>
        `;
      })
      .join("");

    grid.querySelectorAll(".overview-card").forEach((card) => {
      card.addEventListener("click", () => {
        const tid = card.dataset.team;
        aiTargetSelect.value = tid;
        updateAiButtonState();
        if (state.aiScores[tid]) {
          pendingAiResult = null;
          displayAiResult(Number(tid), state.aiScores[tid]);
        }
      });
    });
  }

  // ==================== 3. Teacher Scoring (60%) ====================
  const teacherLoginCard = document.getElementById("teacher-login-card");
  const teacherWorkspace = document.getElementById("teacher-workspace");
  const teacherTargetSelect = document.getElementById("teacher-target-team");
  const teacherSubmitBtn = document.getElementById("teacher-submit-btn");

  function updateTeacherPreviewTotal() {
    const { total } = readCriteriaValues("teacher");
    document.getElementById("teacher-preview-total").textContent = `${total} 分`;
  }

  document.getElementById("teacher-login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pwd = document.getElementById("teacher-password").value;
    const name = document.getElementById("teacher-name").value.trim();
    const errEl = document.getElementById("teacher-login-error");
    const submitBtn = e.target.querySelector('button[type="submit"]');

    if (!name) {
      errEl.textContent = "請輸入教師姓名後再進入評分。";
      errEl.classList.remove("hidden");
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "驗證中...";
    try {
      await signInTeacherWithFirebase(pwd);
      errEl.classList.add("hidden");
      activeTeacher = name;
      document.getElementById("teacher-password").value = "";
      document.getElementById("active-teacher-name").textContent = `${activeTeacher}`;
      document.getElementById("teacher-auth-badge").textContent = `✅ 已驗證：${activeTeacher}`;
      teacherLoginCard.classList.add("hidden");
      teacherWorkspace.classList.remove("hidden");
      await pollServerState(true);
      unlockAiTab();
      unlockSeismicTab();
      unlockResultsBackend();
      populateTeacherTeams();
      renderTeacherHistory();
      showToast(`歡迎 ${activeTeacher}，已通過伺服器驗證並進入教師系統`, "success");
    } catch (err) {
      errEl.textContent = err.message || "密碼錯誤，請確認教師評分密碼。";
      errEl.classList.remove("hidden");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "驗證並進入評分";
    }
  });

  document.getElementById("teacher-logout-btn").addEventListener("click", () => {
    activeTeacher = null;
    signOutTeacherSession();
    lockAiTab();
    lockSeismicTab();
    lockResultsBackend();
    revealWorkspace.classList.add("hidden");
    revealLoginCard.classList.remove("hidden");
    teacherTargetSelect.value = "";
    teacherSubmitBtn.disabled = true;
    document.getElementById("teacher-auth-badge").textContent = "🔒 尚未驗證";
    teacherWorkspace.classList.add("hidden");
    teacherLoginCard.classList.remove("hidden");
    pollServerState(true);
  });

  function populateTeacherTeams() {
    if (!activeTeacher) return;
    const prev = teacherTargetSelect.value;
    const myScores = state.teacherScores[activeTeacher] || {};

    teacherTargetSelect.innerHTML =
      `<option value="">-- 請選擇要評分的組別 --</option>` +
      state.teams
        .map((t) => {
          const done = myScores[t.id] ? ` ✓ (${safeScore(myScores[t.id].total)}分)` : "";
          return `<option value="${safeNum(t.id)}">${escapeHtml(t.name)}${done}</option>`;
        })
        .join("");

    if (prev) teacherTargetSelect.value = prev;

    const chips = document.getElementById("teacher-team-chips");
    chips.innerHTML = state.teams
      .map((t) => {
        const rec = myScores[t.id];
        const isActive = Number(teacherTargetSelect.value) === t.id;
        return `
          <button type="button" class="team-chip ${rec ? "scored" : ""} ${isActive ? "active" : ""}" data-team="${safeNum(t.id)}">
            <strong>${escapeHtml(t.name)}</strong>
            <span class="team-chip-status">${rec ? `已評 ${safeScore(rec.total)} 分` : "待評分"}</span>
          </button>
        `;
      })
      .join("");

    chips.querySelectorAll(".team-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        teacherTargetSelect.value = chip.dataset.team;
        handleTeacherTargetChange();
      });
    });
  }

  function handleTeacherTargetChange() {
    if (!activeTeacher) return;
    const tid = Number(teacherTargetSelect.value);

    document.querySelectorAll("#teacher-team-chips .team-chip").forEach((c) => {
      c.classList.toggle("active", Number(c.dataset.team) === tid);
    });

    if (!tid) {
      teacherSubmitBtn.disabled = true;
      document.getElementById("teacher-scoring-subtitle").textContent = "請先選擇左側組別";
      return;
    }

    teacherSubmitBtn.disabled = false;
    const existing = state.teacherScores[activeTeacher]?.[tid];
    document.getElementById("teacher-scoring-subtitle").textContent =
      `教師【${activeTeacher}】評分【${getTeamName(tid)}】${existing ? "（修改先前評分）" : ""}`;

    if (existing) {
      setCriteriaValues("teacher", existing.scores, updateTeacherPreviewTotal);
      document.getElementById("teacher-comment").value = existing.comment || "";
    } else {
      setCriteriaValues("teacher", null, updateTeacherPreviewTotal);
      document.getElementById("teacher-comment").value = "";
    }
  }

  function renderTeacherHistory() {
    const listEl = document.getElementById("teacher-history-list");
    if (!activeTeacher) return;
    const myScores = state.teacherScores[activeTeacher] || {};
    const entries = Object.entries(myScores);
    if (entries.length === 0) {
      listEl.className = "history-list empty-state";
      listEl.textContent = `${activeTeacher} 尚未送出任何評分紀錄`;
      return;
    }
    listEl.className = "history-list";
    listEl.innerHTML = entries
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map(
        ([tid, rec]) => `
        <div class="history-item">
          <div class="history-top">
            <span>${escapeHtml(getTeamName(tid))}</span>
            <span class="history-score">${safeScore(rec.total)} 分</span>
          </div>
          <div class="history-meta">
            難度 ${safeCriterion(rec.scores?.difficulty)} · 色彩 ${safeCriterion(rec.scores?.color)} · 整體 ${safeCriterion(rec.scores?.overall)} · 創意 ${safeCriterion(rec.scores?.creativity)}
          </div>
          ${rec.comment ? `<div class="history-meta mt-xs">評語：${escapeHtml(rec.comment)}</div>` : ""}
        </div>
      `
      )
      .join("");
  }

  teacherTargetSelect.addEventListener("change", handleTeacherTargetChange);

  document.getElementById("teacher-score-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!activeTeacher) return;
    const tid = Number(teacherTargetSelect.value);
    if (!tid) return;

    const { scores, total } = readCriteriaValues("teacher");
    const comment = document.getElementById("teacher-comment").value.trim();
    const record = {
      scores,
      total,
      comment,
      updatedAt: new Date().toISOString(),
    };

    if (isLiveBackend) {
      try {
        await apiPost("/api/score/teacher", {
          teacherName: activeTeacher,
          teamId: tid,
          record,
        });
        handleTeacherTargetChange();
        showToast(`已即時同步教師評分：「${getTeamName(tid)}」${total} 分`, "success");
        return;
      } catch (err) {
        showToast(`即時同步失敗：${err.message}`, "error");
        return;
      }
    }

    if (!state.teacherScores[activeTeacher]) state.teacherScores[activeTeacher] = {};
    state.teacherScores[activeTeacher][tid] = record;
    saveState();
    populateTeacherTeams();
    handleTeacherTargetChange();
    renderTeacherHistory();
    showToast(`已儲存教師評分：「${getTeamName(tid)}」${total} 分`, "success");
  });

  // ==================== 3.5 抗震力學評分（教師限定，震度 70% ＋ 高度 30% 分開加權相加） ====================
  const seismicLoginCard = document.getElementById("seismic-login-card");
  const seismicWorkspace = document.getElementById("seismic-workspace");
  const seismicTargetSelect = document.getElementById("seismic-target-team");
  const seismicIntensityInput = document.getElementById("seismic-intensity");
  const seismicHeightInput = document.getElementById("seismic-height");
  const seismicCommentInput = document.getElementById("seismic-comment");
  const seismicSubmitBtn = document.getElementById("seismic-submit-btn");

  function getSeismicExtremes(excludeTeamId = null, extraIntensity = null, extraHeight = null) {
    let maxIntensity = 0;
    let maxHeight = 0;
    Object.entries(state.seismicScores || {}).forEach(([tid, rec]) => {
      if (excludeTeamId !== null && Number(tid) === Number(excludeTeamId)) return;
      if (!rec) return;
      maxIntensity = Math.max(maxIntensity, safeNum(rec.intensity, 0));
      maxHeight = Math.max(maxHeight, safeNum(rec.height, 0));
    });
    if (extraIntensity !== null) maxIntensity = Math.max(maxIntensity, safeNum(extraIntensity, 0));
    if (extraHeight !== null) maxHeight = Math.max(maxHeight, safeNum(extraHeight, 0));
    return { maxIntensity, maxHeight };
  }

  function computeSeismicBreakdown(intensity, height, maxIntensity, maxHeight) {
    const s = Math.max(0, safeNum(intensity, 0));
    const h = Math.max(0, safeNum(height, 0));
    const intensityScore = maxIntensity > 0 ? Number(((s / maxIntensity) * 100).toFixed(2)) : 0;
    const heightScore = maxHeight > 0 ? Number(((h / maxHeight) * 100).toFixed(2)) : 0;
    const total = Number((intensityScore * SEISMIC_WEIGHT_INTENSITY + heightScore * SEISMIC_WEIGHT_HEIGHT).toFixed(2));
    return { intensityScore, heightScore, total, maxIntensity, maxHeight };
  }

  function getSeismicBreakdown(teamId) {
    const rec = state.seismicScores?.[teamId] || null;
    if (!rec) return null;
    const { maxIntensity, maxHeight } = getSeismicExtremes();
    return computeSeismicBreakdown(rec.intensity, rec.height, maxIntensity, maxHeight);
  }

  function getNormalizedSeismicScore(teamId) {
    const bd = getSeismicBreakdown(teamId);
    return bd ? bd.total : null;
  }

  function unlockSeismicTab() {
    isSeismicUnlocked = true;
    seismicLoginCard.classList.add("hidden");
    seismicWorkspace.classList.remove("hidden");
    populateSeismicTeams();
    renderSeismicOverview();
  }

  function lockSeismicTab() {
    isSeismicUnlocked = false;
    seismicWorkspace.classList.add("hidden");
    seismicLoginCard.classList.remove("hidden");
    document.getElementById("seismic-password").value = "";
    document.getElementById("seismic-progress-chip").textContent = "🔒 教師限定";
  }

  document.getElementById("seismic-login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pwd = document.getElementById("seismic-password").value;
    const errEl = document.getElementById("seismic-login-error");
    const submitBtn = e.target.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = "伺服器驗證中...";
    try {
      await signInTeacherWithFirebase(pwd);
      errEl.classList.add("hidden");
      document.getElementById("seismic-password").value = "";
      await pollServerState(true);
      unlockSeismicTab();
      showToast("已通過教師驗證，進入抗震力學評分系統", "success");
    } catch (err) {
      errEl.textContent = err.message || "密碼錯誤，請確認教師密碼。";
      errEl.classList.remove("hidden");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "驗證並進入抗震評分";
    }
  });

  document.getElementById("seismic-lock-btn").addEventListener("click", () => {
    lockSeismicTab();
    if (!hasAnyTeacherPanelOpen()) {
      signOutTeacherSession();
      pollServerState(true);
    }
    showToast("已鎖定抗震力學評分", "info");
  });

  function readSeismicFormValues() {
    const intensity = Math.max(0, Math.min(1000, safeNum(seismicIntensityInput.value, 0)));
    const height = Math.max(0, Math.min(200, safeNum(seismicHeightInput.value, 0)));
    return { intensity, height };
  }

  function updateSeismicPreview() {
    const v = readSeismicFormValues();
    const editingTid = Number(seismicTargetSelect.value) || null;
    const { maxIntensity, maxHeight } = getSeismicExtremes(editingTid, v.intensity, v.height);
    const bd = computeSeismicBreakdown(v.intensity, v.height, maxIntensity, maxHeight);

    document.getElementById("seismic-s-badge").textContent = `${v.intensity} 級`;
    document.getElementById("seismic-h-badge").textContent = `${v.height.toFixed(1)} cm`;
    document.getElementById("seismic-formula-detail").textContent =
      `震度 (${v.intensity}/${maxIntensity || 0}→${bd.intensityScore.toFixed(1)})×70% ＋ 高度 (${v.height.toFixed(1)}/${maxHeight.toFixed(1)}→${bd.heightScore.toFixed(1)})×30%`;
    document.getElementById("seismic-preview-raw").textContent = `${bd.total.toFixed(2)} 分`;

    document.querySelectorAll("#seismic-s-presets .preset-btn").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.s) === v.intensity);
    });
  }

  document.querySelectorAll("#seismic-s-presets .preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      seismicIntensityInput.value = btn.dataset.s;
      updateSeismicPreview();
    });
  });

  [seismicIntensityInput, seismicHeightInput].forEach((el) => {
    el.addEventListener("input", updateSeismicPreview);
    el.addEventListener("change", updateSeismicPreview);
  });

  function populateSeismicTeams() {
    if (!isSeismicUnlocked) return;
    const prev = seismicTargetSelect.value;

    seismicTargetSelect.innerHTML =
      `<option value="">-- 請選擇要登錄抗震成績的組別 --</option>` +
      state.teams
        .map((t) => {
          const rec = state.seismicScores?.[t.id];
          const bd = rec ? getSeismicBreakdown(t.id) : null;
          const done = rec ? ` ✓ (${bd.total.toFixed(1)}分｜${rec.intensity}級·${rec.height}cm)` : "";
          return `<option value="${safeNum(t.id)}">${escapeHtml(t.name)}${done}</option>`;
        })
        .join("");
    if (prev) seismicTargetSelect.value = prev;

    const chips = document.getElementById("seismic-team-chips");
    chips.innerHTML = state.teams
      .map((t) => {
        const rec = state.seismicScores?.[t.id];
        const bd = rec ? getSeismicBreakdown(t.id) : null;
        const isActive = Number(seismicTargetSelect.value) === t.id;
        return `
          <button type="button" class="team-chip ${rec ? "scored" : ""} ${isActive ? "active" : ""}" data-team="${safeNum(t.id)}">
            <strong>${escapeHtml(t.name)}</strong>
            <span class="team-chip-status">${rec ? `${bd.total.toFixed(1)} 分（${rec.intensity}級 · ${rec.height}cm）` : "待測試"}</span>
          </button>
        `;
      })
      .join("");

    chips.querySelectorAll(".team-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        seismicTargetSelect.value = chip.dataset.team;
        handleSeismicTargetChange();
      });
    });
  }

  function handleSeismicTargetChange() {
    if (!isSeismicUnlocked) return;
    const tid = Number(seismicTargetSelect.value);
    document.querySelectorAll("#seismic-team-chips .team-chip").forEach((c) => {
      c.classList.toggle("active", Number(c.dataset.team) === tid);
    });

    if (!tid) {
      seismicSubmitBtn.disabled = true;
      document.getElementById("seismic-scoring-subtitle").textContent = "請先選擇左側受測組別";
      updateSeismicPreview();
      return;
    }
    seismicSubmitBtn.disabled = false;
    const existing = state.seismicScores?.[tid];
    document.getElementById("seismic-scoring-subtitle").textContent =
      `正在登錄【${getTeamName(tid)}】抗震力學數據${existing ? "（修改先前紀錄）" : ""}`;

    if (existing) {
      seismicIntensityInput.value = safeNum(existing.intensity, 3);
      seismicHeightInput.value = safeNum(existing.height, 15);
      seismicCommentInput.value = existing.comment || "";
    } else {
      seismicIntensityInput.value = 3;
      seismicHeightInput.value = 15;
      seismicCommentInput.value = "";
    }
    updateSeismicPreview();
  }

  seismicTargetSelect.addEventListener("change", handleSeismicTargetChange);

  function renderSeismicOverview() {
    const chip = document.getElementById("seismic-progress-chip");
    if (!isSeismicUnlocked) {
      chip.textContent = "🔒 教師限定";
      return;
    }
    const doneCount = Object.keys(state.seismicScores || {}).length;
    chip.textContent = `已完成 ${doneCount} / ${TEAM_COUNT} 組`;

    const { maxIntensity, maxHeight } = getSeismicExtremes();
    const maxSummaryEl = document.getElementById("seismic-max-summary");
    if (maxSummaryEl) {
      maxSummaryEl.textContent =
        doneCount > 0
          ? `目前全場最高：震度 ${maxIntensity} 級（＝100分）｜高度 ${maxHeight.toFixed(1)} cm（＝100分）`
          : "尚未登錄測試數據";
    }

    const list = state.teams
      .map((t) => {
        const rec = state.seismicScores?.[t.id] || null;
        const bd = rec ? computeSeismicBreakdown(rec.intensity, rec.height, maxIntensity, maxHeight) : null;
        return { team: t, rec, bd };
      })
      .sort((a, b) => (safeNum(b.bd?.total, -1) - safeNum(a.bd?.total, -1)) || (safeNum(b.rec?.intensity, -1) - safeNum(a.rec?.intensity, -1)) || (a.team.id - b.team.id));

    const grid = document.getElementById("seismic-overview-grid");
    grid.innerHTML = list
      .map(({ team, rec, bd }) => `
        <div class="overview-card ${rec ? "done" : ""}" data-team="${safeNum(team.id)}">
          <div class="history-top">
            <span>${escapeHtml(team.name)}</span>
            <span class="history-score">${bd ? `${bd.total.toFixed(2)} 分` : "—"}</span>
          </div>
          <div class="history-meta">${rec ? `震度 ${rec.intensity} 級 (${bd.intensityScore.toFixed(0)}分×70%) · 高度 ${rec.height}cm (${bd.heightScore.toFixed(0)}分×30%)` : "尚未進行振動台測試"}</div>
        </div>
      `)
      .join("");

    grid.querySelectorAll(".overview-card").forEach((card) => {
      card.addEventListener("click", () => {
        seismicTargetSelect.value = card.dataset.team;
        handleSeismicTargetChange();
      });
    });
  }

  document.getElementById("seismic-score-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!isSeismicUnlocked) return;
    const tid = Number(seismicTargetSelect.value);
    if (!tid) return;

    const vals = readSeismicFormValues();
    const comment = seismicCommentInput.value.trim();
    const record = {
      ...vals,
      comment,
      updatedAt: new Date().toISOString(),
    };

    if (isLiveBackend) {
      try {
        await apiPost("/api/score/seismic", { teamId: tid, record });
        handleSeismicTargetChange();
        const scoreNow = getNormalizedSeismicScore(tid);
        showToast(`已即時同步「${getTeamName(tid)}」抗震成績（${vals.intensity}級 · ${vals.height}cm → ${safeNum(scoreNow).toFixed(1)}分）`, "success");
        return;
      } catch (err) {
        showToast(`即時同步失敗：${err.message}`, "error");
        return;
      }
    }

    state.seismicScores[tid] = record;
    saveState();
    populateSeismicTeams();
    handleSeismicTargetChange();
    renderSeismicOverview();
    renderResults();
    const scoreNow = getNormalizedSeismicScore(tid);
    showToast(`已儲存「${getTeamName(tid)}」抗震成績（${vals.intensity}級 · ${vals.height}cm → ${safeNum(scoreNow).toFixed(1)}分）`, "success");
  });

  // ==================== 4. Teacher Backend: Results, Awards & Reveal ====================
  const resultsLoginCard = document.getElementById("results-login-card");
  const resultsWorkspace = document.getElementById("results-workspace");

  function unlockResultsBackend() {
    isBackendUnlocked = true;
    resultsLoginCard.classList.add("hidden");
    resultsWorkspace.classList.remove("hidden");
    loadTeamCodesForTeacher();
    renderResults();
  }

  function lockResultsBackend() {
    isBackendUnlocked = false;
    teacherTeamCodes = {};
    resultsWorkspace.classList.add("hidden");
    resultsLoginCard.classList.remove("hidden");
    document.getElementById("results-password").value = "";
  }

  function buildTeamShareUrl(teamId, code) {
    const base = `${window.location.origin}${window.location.pathname}`;
    return `${base}?team=${encodeURIComponent(teamId)}&code=${encodeURIComponent(code)}`;
  }

  function generateRandomCode(len = 6) {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = new Uint8Array(len);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => chars[b % chars.length]).join("");
  }

  async function loadTeamCodesForTeacher() {
    const grid = document.getElementById("team-codes-grid");
    if (!grid) return;
    if (!activeFirebaseUrl || !isTeacherAuthenticated()) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">連線至 Firebase 並完成教師登入後可檢視與產生 11 組防冒充代碼。</div>`;
      return;
    }
    try {
      const token = await getFirebaseToken(true);
      const res = await fetch(`${activeFirebaseUrl}/teamCodes.json?auth=${encodeURIComponent(token)}&t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const raw = await res.json();
      teacherTeamCodes = normalizeMap(raw, false, false);
      renderTeamCodesGrid();
    } catch (err) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">無法載入組別代碼（${escapeHtml(err.message)}）</div>`;
    }
  }

  async function regenerateAllTeamCodes() {
    if (!activeFirebaseUrl || !isTeacherAuthenticated()) {
      showToast("需要教師登入並連線至 Firebase 才能重新產生代碼", "error");
      return;
    }
    if (!confirm("確定要重新產生全部 11 組的新代碼嗎？原本發出的舊代碼與舊 QR Code 將立即失效！")) {
      return;
    }
    try {
      const token = await getFirebaseToken(true);
      const newCodes = {};
      const newLookup = {};
      for (let i = 1; i <= TEAM_COUNT; i++) {
        const c = generateRandomCode(6);
        newCodes[String(i)] = c;
        newLookup[`${i}_${c}`] = true;
      }
      const r1 = await fetch(`${activeFirebaseUrl}/teamCodes.json?auth=${encodeURIComponent(token)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newCodes),
      });
      const r2 = await fetch(`${activeFirebaseUrl}/teamCodeLookup.json?auth=${encodeURIComponent(token)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newLookup),
      });
      if (!r1.ok || !r2.ok) throw new Error("寫入新代碼失敗");
      teacherTeamCodes = newCodes;
      renderTeamCodesGrid();
      showToast("已重新產生 11 組全新防冒充代碼！", "success");
    } catch (err) {
      showToast(`重新產生失敗：${err.message}`, "error");
    }
  }

  function renderTeamCodesGrid() {
    const grid = document.getElementById("team-codes-grid");
    if (!grid) return;
    grid.innerHTML = state.teams
      .map((t) => {
        const code = String(teacherTeamCodes[String(t.id)] || "尚未產生");
        return `
          <div class="team-code-card">
            <div style="font-weight:700;font-size:13px;">${safeNum(t.id)}. ${escapeHtml(t.name)}</div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <span class="team-code-pill">${escapeHtml(code)}</span>
              <button type="button" class="btn btn-outline copy-team-link-btn" data-team="${safeNum(t.id)}" style="padding:6px 10px;font-size:12px;">📋 複製連結</button>
            </div>
          </div>
        `;
      })
      .join("");

    grid.querySelectorAll(".copy-team-link-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const tid = btn.dataset.team;
        const code = teacherTeamCodes[String(tid)];
        if (!code) return;
        const link = buildTeamShareUrl(tid, code);
        try {
          await navigator.clipboard.writeText(link);
          showToast(`已複製【${getTeamName(tid)}】專屬驗證連結！`, "success");
        } catch {
          prompt(`【${getTeamName(tid)}】專屬連結：`, link);
        }
      });
    });
  }

  document.getElementById("regen-team-codes-btn").addEventListener("click", regenerateAllTeamCodes);
  document.getElementById("print-team-qr-btn").addEventListener("click", () => {
    if (Object.keys(teacherTeamCodes).length === 0) {
      showToast("尚未載入組別代碼，請稍候再試", "error");
      return;
    }
    const cardsHtml = state.teams
      .map((t) => {
        const code = String(teacherTeamCodes[String(t.id)] || "");
        const link = buildTeamShareUrl(t.id, code);
        const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(link)}`;
        return `
          <div class="qr-card">
            <div class="qr-title">${safeNum(t.id)}. ${escapeHtml(t.name)}</div>
            <img src="${qrSrc}" alt="QR Code" width="160" height="160" />
            <div class="qr-code">專屬代碼：<strong>${escapeHtml(code)}</strong></div>
            <div class="qr-hint">掃描後自動登入本組，不可代評他組</div>
          </div>
        `;
      })
      .join("");
    const win = window.open("", "_blank");
    if (!win) {
      showToast("請允許瀏覽器彈出視窗以列印 QR Code 小卡", "error");
      return;
    }
    win.document.write(`<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="UTF-8"><title>11 組防冒充 QR Code 小卡</title>
      <style>
        body { font-family: "Noto Sans TC", sans-serif; margin: 16px; color: #3d2314; }
        h1 { font-size: 20px; text-align: center; margin-bottom: 16px; }
        .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
        .qr-card { border: 2px dashed #b98b6c; border-radius: 12px; padding: 12px; text-align: center; page-break-inside: avoid; }
        .qr-title { font-weight: 800; font-size: 13px; min-height: 36px; display: flex; align-items: center; justify-content: center; margin-bottom: 6px; }
        .qr-code { margin-top: 6px; font-size: 14px; }
        .qr-code strong { font-family: monospace; font-size: 18px; letter-spacing: 0.12em; background: #3d2314; color: #fde68a; padding: 2px 8px; border-radius: 6px; }
        .qr-hint { font-size: 11px; color: #7a6252; margin-top: 4px; }
        @media print { .no-print { display: none; } }
      </style></head><body>
      <div class="no-print" style="text-align:center;margin-bottom:12px;"><button onclick="window.print()" style="padding:8px 18px;font-size:15px;cursor:pointer;">🖨️ 立即列印 / 存成 PDF</button></div>
      <h1>三分力學七分甜｜薑餅屋競賽 11 組防冒充評分 QR Code</h1>
      <div class="grid">${cardsHtml}</div></body></html>`);
    win.document.close();
  });

  document.getElementById("results-login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pwd = document.getElementById("results-password").value;
    const errEl = document.getElementById("results-login-error");
    const submitBtn = e.target.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = "伺服器驗證中...";
    try {
      await signInTeacherWithFirebase(pwd);
      errEl.classList.add("hidden");
      document.getElementById("results-password").value = "";
      await pollServerState(true);
      unlockResultsBackend();
      showToast("已通過伺服器驗證並解鎖教師後台", "success");
    } catch (err) {
      errEl.textContent = err.message || "密碼錯誤，請輸入正確的教師後台密碼。";
      errEl.classList.remove("hidden");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "解鎖教師後台";
    }
  });

  document.getElementById("results-lock-btn").addEventListener("click", () => {
    lockResultsBackend();
    if (!hasAnyTeacherPanelOpen()) {
      signOutTeacherSession();
      pollServerState(true);
    }
    showToast("已鎖定教師後台", "info");
  });

  function getAwardInfo(rank) {
    if (rank === 1) return { label: "🥇 第一名", tier: "top1", tierTitle: "🥇 第一名（冠軍）", badgeClass: "award-top1" };
    if (rank === 2) return { label: "🥈 第二名", tier: "top2", tierTitle: "🥈 第二名（亞軍）", badgeClass: "award-top2" };
    if (rank === 3) return { label: "🥉 第三名", tier: "top3", tierTitle: "🥉 第三名（季軍）", badgeClass: "award-top3" };
    if (rank >= 4 && rank <= 7) return { label: "🌟 優勝", tier: "merit", tierTitle: "🌟 優勝（4 名）", badgeClass: "award-merit" };
    return { label: "🎖️ 佳作", tier: "honorable", tierTitle: "🎖️ 佳作（4 名）", badgeClass: "award-honorable" };
  }

  // 計分模式切換（美感 100% / 三分力學七分甜 30%+70% / 純抗震 100%）
  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      rankingMode = btn.dataset.rankMode || "aesthetic";
      document.querySelectorAll(".mode-btn").forEach((b) => b.classList.toggle("active", b === btn));
      const descEl = document.getElementById("ranking-mode-desc");
      const colHeader = document.getElementById("results-total-col-header");
      if (rankingMode === "combined") {
        descEl.textContent = "三分力學七分甜綜合模式：抗震力學 30% ＋ 美感外觀（學生20%+AI20%+教師60%）70%";
        colHeader.textContent = "綜合總分 (30%+70%)";
      } else if (rankingMode === "seismic") {
        descEl.textContent = "純抗震力學模式：通過震度 70% ＋ 作品高度 30%（各自換算滿分 100 分加權相加）";
        colHeader.textContent = "抗震總分";
      } else {
        descEl.textContent = "美感外觀 100%（學生 20% + AI 20% + 教師 60%），抗震力學並列參考";
        colHeader.textContent = "加權總分";
      }
      renderResults();
    });
  });

  function getRankedSummaries(mode = rankingMode) {
    const summaries = state.teams.map((t) => computeTeamSummary(t.id, mode));
    // 排序規則：1. 主成績（小數後兩位） 2. 同分以教師評分平均（或抗震原始分）為第二依據 3. 兩者皆同則真正「並列名次」
    const keyTotal = (s) => Math.round(safeNum(s.weightedTotal) * 100);
    const keyTieBreaker = (s) => {
      if (mode === "seismic") {
        // 同分時以「承受較高震度」優先，兩者皆同則並列
        return s.seismicRec ? Math.round(safeNum(s.seismicRec.intensity) * 100) : -1;
      }
      return s.teacherAvg !== null ? Math.round(safeNum(s.teacherAvg) * 100) : -1;
    };

    summaries.sort((a, b) => {
      const diffTotal = keyTotal(b) - keyTotal(a);
      if (diffTotal !== 0) return diffTotal;
      const diffTie = keyTieBreaker(b) - keyTieBreaker(a);
      if (diffTie !== 0) return diffTie;
      return a.teamId - b.teamId;
    });

    const ranked = [];
    for (let i = 0; i < summaries.length; i++) {
      const curr = summaries[i];
      const prev = i > 0 ? ranked[i - 1] : null;
      const sameTotal = prev !== null && keyTotal(curr) === keyTotal(prev);
      const sameTie = prev !== null && keyTieBreaker(curr) === keyTieBreaker(prev);

      let rank = i + 1;
      let isTie = false;
      let tieBrokenByTeacher = false;

      if (sameTotal && sameTie) {
        rank = prev.rank;
        isTie = true;
        prev.isTie = true;
      } else if (sameTotal && !sameTie) {
        tieBrokenByTeacher = true;
        prev.tieBrokenByTeacher = true;
      }

      ranked.push({
        ...curr,
        rank,
        isTie,
        tieBrokenByTeacher,
        award: getAwardInfo(rank),
      });
    }
    return ranked;
  }

  function computeTeamSummary(teamId, mode = rankingMode) {
    // 學生評分平均
    const studentList = [];
    Object.entries(state.studentScores).forEach(([fromId, targets]) => {
      if (Number(fromId) !== teamId && targets[teamId]) {
        studentList.push({ fromId: Number(fromId), ...targets[teamId] });
      }
    });
    const studentAvg =
      studentList.length > 0
        ? studentList.reduce((acc, r) => acc + safeScore(r.total), 0) / studentList.length
        : null;

    // AI 美感評分
    const aiRec = state.aiScores[teamId] || null;
    const aiScore = aiRec ? safeScore(aiRec.total) : null;

    // 教師評分平均
    const teacherList = [];
    Object.entries(state.teacherScores).forEach(([teacherName, targets]) => {
      if (targets[teamId]) {
        teacherList.push({ teacherName, ...targets[teamId] });
      }
    });
    const teacherAvg =
      teacherList.length > 0
        ? teacherList.reduce((acc, r) => acc + safeScore(r.total), 0) / teacherList.length
        : null;

    const aestheticTotal =
      (studentAvg ?? 0) * WEIGHTS.student +
      (aiScore ?? 0) * WEIGHTS.ai +
      (teacherAvg ?? 0) * WEIGHTS.teacher;

    // 抗震力學（震度 70% ＋ 高度 30%，各自依全場最高值換算為滿分 100 分）
    const seismicRec = state.seismicScores?.[teamId] || null;
    const seismicBreakdown = getSeismicBreakdown(teamId);
    const seismicNorm = seismicBreakdown ? seismicBreakdown.total : null;

    let weightedTotal = aestheticTotal;
    if (mode === "combined") {
      weightedTotal = (seismicNorm ?? 0) * 0.3 + aestheticTotal * 0.7;
    } else if (mode === "seismic") {
      weightedTotal = seismicNorm ?? 0;
    }

    const isComplete =
      mode === "seismic"
        ? seismicRec !== null
        : mode === "combined"
          ? studentAvg !== null && aiScore !== null && teacherAvg !== null && seismicRec !== null
          : studentAvg !== null && aiScore !== null && teacherAvg !== null;

    return {
      teamId,
      name: getTeamName(teamId),
      studentAvg,
      studentList,
      aiScore,
      aiRec,
      teacherAvg,
      teacherList,
      aestheticTotal,
      seismicRec,
      seismicBreakdown,
      seismicNorm,
      weightedTotal,
      isComplete,
    };
  }

  function renderTeamNamesEditor() {
    const container = document.getElementById("team-names-editor");
    container.innerHTML = state.teams
      .map(
        (t) => `
      <div>
        <label class="field-label" for="edit-team-${safeNum(t.id)}">組別 ${safeNum(t.id)}</label>
        <input type="text" id="edit-team-${safeNum(t.id)}" class="text-input" value="${escapeHtml(t.name)}" data-team-id="${safeNum(t.id)}" />
      </div>
    `
      )
      .join("");

    container.querySelectorAll("input").forEach((input) => {
      input.addEventListener("change", async () => {
        const tid = Number(input.dataset.teamId);
        const val = input.value.trim() || `第 ${tid} 組`;
        const team = state.teams.find((t) => t.id === tid);
        if (team) {
          team.name = val;
          if (isLiveBackend) {
            try {
              await apiPost("/api/teams", { teams: state.teams });
              showToast(`已即時更新組別名稱為「${val}」`, "success");
              return;
            } catch (err) {
              showToast(`更新失敗：${err.message}`, "error");
            }
          }
          saveState();
          populateStudentOwnTeams();
          populateStudentTargetTeams(studentOwnSelect.value);
          populateAiTeams();
          populateTeacherTeams();
          populateSeismicTeams();
          renderSeismicOverview();
          renderResults();
          showToast(`已更新組別名稱為「${val}」`, "success");
        }
      });
    });
  }

  function renderResults() {
    if (!isBackendUnlocked) return;
    renderTeamNamesEditor();
    const summaries = getRankedSummaries();

    const medals = ["🥇", "🥈", "🥉"];
    document.getElementById("podium-section").innerHTML = summaries
      .slice(0, 3)
      .map(
        (s, idx) => `
        <div class="podium-card rank-${Math.min(3, safeNum(s.rank, idx + 1))}">
          <div class="podium-medal">${medals[Math.min(2, Math.max(0, safeNum(s.rank, idx + 1) - 1))]}</div>
          <div>
            <div class="hint-text">第 ${safeNum(s.rank)} 名${s.isTie ? "（並列）" : ""}${s.tieBrokenByTeacher ? (rankingMode === "seismic" ? " · 同分比震度" : " · 同分比教師分") : ""}</div>
            <div class="podium-team">${escapeHtml(s.name)}</div>
            <div class="podium-score">${safeNum(s.weightedTotal).toFixed(2)} 分</div>
          </div>
        </div>
      `
      )
      .join("");

    const tbody = document.getElementById("results-tbody");
    tbody.innerHTML = summaries
      .map((s) => {
        const stText = s.studentAvg !== null ? `${s.studentAvg.toFixed(1)} (${s.studentList.length}票)` : "待評分";
        const aiText = s.aiScore !== null ? `${s.aiScore.toFixed(1)}` : "待評分";
        const tcText = s.teacherAvg !== null ? `${s.teacherAvg.toFixed(1)} (${s.teacherList.length}位)` : "待評分";
        const seiText = s.seismicRec !== null ? `${safeNum(s.seismicNorm).toFixed(1)} (${s.seismicRec.intensity}級/${s.seismicRec.height}cm)` : "待測試";
        const tieTag = s.isTie
          ? `<span class="tie-badge">並列</span>`
          : (s.tieBrokenByTeacher ? `<span class="tie-badge">${rankingMode === "seismic" ? "比震度" : "比教師分"}</span>` : "");
        return `
          <tr data-team-id="${safeNum(s.teamId)}">
            <td><strong>#${safeNum(s.rank)}</strong>${tieTag}</td>
            <td><span class="award-badge ${escapeHtml(s.award.badgeClass)}">${escapeHtml(s.award.label)}</span></td>
            <td><strong>${escapeHtml(s.name)}</strong></td>
            <td>${escapeHtml(stText)}</td>
            <td>${escapeHtml(aiText)}</td>
            <td>${escapeHtml(tcText)}</td>
            <td>${escapeHtml(seiText)}</td>
            <td class="score-cell-main">${safeNum(s.weightedTotal).toFixed(2)}</td>
            <td>
              <span class="status-pill ${s.isComplete ? "status-complete" : "status-partial"}">
                ${s.isComplete ? "已完成" : "評分中"}
              </span>
            </td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll("tr").forEach((row) => {
      row.addEventListener("click", () => openTeamModal(Number(row.dataset.teamId)));
    });
  }

  // ==================== 5. 獨立成績揭曉頒獎系統（佳作4→優勝4→第3、2、1名） ====================
  const revealLoginCard = document.getElementById("reveal-login-card");
  const revealWorkspace = document.getElementById("reveal-workspace");
  const revealOverlay = document.getElementById("reveal-overlay");
  const revealNextBtn = document.getElementById("reveal-next-btn");
  const revealBatchBtn = document.getElementById("reveal-batch-btn");
  const revealShowScoreCheckbox = document.getElementById("reveal-show-score");
  const revealSoundCheckbox = document.getElementById("reveal-sound-toggle");
  // 典禮交響樂音效引擎（柔和弦樂鋪底 + 3 秒懸念前奏 + 溫潤華麗頒獎樂，無刺耳雜訊）
  const CeremonyAudio = (() => {
    let ctx = null;
    let masterGain = null;
    let activeNodes = [];

    function getCtx() {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!ctx) {
        ctx = new AudioCtx();
        masterGain = ctx.createGain();
        masterGain.gain.value = 0.85;
        // 柔和壓縮器避免破音
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.ratio.value = 4;
        masterGain.connect(comp);
        comp.connect(ctx.destination);
      }
      if (ctx.state === "suspended") ctx.resume();
      return ctx;
    }

    function track(node) {
      activeNodes.push(node);
      return node;
    }

    function stopAll() {
      activeNodes.forEach((n) => {
        try { n.stop(); } catch {}
      });
      activeNodes = [];
    }

    // 柔和弦樂／法國號合奏音色（溫暖低通濾波，完全不刺耳）
    function playWarmPad(audioCtx, freq, startTime, duration, volume = 0.09) {
      const osc1 = track(audioCtx.createOscillator());
      const osc2 = track(audioCtx.createOscillator());
      const filter = audioCtx.createBiquadFilter();
      const gain = audioCtx.createGain();

      osc1.type = "triangle";
      osc2.type = "sine";
      osc1.frequency.setValueAtTime(freq, startTime);
      osc2.frequency.setValueAtTime(freq * 2, startTime); // 柔和八度泛音

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(900, startTime);
      filter.frequency.linearRampToValueAtTime(1450, startTime + Math.min(0.4, duration * 0.4));
      filter.frequency.linearRampToValueAtTime(750, startTime + duration);

      const attack = Math.min(0.28, duration * 0.3);
      const release = Math.min(0.45, duration * 0.4);
      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(volume, startTime + attack);
      gain.gain.setValueAtTime(volume * 0.85, startTime + Math.max(attack, duration - release));
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      const g2 = audioCtx.createGain();
      g2.gain.value = 0.28;
      osc1.connect(filter);
      osc2.connect(g2);
      g2.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);

      osc1.start(startTime);
      osc2.start(startTime);
      osc1.stop(startTime + duration + 0.05);
      osc2.stop(startTime + duration + 0.05);
    }

    // 溫潤鋼琴／豎琴音色（清澈典雅）
    function playHarpNote(audioCtx, freq, startTime, duration = 1.4, volume = 0.11) {
      const osc = track(audioCtx.createOscillator());
      const harmonic = track(audioCtx.createOscillator());
      const gain = audioCtx.createGain();
      const hGain = audioCtx.createGain();

      osc.type = "sine";
      harmonic.type = "triangle";
      osc.frequency.setValueAtTime(freq, startTime);
      harmonic.frequency.setValueAtTime(freq * 2, startTime);

      hGain.gain.setValueAtTime(0.22, startTime);
      hGain.gain.exponentialRampToValueAtTime(0.001, startTime + Math.min(0.35, duration));

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(volume, startTime + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      osc.connect(gain);
      harmonic.connect(hGain);
      hGain.connect(gain);
      gain.connect(masterGain);

      osc.start(startTime);
      harmonic.start(startTime);
      osc.stop(startTime + duration + 0.04);
      harmonic.stop(startTime + duration + 0.04);
    }

    // 柔和低音定音鼓（典禮心跳節奏）
    function playSoftTimpani(audioCtx, freq, startTime, volume = 0.16) {
      const osc = track(audioCtx.createOscillator());
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq * 1.18, startTime);
      osc.frequency.exponentialRampToValueAtTime(freq, startTime + 0.09);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(volume, startTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.55);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(startTime);
      osc.stop(startTime + 0.6);
    }

    // 第一段：約 3 秒的頒獎懸念前奏音樂（弦樂漸強 + 心跳定音鼓 + 豎琴上行）
    function playSuspenseMusic(durationSec = 3.0) {
      if (!revealSoundCheckbox || !revealSoundCheckbox.checked) return;
      const audioCtx = getCtx();
      if (!audioCtx) return;
      stopAll();
      const now = audioCtx.currentTime;

      // 弦樂屬七懸置和弦鋪底（G2 - D3 - G3 - B3 - D4，營造典禮屏息感）
      [98.0, 146.83, 196.0, 246.94, 293.66].forEach((f, i) => {
        playWarmPad(audioCtx, f, now, durationSec, i < 2 ? 0.08 : 0.055);
      });

      // 穩重定音鼓脈動（每 0.5 秒一下，最後 0.6 秒微加速）
      const beats = [0.0, 0.55, 1.1, 1.65, 2.15, 2.5, 2.75];
      beats.forEach((dt, idx) => {
        const vol = 0.10 + (idx / beats.length) * 0.10;
        playSoftTimpani(audioCtx, idx % 2 === 0 ? 98.0 : 146.83, now + dt, vol);
      });

      // 典雅豎琴／鋼片琴上行樂句（3 秒精準收在屬音等待揭曉）
      const arpeggio = [
        [293.66, 0.10], // D4
        [392.00, 0.45], // G4
        [440.00, 0.80], // A4
        [493.88, 1.15], // B4
        [587.33, 1.50], // D5
        [659.25, 1.85], // E5
        [739.99, 2.20], // F#5
        [783.99, 2.55], // G5
        [880.00, 2.80], // A5
      ];
      arpeggio.forEach(([f, dt]) => {
        playHarpNote(audioCtx, f, now + dt, 1.1, 0.09);
      });
    }

    // 第二段：揭曉瞬間的華麗交響頒獎樂（第 1、2、3 名各自專屬不同調性與旋律！）
    function playAwardTheme(level = "standard") {
      if (!revealSoundCheckbox || !revealSoundCheckbox.checked) return;
      const audioCtx = getCtx();
      if (!audioCtx) return;
      stopAll();
      const now = audioCtx.currentTime;

      if (level === "rank1" || level === "grand") {
        // 🥇 第一名（冠軍）：C 大調盛大金馬壓軸交響主題（~5.6 秒）
        playSoftTimpani(audioCtx, 130.81, now, 0.24);
        playSoftTimpani(audioCtx, 196.0, now + 1.5, 0.20);
        playSoftTimpani(audioCtx, 130.81, now + 3.0, 0.22);
        playSoftTimpani(audioCtx, 130.81, now + 4.0, 0.26);

        const chords = [
          { t: 0.0, dur: 1.5, notes: [130.81, 261.63, 329.63, 392.0] },
          { t: 1.45, dur: 1.55, notes: [123.47, 246.94, 293.66, 392.0] },
          { t: 2.95, dur: 1.1, notes: [174.61, 261.63, 349.23, 440.0] },
          { t: 4.0, dur: 1.9, notes: [130.81, 261.63, 329.63, 392.0, 523.25] },
        ];
        chords.forEach((c) => c.notes.forEach((f) => playWarmPad(audioCtx, f, now + c.t, c.dur, 0.068)));

        const melody = [
          [523.25, 0.0, 0.45],  // C5
          [659.25, 0.45, 0.45], // E5
          [783.99, 0.90, 0.60], // G5
          [880.00, 1.50, 0.45], // A5
          [783.99, 1.95, 0.45], // G5
          [659.25, 2.40, 0.55], // E5
          [698.46, 2.95, 0.50], // F5
          [783.99, 3.45, 0.55], // G5
          [1046.5, 4.00, 1.85], // C6
        ];
        melody.forEach(([f, dt, dur]) => {
          playWarmPad(audioCtx, f, now + dt, dur + 0.15, 0.105);
          playHarpNote(audioCtx, f, now + dt, dur + 0.6, 0.095);
        });

        [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, idx) => {
          playHarpNote(audioCtx, f, now + 4.05 + idx * 0.08, 1.7, 0.08);
        });
      } else if (level === "rank2") {
        // 🥈 第二名（亞軍）：G 大調昂揚榮耀銀牌樂章（~4.5 秒）
        playSoftTimpani(audioCtx, 98.0, now, 0.20);
        playSoftTimpani(audioCtx, 146.83, now + 1.5, 0.17);
        playSoftTimpani(audioCtx, 98.0, now + 2.8, 0.21);

        const chords = [
          { t: 0.0, dur: 1.5, notes: [196.0, 246.94, 293.66, 392.0] },    // G
          { t: 1.45, dur: 1.4, notes: [146.83, 220.0, 293.66, 369.99] },  // D
          { t: 2.8, dur: 1.8, notes: [196.0, 246.94, 293.66, 392.0, 493.88] }, // G
        ];
        chords.forEach((c) => c.notes.forEach((f) => playWarmPad(audioCtx, f, now + c.t, c.dur, 0.065)));

        const melody = [
          [587.33, 0.0, 0.35],  // D5
          [783.99, 0.35, 0.35], // G5
          [880.00, 0.70, 0.35], // A5
          [987.77, 1.05, 0.45], // B5
          [1174.66, 1.50, 0.45], // D6
          [1046.5, 1.95, 0.40], // C6
          [987.77, 2.35, 0.45], // B5
          [1174.66, 2.80, 1.65], // D6
        ];
        melody.forEach(([f, dt, dur]) => {
          playWarmPad(audioCtx, f, now + dt, dur + 0.12, 0.092);
          playHarpNote(audioCtx, f, now + dt, dur + 0.55, 0.09);
        });

        [783.99, 987.77, 1174.66, 1567.98].forEach((f, idx) => {
          playHarpNote(audioCtx, f, now + 2.85 + idx * 0.09, 1.3, 0.07);
        });
      } else if (level === "rank3") {
        // 🥉 第三名（季軍）：F 大調優雅溫暖銅牌樂章（~3.9 秒）
        playSoftTimpani(audioCtx, 87.31, now, 0.18);
        playSoftTimpani(audioCtx, 130.81, now + 1.8, 0.16);

        const chords = [
          { t: 0.0, dur: 1.3, notes: [174.61, 220.0, 261.63, 349.23] },   // F
          { t: 1.25, dur: 1.0, notes: [233.08, 293.66, 349.23] },         // Bb
          { t: 2.2, dur: 1.7, notes: [174.61, 220.0, 261.63, 349.23, 440.0] }, // F
        ];
        chords.forEach((c) => c.notes.forEach((f) => playWarmPad(audioCtx, f, now + c.t, c.dur, 0.062)));

        const melody = [
          [698.46, 0.0, 0.42],  // F5
          [783.99, 0.42, 0.38], // G5
          [880.00, 0.80, 0.45], // A5
          [1046.5, 1.25, 0.50], // C6
          [932.33, 1.75, 0.45], // Bb5
          [880.00, 2.20, 1.55], // A5
        ];
        melody.forEach(([f, dt, dur]) => {
          playHarpNote(audioCtx, f, now + dt, dur + 0.55, 0.095);
          playWarmPad(audioCtx, f, now + dt, dur + 0.1, 0.08);
        });
      } else {
        // 🎖️🌟 佳作／優勝：溫馨明快頒獎樂（~3.2 秒）
        playSoftTimpani(audioCtx, 130.81, now, 0.15);
        [130.81, 261.63, 329.63, 392.0].forEach((f) => playWarmPad(audioCtx, f, now, 1.6, 0.06));
        [196.0, 293.66, 392.0, 493.88].forEach((f) => playWarmPad(audioCtx, f, now + 1.4, 1.8, 0.06));

        const melody = [
          [523.25, 0.0, 0.35],
          [659.25, 0.35, 0.35],
          [783.99, 0.70, 0.65],
          [659.25, 1.40, 0.35],
          [783.99, 1.75, 1.35],
        ];
        melody.forEach(([f, dt, dur]) => {
          playHarpNote(audioCtx, f, now + dt, dur + 0.5, 0.095);
          playWarmPad(audioCtx, f, now + dt, dur, 0.065);
        });
      }
    }

    return { playSuspenseMusic, playAwardTheme, stopAll };
  })();

  let isRevealingAnim = false;

  document.getElementById("reveal-login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pwd = document.getElementById("reveal-password").value;
    const errEl = document.getElementById("reveal-login-error");
    const submitBtn = e.target.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = "伺服器驗證中...";
    try {
      await signInTeacherWithFirebase(pwd);
      errEl.classList.add("hidden");
      document.getElementById("reveal-password").value = "";
      await pollServerState(true);
      revealLoginCard.classList.add("hidden");
      revealWorkspace.classList.remove("hidden");
      showToast("已通過伺服器驗證，進入獨立成績揭曉專區（防暴雷模式）", "success");
    } catch (err) {
      errEl.textContent = err.message || "密碼錯誤，請輸入正確的教師密碼。";
      errEl.classList.remove("hidden");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "驗證並進入成績揭曉";
    }
  });

  document.getElementById("reveal-lock-btn").addEventListener("click", () => {
    revealWorkspace.classList.add("hidden");
    revealLoginCard.classList.remove("hidden");
    document.getElementById("reveal-password").value = "";
    if (!hasAnyTeacherPanelOpen()) {
      signOutTeacherSession();
      pollServerState(true);
    }
    showToast("已鎖定成績揭曉系統", "info");
  });

  let revealOrder = [];
  let revealedCount = 0;

  function launchConfetti(count = 45) {
    const container = document.getElementById("reveal-confetti");
    const colors = ["#fbbf24", "#ef4444", "#22c55e", "#60a5fa", "#f472b6", "#fffaf0"];
    for (let i = 0; i < count; i++) {
      const piece = document.createElement("div");
      piece.className = "confetti-piece";
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.background = colors[i % colors.length];
      piece.style.animationDelay = `${Math.random() * 0.45}s`;
      piece.style.animationDuration = `${2.2 + Math.random() * 1.4}s`;
      container.appendChild(piece);
      setTimeout(() => piece.remove(), 3800);
    }
  }

  function openRevealCeremony() {
    const modeSelect = document.getElementById("reveal-mode-select");
    const revealMode = modeSelect ? modeSelect.value : "aesthetic";
    const ranked = getRankedSummaries(revealMode);
    const titleEl = revealOverlay.querySelector(".reveal-title");
    if (titleEl) {
      titleEl.textContent =
        revealMode === "combined"
          ? "🎉 三分力學七分甜 · 綜合總成績揭曉"
          : revealMode === "seismic"
            ? "🌊 最佳抗震力學成績揭曉"
            : "🎉 薑餅屋美感競賽頒獎典禮";
    }
    // 揭曉順序：第 11 → 8 名（佳作 4 名）→ 第 7 → 4 名（優勝 4 名）→ 第 3 名 → 第 2 名 → 第 1 名
    revealOrder = [...ranked].reverse();
    revealedCount = 0;
    revealOverlay.classList.remove("hidden");
    renderRevealState(null);
  }

  function renderRevealState(justRevealedItems) {
    const showScore = revealShowScoreCheckbox.checked;
    const total = revealOrder.length;
    document.getElementById("reveal-progress-pill").textContent = `已揭曉 ${revealedCount} / ${total} 組`;

    const revealedSet = new Set(revealOrder.slice(0, revealedCount).map((item) => item.teamId));
    const justSet = new Set((justRevealedItems || []).map((item) => item.teamId));

    // 更新中央聚光燈舞台
    const tierBadge = document.getElementById("reveal-tier-badge");
    const cardContent = document.getElementById("reveal-card-content");

    if (!justRevealedItems || justRevealedItems.length === 0) {
      tierBadge.textContent = "準備開始 · 共 11 組";
      cardContent.innerHTML = `
        <p class="reveal-prompt-emoji">🥁</p>
        <h3 class="reveal-prompt-title">揭曉順序：佳作（4 名）→ 優勝（4 名）→ 第 3、2、1 名</h3>
        <p class="reveal-prompt-sub">點擊下方「揭曉下一名」（或按空白鍵）開始頒獎！</p>
      `;
    } else if (justRevealedItems.length === 1) {
      const w = justRevealedItems[0];
      const activeRevealMode = document.getElementById("reveal-mode-select")?.value || "aesthetic";
      const tieSuffix = w.isTie ? "（並列）" : (w.tieBrokenByTeacher ? (activeRevealMode === "seismic" ? "（同分比震度）" : "（同分比教師分）") : "");
      tierBadge.textContent = w.award.tierTitle;
      cardContent.innerHTML = `
        <div class="reveal-winner-rank">${escapeHtml(w.award.label)}（總名次 第 ${safeNum(w.rank)} 名${tieSuffix}）</div>
        <div class="reveal-winner-name">${escapeHtml(w.name)}</div>
        ${showScore ? `<div class="reveal-winner-score">${safeNum(w.weightedTotal).toFixed(2)} 分</div>` : ""}
      `;
    } else {
      // 一次揭曉同獎項多位得主
      const first = justRevealedItems[0];
      tierBadge.textContent = `${first.award.tierTitle} 得獎名單`;
      cardContent.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;width:100%;margin-top:8px;">
          ${justRevealedItems
            .map(
              (w) => `
            <div style="background:rgba(255,255,255,0.12);border:1px solid rgba(253,230,138,0.5);border-radius:14px;padding:12px 14px;">
              <div style="font-size:13px;color:#fde68a;font-weight:700;">${escapeHtml(w.award.label)}（第 ${safeNum(w.rank)} 名${w.isTie ? " 並列" : ""}）</div>
              <div style="font-size:18px;font-weight:800;margin:4px 0;">${escapeHtml(w.name)}</div>
              ${showScore ? `<div style="font-size:14px;color:#fef08a;">${safeNum(w.weightedTotal).toFixed(2)} 分</div>` : ""}
            </div>
          `
            )
            .join("")}
        </div>
      `;
    }

    // 觸發重播動畫
    cardContent.style.animation = "none";
    void cardContent.offsetWidth;
    cardContent.style.animation = "";

    // 更新按鈕狀態
    const done = revealedCount >= total;
    revealNextBtn.disabled = done;
    revealBatchBtn.disabled = done;
    if (done) {
      revealNextBtn.textContent = "🎊 全部 11 組已揭曉完畢！";
      revealBatchBtn.textContent = "✨ 頒獎完成";
    } else {
      const nextItem = revealOrder[revealedCount];
      revealNextBtn.textContent = `🥁 揭曉下一名（${nextItem.award.label}）`;
      if (nextItem.award.tier === "honorable" || nextItem.award.tier === "merit") {
        revealBatchBtn.textContent = `✨ 一次揭曉本階段（${nextItem.award.tierTitle}）`;
        revealBatchBtn.classList.remove("hidden");
      } else {
        revealBatchBtn.classList.add("hidden");
      }
    }

    // 更新下方三欄榮譽榜
    const byRank = [...revealOrder].reverse(); // rank 1..11
    const renderSlot = (item) => {
      const isRev = revealedSet.has(item.teamId);
      const isJust = justSet.has(item.teamId);
      if (!isRev) {
        return `<div class="reveal-slot"><span>${escapeHtml(item.award.label)}（第 ${safeNum(item.rank)} 名${item.isTie ? " 並列" : ""}）</span><span>尚未揭曉</span></div>`;
      }
      return `
        <div class="reveal-slot revealed ${isJust ? "just-revealed" : ""}">
          <span>${escapeHtml(item.award.label)}${item.isTie ? " (並列)" : ""} · ${escapeHtml(item.name)}</span>
          ${showScore ? `<span style="color:#fde68a;white-space:nowrap;">${safeNum(item.weightedTotal).toFixed(2)} 分</span>` : ""}
        </div>
      `;
    };

    document.getElementById("reveal-list-top3").innerHTML = byRank.slice(0, 3).map(renderSlot).join("");
    document.getElementById("reveal-list-merit").innerHTML = byRank.slice(3, 7).map(renderSlot).join("");
    document.getElementById("reveal-list-honorable").innerHTML = byRank.slice(7, 11).map(renderSlot).join("");
  }

  function runSuspenseCountdown(tierTitle, headlineText, onComplete) {
    const suspenseMs = 3000;
    document.getElementById("reveal-tier-badge").textContent = tierTitle;
    const contentEl = document.getElementById("reveal-card-content");
    let remain = 3;
    const renderTick = () => {
      contentEl.innerHTML = `
        <p class="reveal-prompt-emoji">✨</p>
        <div class="reveal-winner-rank">${escapeHtml(headlineText)}</div>
        <div class="reveal-winner-score" style="font-size:32px;margin-top:6px;">${safeNum(remain)}</div>
      `;
    };
    renderTick();
    CeremonyAudio.playSuspenseMusic(suspenseMs / 1000);

    const timer = setInterval(() => {
      remain -= 1;
      if (remain > 0) renderTick();
    }, 1000);

    setTimeout(() => {
      clearInterval(timer);
      onComplete();
    }, suspenseMs);
  }

  function revealNextOne() {
    if (isRevealingAnim || revealedCount >= revealOrder.length) return;
    const item = revealOrder[revealedCount];
    isRevealingAnim = true;
    revealNextBtn.disabled = true;
    revealBatchBtn.disabled = true;

    runSuspenseCountdown(item.award.tierTitle, `${item.award.label} 得獎的是⋯⋯`, () => {
      revealedCount += 1;
      isRevealingAnim = false;
      renderRevealState([item]);
      if (item.rank === 1) {
        CeremonyAudio.playAwardTheme("rank1");
        launchConfetti(100);
      } else if (item.rank === 2) {
        CeremonyAudio.playAwardTheme("rank2");
        launchConfetti(65);
      } else if (item.rank === 3) {
        CeremonyAudio.playAwardTheme("rank3");
        launchConfetti(45);
      } else {
        CeremonyAudio.playAwardTheme("standard");
        launchConfetti(25);
      }
    });
  }

  function revealCurrentTierBatch() {
    if (isRevealingAnim || revealedCount >= revealOrder.length) return;
    const targetTier = revealOrder[revealedCount].award.tier;
    const tierTitle = revealOrder[revealedCount].award.tierTitle;
    const batch = [];
    let idx = revealedCount;
    while (idx < revealOrder.length && revealOrder[idx].award.tier === targetTier) {
      batch.push(revealOrder[idx]);
      idx += 1;
    }

    isRevealingAnim = true;
    revealNextBtn.disabled = true;
    revealBatchBtn.disabled = true;

    runSuspenseCountdown(tierTitle, `${tierTitle} 得獎名單即將揭曉⋯⋯`, () => {
      revealedCount = idx;
      isRevealingAnim = false;
      renderRevealState(batch);
      CeremonyAudio.playAwardTheme("standard");
      launchConfetti(45);
    });
  }

  document.getElementById("open-reveal-btn").addEventListener("click", openRevealCeremony);
  revealNextBtn.addEventListener("click", revealNextOne);
  revealBatchBtn.addEventListener("click", revealCurrentTierBatch);
  document.getElementById("reveal-reset-btn").addEventListener("click", () => {
    CeremonyAudio.stopAll();
    revealedCount = 0;
    renderRevealState(null);
  });
  document.getElementById("reveal-close-btn").addEventListener("click", () => {
    CeremonyAudio.stopAll();
    revealOverlay.classList.add("hidden");
  });
  revealShowScoreCheckbox.addEventListener("change", () => {
    const last = revealedCount > 0 ? [revealOrder[revealedCount - 1]] : null;
    renderRevealState(last);
  });
  document.addEventListener("keydown", (e) => {
    if (revealOverlay.classList.contains("hidden")) return;
    if (e.key === "Escape") {
      revealOverlay.classList.add("hidden");
    } else if (e.key === " " || e.key === "ArrowRight") {
      e.preventDefault();
      revealNextOne();
    }
  });

  function openTeamModal(teamId) {
    const s = computeTeamSummary(teamId);
    document.getElementById("modal-title").textContent = `${s.name} — 評分明細`;

    const safeThumb = s.aiRec ? safeImageDataUrl(s.aiRec.thumbnail) : "";
    const modeLabel =
      rankingMode === "combined"
        ? "三分力學七分甜綜合總分（抗震 30% + 美感 70%）"
        : rankingMode === "seismic"
          ? "抗震力學總分（震度 70% ＋ 高度 30%）"
          : "美感加權總分（學生 20% + AI 20% + 教師 60%）";
    const body = document.getElementById("modal-body");
    body.innerHTML = `
      <div class="total-preview-box">
        <span>${modeLabel}</span>
        <strong>${safeNum(s.weightedTotal).toFixed(2)} 分</strong>
      </div>

      <div class="detail-section">
        <h4>🎓 學生互評（平均：${s.studentAvg !== null ? safeNum(s.studentAvg).toFixed(2) : "尚無"}）</h4>
        ${
          s.studentList.length === 0
            ? `<p class="hint-text">尚無其他組別評分</p>`
            : s.studentList
                .map(
                  (r) => `<p class="hint-text">• ${escapeHtml(getTeamName(r.fromId))}：<strong>${safeScore(r.total)} 分</strong>${r.comment ? ` — ${escapeHtml(r.comment)}` : ""}</p>`
                )
                .join("")
        }
      </div>

      <div class="detail-section">
        <h4>✨ AI 美感評分（${s.aiScore !== null ? `${safeScore(s.aiScore)} 分 · ${escapeHtml(s.aiRec.mode)}` : "尚未評分"}）</h4>
        ${
          s.aiRec
            ? `
              ${safeThumb ? `<img src="${safeThumb}" alt="作品縮圖" style="max-height:150px;border-radius:10px;margin-bottom:8px;" />` : ""}
              <p class="hint-text">難度 ${safeCriterion(s.aiRec.scores?.difficulty)} · 色彩 ${safeCriterion(s.aiRec.scores?.color)} · 整體 ${safeCriterion(s.aiRec.scores?.overall)} · 創意 ${safeCriterion(s.aiRec.scores?.creativity)}</p>
              <p style="font-size:13px;margin:6px 0 0;">${escapeHtml(s.aiRec.comment)}</p>
            `
            : `<p class="hint-text">尚未上傳照片進行 AI 評分</p>`
        }
      </div>

      <div class="detail-section">
        <h4>👩‍🏫 教師評分（平均：${s.teacherAvg !== null ? safeNum(s.teacherAvg).toFixed(2) : "尚無"}）</h4>
        ${
          s.teacherList.length === 0
            ? `<p class="hint-text">尚無教師評分</p>`
            : s.teacherList
                .map(
                  (r) => `<p class="hint-text">• ${escapeHtml(r.teacherName)}：<strong>${safeScore(r.total)} 分</strong>（難度${safeCriterion(r.scores?.difficulty)}/色彩${safeCriterion(r.scores?.color)}/整體${safeCriterion(r.scores?.overall)}/創意${safeCriterion(r.scores?.creativity)}）${r.comment ? ` — ${escapeHtml(r.comment)}` : ""}</p>`
                )
                .join("")
        }
      </div>

      <div class="detail-section">
        <h4>🌊 抗震力學（震度 70% ＋ 高度 30% 分開加權）</h4>
        ${
          s.seismicRec && s.seismicBreakdown
            ? `<p class="hint-text">• 抗震力學總分：<strong>${safeNum(s.seismicNorm).toFixed(2)} 分</strong>（震度 ${safeNum(s.seismicRec.intensity)} 級 → ${safeNum(s.seismicBreakdown.intensityScore).toFixed(1)} 分 × 70% ＋ 高度 ${safeNum(s.seismicRec.height)} cm → ${safeNum(s.seismicBreakdown.heightScore).toFixed(1)} 分 × 30%）${s.seismicRec.comment ? ` — ${escapeHtml(s.seismicRec.comment)}` : ""}</p>`
            : `<p class="hint-text">尚未登錄振動台抗震測試數據</p>`
        }
      </div>
    `;

    document.getElementById("detail-modal").classList.remove("hidden");
  }

  function closeModal() {
    document.getElementById("detail-modal").classList.add("hidden");
  }
  document.getElementById("modal-close-btn").addEventListener("click", closeModal);
  document.getElementById("modal-backdrop").addEventListener("click", closeModal);

  // ==================== Export / Import / Reset ====================
  document.getElementById("export-csv-btn").addEventListener("click", () => {
    const summaries = getRankedSummaries();

    const rows = [
      ["名次", "獎項", "組別名稱", "學生平均(20%)", "學生票數", "AI美感(20%)", "教師平均(60%)", "教師人數", "美感總分", "通過震度", "作品高度(cm)", "抗震總分(70%+30%)", "目前模式總分"],
      ...summaries.map((s) => [
        s.isTie ? `${s.rank} (並列)` : s.rank,
        s.award.label,
        s.name,
        s.studentAvg !== null ? s.studentAvg.toFixed(2) : "",
        s.studentList.length,
        s.aiScore !== null ? s.aiScore : "",
        s.teacherAvg !== null ? s.teacherAvg.toFixed(2) : "",
        s.teacherList.length,
        s.aestheticTotal.toFixed(2),
        s.seismicRec ? safeNum(s.seismicRec.intensity) : "",
        s.seismicRec ? safeNum(s.seismicRec.height) : "",
        s.seismicNorm !== null ? safeNum(s.seismicNorm).toFixed(2) : "",
        s.weightedTotal.toFixed(2),
      ]),
    ];

    const csvContent = "\uFEFF" + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `薑餅屋競賽成績_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("已匯出 CSV 成績表", "success");
  });

  document.getElementById("export-json-btn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `薑餅屋評分備份_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("已匯出 JSON 備份檔", "success");
  });

  document.getElementById("import-json-input").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const incoming = JSON.parse(ev.target.result);
        if (isLiveBackend) {
          await apiPost("/api/import", incoming);
          showToast("已成功匯入並即時同步至後臺！", "success");
          return;
        }
        // 合併學生評分
        if (incoming.studentScores) {
          Object.entries(incoming.studentScores).forEach(([fromId, targets]) => {
            if (!state.studentScores[fromId]) state.studentScores[fromId] = {};
            Object.assign(state.studentScores[fromId], targets);
          });
        }
        // 合併 AI 評分
        if (incoming.aiScores) {
          Object.assign(state.aiScores, incoming.aiScores);
        }
        // 合併教師評分
        if (incoming.teacherScores) {
          Object.entries(incoming.teacherScores).forEach(([tName, targets]) => {
            if (tName === SEISMIC_TEACHER_BUCKET) return;
            if (!state.teacherScores[tName]) state.teacherScores[tName] = {};
            Object.assign(state.teacherScores[tName], targets);
          });
        }
        // 合併抗震力學紀錄
        if (incoming.seismicScores) {
          Object.entries(incoming.seismicScores).forEach(([tid, rec]) => {
            const clean = sanitizeSeismicRecord(rec);
            if (clean) state.seismicScores[tid] = clean;
          });
        }
        saveState();
        populateStudentOwnTeams();
        populateStudentTargetTeams(studentOwnSelect.value);
        populateAiTeams();
        renderAiOverview();
        populateTeacherTeams();
        populateSeismicTeams();
        renderSeismicOverview();
        renderResults();
        showToast("已成功匯入並合併評分資料！", "success");
      } catch {
        showToast("JSON 檔案格式錯誤，匯入失敗", "error");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  });

  document.getElementById("reset-data-btn").addEventListener("click", async () => {
    const pwd = prompt("重設所有評分資料需要教師密碼（伺服器端驗證），請輸入密碼：");
    if (pwd === null) return;
    try {
      await signInTeacherWithFirebase(pwd);
    } catch (err) {
      showToast(err.message || "密碼錯誤，無法重設資料", "error");
      return;
    }
    if (isLiveBackend) {
      try {
        await apiPost("/api/reset", {});
        showToast("已重設後臺所有競賽評分資料", "info");
        return;
      } catch (err) {
        showToast(`重設失敗：${err.message}`, "error");
        return;
      }
    }
    state = createDefaultState();
    saveState();
    populateStudentOwnTeams();
    populateStudentTargetTeams("");
    populateAiTeams();
    renderAiOverview();
    populateTeacherTeams();
    populateSeismicTeams();
    renderSeismicOverview();
    renderResults();
    showToast("已重設所有競賽評分資料", "info");
  });

  // 記住主辦端本機的 Gemini API Key（僅存於此瀏覽器，絕不外傳）
  const geminiKeyInput = document.getElementById("gemini-api-key");
  if (geminiKeyInput) {
    try {
      const savedKey = localStorage.getItem(GEMINI_KEY_STORAGE_KEY) || "";
      if (savedKey.startsWith("AIza") || savedKey.startsWith("AQ.")) {
        geminiKeyInput.value = savedKey;
      }
    } catch {}
    geminiKeyInput.addEventListener("change", () => {
      const val = geminiKeyInput.value.trim();
      if (!val) {
        localStorage.removeItem(GEMINI_KEY_STORAGE_KEY);
        showToast("已清除本機儲存的 Gemini API Key", "info");
      } else if (val.startsWith("AIza") || val.startsWith("AQ.")) {
        localStorage.setItem(GEMINI_KEY_STORAGE_KEY, val);
        showToast("已於本機瀏覽器記住 Gemini API Key，下次開啟免重貼！", "success");
      }
    });
  }

  // ==================== Firebase Config UI ====================
  const firebaseUrlInput = document.getElementById("firebase-url-input");
  if (firebaseUrlInput) {
    firebaseUrlInput.value = activeFirebaseUrl;
    document.getElementById("firebase-save-btn").addEventListener("click", async () => {
      const raw = firebaseUrlInput.value.trim();
      if (!raw) {
        activeFirebaseUrl = "";
        localStorage.removeItem(FIREBASE_URL_STORAGE_KEY);
        isLiveBackend = false;
        updateSyncPill(false);
        showToast("已清除 Firebase 連線設定", "info");
        return;
      }
      const clean = sanitizeFirebaseUrl(raw);
      if (!clean) {
        showToast("網址格式錯誤！請填入 https://xxx.firebasedatabase.app 或 firebaseio.com 網址", "error");
        return;
      }
      activeFirebaseUrl = clean;
      localStorage.setItem(FIREBASE_URL_STORAGE_KEY, clean);
      lastFirebaseHash = "";
      await pollServerState();
      if (isLiveBackend) {
        showToast("Firebase 雲端即時同步連線成功！", "success");
      } else {
        showToast("無法連線至 Firebase，請確認網址正確且資料庫規則已設為公開讀寫", "error");
      }
    });

    document.getElementById("firebase-copy-link-btn").addEventListener("click", async () => {
      if (!activeFirebaseUrl) {
        showToast("請先貼上並儲存 Firebase 網址", "error");
        return;
      }
      const shareUrl = `${window.location.origin}${window.location.pathname}?fb=${encodeURIComponent(activeFirebaseUrl)}`;
      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast("已複製含即時同步設定的分享網址！直接傳給學生手機即可", "success");
      } catch {
        prompt("請複製以下分享網址：", shareUrl);
      }
    });
  }

  // ==================== View Mode Toggle (Desktop / Mobile Preview) ====================
  const viewModeToggle = document.getElementById("view-mode-toggle");
  if (viewModeToggle) {
    viewModeToggle.addEventListener("click", () => {
      const isMobile = document.body.classList.toggle("mobile-preview");
      viewModeToggle.textContent = isMobile ? "🖥️ 切回電腦版" : "📱 手機版預覽";
    });
  }

  // ==================== Init ====================
  renderCriteriaSliders("student-criteria-list", "student", updateStudentPreviewTotal);
  renderCriteriaSliders("teacher-criteria-list", "teacher", updateTeacherPreviewTotal);
  updateSeismicPreview();
  populateStudentOwnTeams();
  populateAiTeams();
  renderAiOverview();
  renderResults();
  pollServerState();
  setInterval(pollServerState, 2000);

  // 若透過各組專屬 QR Code 連結進入（?team=X&code=YYYYYY），自動驗證該組別身分
  try {
    const urlParams = new URLSearchParams(window.location.search);
    const paramTeam = urlParams.get("team");
    const paramCode = urlParams.get("code");
    if (activeFirebaseUrl && paramTeam && paramCode) {
      studentOwnSelect.value = paramTeam;
      studentTeamCodeInput.value = paramCode.toUpperCase();
      verifyStudentTeamCode(paramTeam, paramCode)
        .then(() => showToast(`已透過專屬 QR Code 驗證【${getTeamName(paramTeam)}】！`, "success"))
        .catch((err) => {
          studentCodeBox.classList.remove("hidden");
          studentCodeError.textContent = err.message || "QR Code 代碼已失效，請向老師確認新代碼。";
          studentCodeError.classList.remove("hidden");
        });
    }
  } catch {}
})();
