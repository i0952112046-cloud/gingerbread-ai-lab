// ==========================================================================
// 三分力學七分甜 — Netlify Functions + Netlify Blobs 雲端即時同步後端 API
// 讓全班學生手機提交的成品、合照與認證報告即時匯入老師後台管理系統！
// ==========================================================================

import { getStore } from '@netlify/blobs';

const DEFAULT_ADMIN_PASSWORD = 'teacher888';
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;

const DEFAULT_COURSE_CONFIG = {
  boardWidth: 19.5,
  boardDepth: 19.5,
  maxHeight: 30.0,
  clampMarginX: 3.0,
  bufferPercent: 10,
  requireStudentInfo: false,
  webhookUrl: ''
};

function openClassStore(context) {
  // 依 deploy context 區隔正式環境與預覽環境，避免預覽測試汙染正式課堂資料
  const isProd = !context?.deploy?.context || context.deploy.context === 'production';
  const storeName = isProd ? 'gingerbread-classroom-v1' : 'gingerbread-preview-v1';
  return getStore({ name: storeName, consistency: 'strong' });
}

function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store'
    }
  });
}

async function getActiveAdminPassword(store) {
  // 允許透過 Netlify 環境變數 TEACHER_ADMIN_PASSWORD 覆寫，否則讀取雲端設定，最後退回 teacher888
  const envPass = typeof Netlify !== 'undefined' ? Netlify.env?.get('TEACHER_ADMIN_PASSWORD') : '';
  if (envPass && envPass.trim()) return envPass.trim();

  const saved = await store.get('cfg/admin-pass', { type: 'json' });
  if (saved && typeof saved.password === 'string' && saved.password.trim()) {
    return saved.password.trim();
  }
  return DEFAULT_ADMIN_PASSWORD;
}

async function requireTeacherAuth(req, store) {
  const provided = (req.headers.get('x-admin-password') || '').trim();
  const expected = await getActiveAdminPassword(store);
  if (!provided || provided !== expected) {
    return jsonResp({ ok: false, error: '管理員密碼錯誤或未登入' }, 401);
  }
  return null;
}

function sanitizeId(raw) {
  const s = String(raw || '').trim();
  return SAFE_ID_RE.test(s) ? s : null;
}

