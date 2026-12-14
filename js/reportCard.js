// ==========================================================================
// 三分力學七分甜 — 課程組別「抗震建築認證報告」PNG 圖卡生成器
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
        // 最後一行直接截斷補省略號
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
  groupName,
  design,
  layout,
  analysis,
  originalScore,
  lastTestResult,
  sketchDataUrl,
  model3DDataUrl,
  appliedFixes
}) {
  const W = 1080;
  const H = 1320;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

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

  // 2. 頂部標題橫幅
  const grad = ctx.createLinearGradient(0, 0, W, 170);
  grad.addColorStop(0, '#5A2D14');
  grad.addColorStop(1, '#1A3F63');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, 175);

  ctx.fillStyle = '#FFD58A';
  ctx.font = 'bold 22px "Noto Sans TC", sans-serif';
  ctx.fillText('三分力學七分甜｜烘焙師的糖霜・建築師的藍圖', 48, 56);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 40px "Noto Sans TC", sans-serif';
  ctx.fillText('生成式 AI 薑餅屋抗震建築認證報告', 48, 112);

  ctx.fillStyle = '#D9E9F7';
  ctx.font = '600 22px "Noto Sans TC", sans-serif';
  const dateStr = new Date().toLocaleDateString('zh-TW');
  ctx.fillText(`組別：${groupName || '未命名組別'}   ｜   作品：${design.title || '薑餅屋'}   ｜   日期：${dateStr}`, 48, 152);

  // 3. 圖片並排區（左：手繪稿 / 右：3D 模型截圖）
  const [sketchImg, modelImg] = await Promise.all([
    loadImage(sketchDataUrl),
    loadImage(model3DDataUrl)
  ]);

  const drawFrame = (x, y, fw, fh, title, img) => {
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

    const ix = x + 16, iy = y + 50, iw = fw - 32, ih = fh - 66;
    ctx.fillStyle = '#182A3B';
    ctx.beginPath();
    ctx.roundRect(ix, iy, iw, ih, 12);
    ctx.fill();

    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(ix, iy, iw, ih, 12);
      ctx.clip();
      const scale = Math.min(iw / img.width, ih / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, ix + (iw - dw) / 2, iy + (ih - dh) / 2, dw, dh);
      ctx.restore();
    }
  };

  drawFrame(48, 205, 476, 360, 'Part 1｜學生手繪稿／實體圖稿辨識', sketchImg);
  drawFrame(556, 205, 476, 360, 'Part 2｜3D 逐磚立體化結構模型', modelImg);

  // 4. 磚塊材料清單 (BOM) 卡片
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#E4CEB5';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(48, 592, 984, 210, 18);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#753B18';
  ctx.font = '900 24px "Noto Sans TC", sans-serif';
  ctx.fillText(`🧱 統一規格 3 × 1.5 × 1 cm 薑餅磚精算清單（${layout.orientation.label}）`, 72, 636);

  const bomBoxes = [
    { label: '總備料磚數 (含10%損耗)', val: `${layout.counts.withBuffer} 塊`, sub: `淨需求 ${layout.counts.netTotal} 塊（僅計牆體與補強）` },
    { label: '四面外牆用磚', val: `${layout.counts.walls} 塊`, sub: `共 ${layout.counts.courses} 層` },
    { label: '屋頂結構做法', val: '不計磚', sub: `學生自製（約 ${layout.metrics.customRoofMass} g）` },
    { label: '補強磚／糖霜估算', val: `${layout.counts.reinforcement} 塊`, sub: `糖霜約 ${layout.metrics.icingGrams} g` }
  ];

  bomBoxes.forEach((b, i) => {
    const bx = 72 + i * 238;
    const by = 660;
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
    ctx.font = '600 15px "Noto Sans TC", sans-serif';
    ctx.fillText(b.sub, bx + 14, by + 104);
  });

  // 5. 抗震評分與振動台認證徽章
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#E4CEB5';
  ctx.beginPath();
  ctx.roundRect(48, 828, 984, 240, 18);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#1A3F63';
  ctx.font = '900 24px "Noto Sans TC", sans-serif';
  ctx.fillText('🌊 抗震力學體檢與振動台實測認證', 72, 872);

  // 分數大徽章
  const ringColor = analysis.totalScore >= 78 ? '#188B57' : (analysis.totalScore >= 64 ? '#276399' : '#D48806');
  ctx.fillStyle = ringColor;
  ctx.beginPath();
  ctx.arc(146, 965, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 44px "JetBrains Mono", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(analysis.totalScore), 146, 976);
  ctx.font = 'bold 16px "Noto Sans TC", sans-serif';
  ctx.fillText(`評級 ${analysis.grade}`, 146, 1004);
  ctx.textAlign = 'left';

  // 右側抗震成果文字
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
  ctx.font = '900 24px "Noto Sans TC", sans-serif';
  ctx.fillText(headlineCert, 235, 922);

  // 空間合規檢核標章文字
  ctx.fillStyle = isOk ? '#188B57' : '#D13438';
  ctx.font = '800 19px "Noto Sans TC", sans-serif';
  const compStr = isOk
    ? `✓ 符合 20×20×30 cm 外盒與左右各 3 cm 夾具淨空（實測 ${layout.metrics.actualSpanX}×${layout.metrics.actualSpanZ}×${layout.metrics.totalHeight} cm）`
    : `⚠️ 尺寸未合規：${layout.compliance.issues[0] || '請調整至 14×20×30 cm 淨空內'}`;
  ctx.fillText(compStr, 235, 956);

  ctx.fillStyle = '#1A3F63';
  ctx.font = 'bold 18px "Noto Sans TC", sans-serif';
  const diffText = (originalScore !== null && analysis.totalScore > originalScore)
    ? `✨ 結構改良成效：原始 ${originalScore} 分 → 改良後 ${analysis.totalScore} 分（+${analysis.totalScore - originalScore} 分）｜共振點約 ${analysis.resonanceHz} Hz`
    : `重心高度 ${layout.metrics.centerOfGravityY} cm｜自然共振點約 ${analysis.resonanceHz} Hz｜總重約 ${layout.metrics.totalWeightGrams} g`;
  ctx.fillText(diffText, 235, 990);

  ctx.fillStyle = '#553E30';
  ctx.font = '600 17px "Noto Sans TC", sans-serif';
  const fixSummary = appliedFixes && appliedFixes.length > 0
    ? `已套用建築改良：${appliedFixes.join('、')}`
    : `砌築工法：${design.bondType === 'running' ? '交丁錯縫砌法' : '齊縫直疊'}｜開窗比例：${design.openingRatio}%｜外盒餘裕良好`;
  wrapText(ctx, fixSummary, 235, 1022, 770, 26, 2);

  // 6. 底部學習反思與簽名欄
  ctx.fillStyle = '#FBF3E6';
  ctx.strokeStyle = '#E4CEB5';
  ctx.beginPath();
  ctx.roundRect(48, 1094, 984, 176, 18);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#753B18';
  ctx.font = '900 21px "Noto Sans TC", sans-serif';
  ctx.fillText('📝 建築師結構建議與課堂實作備忘', 72, 1134);

  ctx.fillStyle = '#3B281E';
  ctx.font = '500 18px "Noto Sans TC", sans-serif';
  const memoText = analysis.weakPoints.length > 0
    ? `主要結構留意點：${analysis.weakPoints.slice(0, 2).map(w => `【${w.zoneLabel}】${w.suggestion}`).join(' ')}`
    : '恭喜！結構各項力學指標均表現優異，實作時請保持糖霜均勻塗佈並等待確實風乾再進行實體振動測試！';
  wrapText(ctx, memoText, 72, 1170, 936, 28, 3);

  ctx.fillStyle = '#8B6E5B';
  ctx.font = '600 16px "Noto Sans TC", sans-serif';
  ctx.fillText('三分力學七分甜生成式 AI 薑餅屋跨域課程｜組員簽名：________________________', 72, 1252);

  return canvas.toDataURL('image/png');
}
