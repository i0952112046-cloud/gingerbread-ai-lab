// ==========================================================================
// 三分力學七分甜 — 課程組別「抗震建築認證報告」PNG 圖卡生成器
// 整合：學程（餐飲/營建）、隊名、姓名、學號、即時團隊合照、手繪稿、3D模型、磚塊BOM與ZH-VB60S認證
// ==========================================================================

function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 4) {
  const chars = Array.from(String(text || ''));
  let line = '';
  let linesDrawn = 0;
  for (let i = 0; i < chars.length; i++) {
    const testLine = line + chars[i];
    if (ctx.measureText(testLine).width > maxWidth && line.length > 0) {
      ctx.fillText(line, x, y + linesDrawn * lineHeight);
      linesDrawn++;
      line = chars[i];
      if (linesDrawn >= maxLines - 1) {
        let rest = line + chars.slice(i + 1).join('');
        while (ctx.measureText(rest + '…').width > maxWidth && rest.length > 1) {
          rest = rest.slice(0, -1);
        }
        ctx.fillText(rest + (chars.length > i + 1 ? '…' : ''), x, y + linesDrawn * lineHeight);
        return;
      }
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, y + linesDrawn * lineHeight);
  }
}

export async function generateGroupReportDataUrl({
  studentInfo,
  design,
  layout,
  analysis,
  originalScore,
  lastTestResult,
  sketchDataUrl,
  model3DDataUrl,
  groupPhotoDataUrl,
  appliedFixes
}) {
  const W = 1080;
  const H = 1600;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const program = studentInfo?.program || '餐飲學程';
  const teamName = studentInfo?.teamName?.trim() || '未填隊名';
  const studentName = studentInfo?.studentName?.trim() || '未填姓名';
  const studentId = studentInfo?.studentId?.trim() || '未填學號';

  // 1. 暖奶油藍圖背景
  ctx.fillStyle = '#FFF9F1';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(39, 99, 153, 0.07)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= W; x += 28) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }
  for (let y = 0; y <= H; y += 28) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }

  // 2. 頂部標題橫幅（依學程配專屬徽章）
  const grad = ctx.createLinearGradient(0, 0, W, 200);
  grad.addColorStop(0, '#5A2D14');
  grad.addColorStop(1, '#1A3F63');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, 208);

  ctx.fillStyle = '#FFD58A';
  ctx.font = 'bold 21px "Noto Sans TC", sans-serif';
  ctx.fillText('三分力學七分甜｜烘焙師的糖霜・建築師的藍圖｜生成式 AI 薑餅屋跨域課程', 48, 48);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 38px "Noto Sans TC", sans-serif';
  ctx.fillText('跨領域薑餅屋抗震建築認證報告', 48, 102);

  // 學程徽章
  const isCulinary = program === '餐飲學程';
  ctx.fillStyle = isCulinary ? '#C26731' : '#276399';
  ctx.beginPath();
  ctx.roundRect(48, 126, 168, 42, 21);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 20px "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(isCulinary ? '🍰 餐飲學程' : '🏗️ 營建學程', 132, 154);
  ctx.textAlign = 'left';

  // 隊名、姓名、學號、日期
  ctx.fillStyle = '#E8F2FC';
  ctx.font = '700 21px "Noto Sans TC", sans-serif';
  const dateStr = new Date().toLocaleDateString('zh-TW');
  ctx.fillText(`隊名：${teamName}   ｜   姓名：${studentName}   ｜   學號：${studentId}`, 232, 154);

  ctx.fillStyle = '#C7DDF2';
  ctx.font = '600 17px "Noto Sans TC", sans-serif';
  ctx.fillText(`作品名稱：${design.title || '薑餅屋'}   ｜   測評日期：${dateStr}`, 48, 192);

  // 3. 載入三張圖片（團隊即時合照 ＋ 手繪稿 ＋ 3D 模型截圖）
  const [groupImg, sketchImg, modelImg] = await Promise.all([
    loadImage(groupPhotoDataUrl),
    loadImage(sketchDataUrl),
    loadImage(model3DDataUrl)
  ]);

  const drawFrame = (x, y, fw, fh, title, img, mode = 'contain', emptyText = '') => {
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#E4CEB5';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, fw, fh, 18);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#2F1D13';
    ctx.font = 'bold 20px "Noto Sans TC", sans-serif';
    ctx.fillText(title, x + 20, y + 36);

    const ix = x + 16, iy = y + 48, iw = fw - 32, ih = fh - 64;
    ctx.fillStyle = '#182A3B';
    ctx.beginPath();
    ctx.roundRect(ix, iy, iw, ih, 12);
    ctx.fill();

    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(ix, iy, iw, ih, 12);
      ctx.clip();
      const scale = mode === 'cover'
        ? Math.max(iw / img.width, ih / img.height)
        : Math.min(iw / img.width, ih / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, ix + (iw - dw) / 2, iy + (ih - dh) / 2, dw, dh);
      ctx.restore();
    } else if (emptyText) {
      ctx.fillStyle = '#8FB4D8';
      ctx.font = '600 20px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(emptyText, ix + iw / 2, iy + ih / 2 + 8);
      ctx.textAlign = 'left';
    }
  };

  // 團隊即時合照大畫框（突出跨領域團隊合作紀念！）
  drawFrame(
    48, 232, 984, 330,
    `📸 跨領域建築師團隊即時合照｜${teamName}（${program}・${studentName}）`,
    groupImg,
    'cover',
    '尚未拍攝組別合照（可於 Part 3 開啟即時自拍鏡頭補拍）'
  );

  // 下方並排：Part 1 手繪稿 + Part 2 3D 立體模型
  drawFrame(48, 584, 478, 310, 'Part 1｜學生手繪稿／圖稿辨識', sketchImg, 'contain');
  drawFrame(554, 584, 478, 310, 'Part 2｜3D 逐磚立體化模型', modelImg, 'contain');

  // 4. 磚塊材料清單 (BOM) 卡片
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#E4CEB5';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(48, 916, 984, 206, 18);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#753B18';
  ctx.font = '900 23px "Noto Sans TC", sans-serif';
  ctx.fillText(`🧱 統一規格 3 × 1.5 × 1 cm 薑餅磚精算清單（${layout.orientation.label}｜屋頂大平面不計磚）`, 72, 958);

  const bomBoxes = [
    { label: '總備料磚數 (含10%損耗)', val: `${layout.counts.withBuffer} 塊`, sub: `淨需求 ${layout.counts.netTotal} 塊` },
    { label: '四面承重主牆', val: `${layout.counts.walls} 塊`, sub: `共 ${layout.counts.courses} 層` },
    { label: '山形牆面 (山牆)', val: `${layout.counts.gable ?? 0} 塊`, sub: '屋頂大平面自製不計磚' },
    { label: '補強磚／糖霜估算', val: `${layout.counts.reinforcement} 塊`, sub: `糖霜約 ${layout.metrics.icingGrams} g` }
  ];

  bomBoxes.forEach((b, i) => {
    const bx = 72 + i * 238;
    const by = 982;
    ctx.fillStyle = '#FBF3E6';
    ctx.beginPath();
    ctx.roundRect(bx, by, 222, 118, 12);
    ctx.fill();
    ctx.fillStyle = '#6E5242';
    ctx.font = 'bold 16px "Noto Sans TC", sans-serif';
    ctx.fillText(b.label, bx + 14, by + 30);
    ctx.fillStyle = '#A85B2A';
    ctx.font = '900 32px "JetBrains Mono", "Noto Sans TC", sans-serif';
    ctx.fillText(b.val, bx + 14, by + 76);
    ctx.fillStyle = '#6E5242';
    ctx.font = '600 14px "Noto Sans TC", sans-serif';
    ctx.fillText(b.sub, bx + 14, by + 104);
  });

  // 5. 抗震評分與 ZH-VB60S 實測認證卡片
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#E4CEB5';
  ctx.beginPath();
  ctx.roundRect(48, 1144, 984, 240, 18);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#1A3F63';
  ctx.font = '900 24px "Noto Sans TC", sans-serif';
  ctx.fillText('⚙️ 抗震力學體檢、19.5 cm 裝箱檢核與 ZH-VB60S 振動實測認證', 72, 1188);

  const ringColor = analysis.totalScore >= 78 ? '#188B57' : (analysis.totalScore >= 64 ? '#276399' : '#D48806');
  ctx.fillStyle = ringColor;
  ctx.beginPath();
  ctx.arc(146, 1280, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 44px "JetBrains Mono", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(analysis.totalScore), 146, 1291);
  ctx.font = 'bold 16px "Noto Sans TC", sans-serif';
  ctx.fillText(`評級 ${analysis.grade}`, 146, 1319);
  ctx.textAlign = 'left';

  const isOk = layout.compliance?.ok ?? true;
  let headlineCert = `ZH-VB60S 預估耐受 ${analysis.maxMachineG} g｜台灣 ${analysis.maxSurvived.label} 震度`;
  if (lastTestResult) {
    if (lastTestResult.testKind === 'machine') {
      const modeName = lastTestResult.machineMode === 'sweep' ? '15→60Hz 掃頻' : `${lastTestResult.testedFreqHz}Hz 定頻`;
      headlineCert = lastTestResult.collapsed
        ? `ZH-VB60S ${modeName} 測得破壞點 ${lastTestResult.testedFreqHz} Hz（最高通過 ${lastTestResult.maxPassedFreqHz} Hz）`
        : `ZH-VB60S ${modeName} 通過認證！（峰值 ${lastTestResult.peakAccelG} g・完整度 ${lastTestResult.integrity}%）`;
    } else if (lastTestResult.highestPassed) {
      headlineCert = `最高耐震認證：台灣中央氣象署 ${lastTestResult.highestPassed.label} 震度`;
    }
  }
  ctx.fillStyle = '#2F1D13';
  ctx.font = '900 23px "Noto Sans TC", sans-serif';
  ctx.fillText(headlineCert, 232, 1238);

  ctx.fillStyle = isOk ? '#188B57' : '#D13438';
  ctx.font = '800 18px "Noto Sans TC", sans-serif';
  const compStr = isOk
    ? `✓ 符合 19.5×19.5×30 cm 裝箱限界與左右 3 cm 夾具淨空（實測 ${layout.metrics.actualSpanX}×${layout.metrics.actualSpanZ}×${layout.metrics.totalHeight} cm）`
    : `⚠️ 尺寸未合規：${layout.compliance.issues[0] || '請調整至 13.5×19.5×30 cm 淨空內'}`;
  ctx.fillText(compStr, 232, 1272);

  ctx.fillStyle = '#1A3F63';
  ctx.font = 'bold 18px "Noto Sans TC", sans-serif';
  const diffText = (originalScore !== null && analysis.totalScore > originalScore)
    ? `✨ 改良成效：原始 ${originalScore} 分 → 改良後 ${analysis.totalScore} 分（+${analysis.totalScore - originalScore} 分）｜共振點約 ${analysis.resonanceHz} Hz`
    : `重心高度 ${layout.metrics.centerOfGravityY} cm｜自然共振點約 ${analysis.resonanceHz} Hz｜總重約 ${layout.metrics.totalWeightGrams} g`;
  ctx.fillText(diffText, 232, 1306);

  ctx.fillStyle = '#553E30';
  ctx.font = '600 17px "Noto Sans TC", sans-serif';
  const fixSummary = appliedFixes && appliedFixes.length > 0
    ? `已套用建築改良：${appliedFixes.join('、')}`
    : `砌築工法：${design.bondType === 'running' ? '交丁錯縫砌法' : '齊縫直疊'}｜開窗比例：${design.openingRatio}%｜屋頂大平面自製`;
  wrapText(ctx, fixSummary, 232, 1338, 770, 26, 2);

  // 6. 底部學習反思與簽名欄
  ctx.fillStyle = '#FBF3E6';
  ctx.strokeStyle = '#E4CEB5';
  ctx.beginPath();
  ctx.roundRect(48, 1406, 984, 152, 18);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#753B18';
  ctx.font = '900 20px "Noto Sans TC", sans-serif';
  ctx.fillText('📝 建築師結構建議與課堂實作備忘', 72, 1444);

  ctx.fillStyle = '#3B281E';
  ctx.font = '500 17px "Noto Sans TC", sans-serif';
  const memoText = analysis.weakPoints.length > 0
    ? `主要結構留意點：${analysis.weakPoints.slice(0, 2).map(w => `【${w.zoneLabel}】${w.suggestion}`).join(' ')}`
    : '恭喜！結構各項力學指標均表現優異，實作時請保持糖霜均勻塗佈並確實風乾後再鎖上 ZH-VB60S 振動台實測！';
  wrapText(ctx, memoText, 72, 1478, 936, 26, 2);

  ctx.fillStyle = '#8B6E5B';
  ctx.font = '600 16px "Noto Sans TC", sans-serif';
  ctx.fillText(`三分力學七分甜生成式 AI 薑餅屋跨域課程｜${program}・${teamName}・${studentName}（${studentId}）  指導教師簽章：____________`, 72, 1540);

  return canvas.toDataURL('image/png');
}