export default async (req, context) => {
  try {
    const store = openClassStore(context);
    const url = new URL(req.url);
    const pathname = url.pathname;
    const method = req.method.toUpperCase();

    // ------------------------------------------------------------------
    // 1. 雲端健康檢查 (GET /api/health)
    // ------------------------------------------------------------------
    if (pathname === '/api/health' && method === 'GET') {
      return jsonResp({ ok: true, cloud: true, ts: Date.now() });
    }

    // ------------------------------------------------------------------
    // 2. 課程公開規範讀寫 (GET /api/config 公開給學生手機；PUT /api/config 限老師)
    // ------------------------------------------------------------------
    if (pathname === '/api/config') {
      if (method === 'GET') {
        const saved = await store.get('cfg/course', { type: 'json' });
        return jsonResp({ ok: true, config: { ...DEFAULT_COURSE_CONFIG, ...(saved || {}) } });
      }
      if (method === 'PUT') {
        const authErr = await requireTeacherAuth(req, store);
        if (authErr) return authErr;
        const body = await req.json();
        const clean = {
          boardWidth: Math.max(12, Math.min(30, Number(body.boardWidth) || 19.5)),
          boardDepth: Math.max(12, Math.min(30, Number(body.boardDepth) || 19.5)),
          maxHeight: Math.max(15, Math.min(45, Number(body.maxHeight) || 30.0)),
          clampMarginX: Math.max(0, Math.min(6, Number(body.clampMarginX) || 3.0)),
          bufferPercent: Math.max(0, Math.min(30, Number(body.bufferPercent) || 10)),
          requireStudentInfo: Boolean(body.requireStudentInfo),
          webhookUrl: String(body.webhookUrl || '').trim().slice(0, 500)
        };
        await store.setJSON('cfg/course', clean);
        return jsonResp({ ok: true, config: clean });
      }
      return jsonResp({ ok: false, error: 'Method not allowed' }, 405);
    }

    // ------------------------------------------------------------------
    // 3. 老師密碼驗證、修改與重設 (POST /api/admin/auth)
    // ------------------------------------------------------------------
    if (pathname === '/api/admin/auth' && method === 'POST') {
      const body = await req.json();
      const action = body.action || 'verify';
      const expected = await getActiveAdminPassword(store);

      if (action === 'verify') {
        const ok = String(body.password || '').trim() === expected;
        return jsonResp({ ok }, ok ? 200 : 401);
      }

      // 修改或重設密碼前必須先通過現有密碼驗證
      const authErr = await requireTeacherAuth(req, store);
      if (authErr) return authErr;

      if (action === 'change') {
        const nextPass = String(body.newPassword || '').trim();
        if (nextPass.length < 4 || nextPass.length > 64) {
          return jsonResp({ ok: false, error: '新密碼長度需介於 4～64 個字元' }, 400);
        }
        await store.setJSON('cfg/admin-pass', { password: nextPass, updatedAt: Date.now() });
        return jsonResp({ ok: true });
      }

      if (action === 'reset') {
        await store.delete('cfg/admin-pass');
        return jsonResp({ ok: true });
      }

      return jsonResp({ ok: false, error: 'Unknown action' }, 400);
    }

    // ------------------------------------------------------------------
    // 4. 學生提交成果 (POST /api/submissions — 公開端點，各組獨立寫入防覆蓋)
    //    老師讀取全部成果 (GET /api/submissions — 需老師密碼)
    //    老師清空全部成果 (DELETE /api/submissions — 需老師密碼)
    // ------------------------------------------------------------------
    if (pathname === '/api/submissions') {
      if (method === 'POST') {
        const body = await req.json();
        const entry = body?.entry;
        if (!entry || typeof entry !== 'object') {
          return jsonResp({ ok: false, error: '缺少提交資料' }, 400);
        }

        const id = sanitizeId(entry.id) || `sub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const nowTs = Date.now();
        const reportCardDataUrl = typeof body.reportCardDataUrl === 'string' && body.reportCardDataUrl.startsWith('data:image/')
          ? body.reportCardDataUrl
          : null;

        // 若既有相同 id，保留老師原本已填寫的評分與評語
        const prev = await store.get(`sub/${id}`, { type: 'json' });
        const cleanEntry = {
          id,
          createdAtTs: nowTs,
          submittedAt: String(entry.submittedAt || new Date().toLocaleString('zh-TW', { hour12: false })).slice(0, 40),
          program: entry.program === '營建學程' ? '營建學程' : '餐飲學程',
          teamName: String(entry.teamName || '未填隊名').slice(0, 40),
          studentName: String(entry.studentName || '未填姓名').slice(0, 30),
          studentId: String(entry.studentId || '未填學號').slice(0, 30),
          title: String(entry.title || '薑餅屋').slice(0, 40),
          roofType: String(entry.roofType || 'gable').slice(0, 20),
          orientation: String(entry.orientation || '標準平砌').slice(0, 20),
          dimsText: String(entry.dimsText || '').slice(0, 40),
          compliant: Boolean(entry.compliant),
          wallBricks: Number(entry.wallBricks) || 0,
          gableBricks: Number(entry.gableBricks) || 0,
          reinforceBricks: Number(entry.reinforceBricks) || 0,
          netBricks: Number(entry.netBricks) || 0,
          totalBricksWithBuffer: Number(entry.totalBricksWithBuffer) || 0,
          icingGrams: Number(entry.icingGrams) || 0,
          originalScore: Number(entry.originalScore) || 0,
          finalScore: Number(entry.finalScore) || 0,
          grade: String(entry.grade || 'B').slice(0, 4),
          resonanceHz: Number(entry.resonanceHz) || 0,
          testSummary: String(entry.testSummary || '').slice(0, 120),
          teacherGrade: prev?.teacherGrade ?? String(entry.teacherGrade || '').slice(0, 20),
          teacherNote: prev?.teacherNote ?? String(entry.teacherNote || '').slice(0, 200),
          hasReportCard: Boolean(reportCardDataUrl || prev?.hasReportCard),
          reportCardThumb: typeof entry.reportCardThumb === 'string' && entry.reportCardThumb.length < 180000 ? entry.reportCardThumb : null,
          groupPhotoThumb: typeof entry.groupPhotoThumb === 'string' && entry.groupPhotoThumb.length < 180000 ? entry.groupPhotoThumb : null,
          modelThumb: typeof entry.modelThumb === 'string' && entry.modelThumb.length < 180000 ? entry.modelThumb : null
        };

        await store.setJSON(`sub/${id}`, cleanEntry);
        if (reportCardDataUrl && reportCardDataUrl.length < 2_500_000) {
          await store.set(`img/${id}`, reportCardDataUrl);
        }

        return jsonResp({ ok: true, id, entry: cleanEntry }, 201);
      }

      if (method === 'GET') {
        const authErr = await requireTeacherAuth(req, store);
        if (authErr) return authErr;

        const { blobs } = await store.list({ prefix: 'sub/' });
        const items = await Promise.all(
          blobs.map(async (b) => {
            try {
              return await store.get(b.key, { type: 'json' });
            } catch {
              return null;
            }
          })
        );
        const valid = items
          .filter(Boolean)
          .sort((a, b) => (b.createdAtTs || 0) - (a.createdAtTs || 0));

        return jsonResp({ ok: true, submissions: valid });
      }

      if (method === 'DELETE') {
        const authErr = await requireTeacherAuth(req, store);
        if (authErr) return authErr;

        const [subsList, imgsList] = await Promise.all([
          store.list({ prefix: 'sub/' }),
          store.list({ prefix: 'img/' })
        ]);
        await Promise.all([
          ...subsList.blobs.map((b) => store.delete(b.key)),
          ...imgsList.blobs.map((b) => store.delete(b.key))
        ]);
        return jsonResp({ ok: true, deleted: subsList.blobs.length });
      }

      return jsonResp({ ok: false, error: 'Method not allowed' }, 405);
    }

    // ------------------------------------------------------------------
    // 5. 單筆提交管理 (PATCH /api/submissions/:id 評分評語；DELETE /api/submissions/:id 刪除)
    // ------------------------------------------------------------------
    if (pathname.startsWith('/api/submissions/')) {
      const authErr = await requireTeacherAuth(req, store);
      if (authErr) return authErr;

      const id = sanitizeId(context.params?.id || pathname.slice('/api/submissions/'.length));
      if (!id) return jsonResp({ ok: false, error: '無效的紀錄 ID' }, 400);

      if (method === 'PATCH') {
        const current = await store.get(`sub/${id}`, { type: 'json' });
        if (!current) return jsonResp({ ok: false, error: '找不到該筆紀錄' }, 404);
        const body = await req.json();
        if (body.teacherGrade !== undefined) current.teacherGrade = String(body.teacherGrade).trim().slice(0, 20);
        if (body.teacherNote !== undefined) current.teacherNote = String(body.teacherNote).trim().slice(0, 200);
        await store.setJSON(`sub/${id}`, current);
        return jsonResp({ ok: true, entry: current });
      }

      if (method === 'DELETE') {
        await Promise.all([
          store.delete(`sub/${id}`),
          store.delete(`img/${id}`)
        ]);
        return jsonResp({ ok: true });
      }

      return jsonResp({ ok: false, error: 'Method not allowed' }, 405);
    }

    // ------------------------------------------------------------------
    // 6. 老師讀取完整組別抗震認證報告圖檔 (GET /api/report/:id — 需老師密碼)
    // ------------------------------------------------------------------
    if (pathname.startsWith('/api/report/') && method === 'GET') {
      const authErr = await requireTeacherAuth(req, store);
      if (authErr) return authErr;

      const id = sanitizeId(context.params?.id || pathname.slice('/api/report/'.length));
      if (!id) return jsonResp({ ok: false, error: '無效的報告 ID' }, 400);

      const dataUrl = await store.get(`img/${id}`, { type: 'text' });
      if (!dataUrl) return jsonResp({ ok: false, error: '找不到該組認證報告' }, 404);

      return jsonResp({ ok: true, dataUrl });
    }

    return jsonResp({ ok: false, error: 'Not found' }, 404);
  } catch (err) {
    console.error('[api.mjs] Error:', err);
    return jsonResp({ ok: false, error: err?.message || 'Internal server error' }, 500);
  }
};

export const config = {
  path: [
    '/api/health',
    '/api/config',
    '/api/admin/auth',
    '/api/submissions',
    '/api/submissions/:id',
    '/api/report/:id'
  ]
};
