// ==========================================================================
// 三分力學七分甜 — Three.js 3D 逐磚建築模型、20×20×30盒框、左右3cm夾具與 ZH-VB60S 振動物理引擎
// ==========================================================================

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { BOX_CONSTRAINTS, VIBRATION_MACHINE } from './constants.js';
import { computeMachineAccelG } from './seismicEngine.js';

export class Gingerbread3DEngine {
  constructor(containerEl) {
    this.container = containerEl;
    this.options = {
      heatmap: false,
      cutaway: false,
      markers: true,
      blueprint: false,
      boxFrame: true
    };

    this.design = null;
    this.layout = null;
    this.analysis = null;

    // 物理與振動模擬狀態（支援 ZH-VB60S 垂直機械定頻/掃頻 ＋ 台灣地震水平模擬）
    this.sim = {
      running: false,
      collapsed: false,
      testKind: 'machine', // 'machine' | 'earthquake'
      elapsed: 0,
      duration: 6.0,
      // 地震模式欄位
      intensity: null,
      rampMode: false,
      rampList: [],
      rampIndex: 0,
      rampStepElapsed: 0,
      highestPassed: null,
      // ZH-VB60S 機台模式欄位
      machineMode: 'fixed', // 'fixed' | 'sweep'
      freqHz: 25,
      ampMmPP: 2.0,
      currentFreqHz: 25,
      currentAccelG: 0,
      peakAccelG: 0,
      maxPassedFreqHz: 0,
      inResonance: false,
      // 共用輸出
      integrity: 100,
      peakDriftMm: 0,
      currentPga: 0,
      onTick: null,
      onComplete: null
    };

    this.brickBodies = [];

    this._initScene();
    this._initVibrationTable();
    this._initBoxEnvelope();
    this._setupResizeObserver();
    this._startLoop();
  }

  _initScene() {
    const w = this.container.clientWidth || 640;
    const h = this.container.clientHeight || 420;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x162636, 0.0072);

    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.5, 260);
    this.camera.position.set(28, 25, 34);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true
    });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.03;
    this.controls.minDistance = 16;
    this.controls.maxDistance = 90;
    this.controls.target.set(0, 10, 0);

    const ambient = new THREE.AmbientLight(0xfff1e0, 0.74);
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xfff5e4, 1.35);
    keyLight.position.set(24, 42, 28);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 5;
    keyLight.shadow.camera.far = 120;
    const d = 32;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7cc4fa, 0.55);
    rimLight.position.set(-28, 22, -22);
    this.scene.add(rimLight);

    // 可振動台面群組
    this.shakeGroup = new THREE.Group();
    this.scene.add(this.shakeGroup);

    // 房屋本體群組
    this.houseGroup = new THREE.Group();
    this.shakeGroup.add(this.houseGroup);

    // 弱點標記群組
    this.markerGroup = new THREE.Group();
    this.houseGroup.add(this.markerGroup);

    this.dummy = new THREE.Object3D();
    this.tmpColor = new THREE.Color();
    this.clock = new THREE.Clock();
  }

  /**
   * 建立 ZH-VB60S 經濟型機械振動測試系統底座 + 20×20 cm 底板 + 左右 3 cm 警戒區與金屬夾具壓條
   */
  _initVibrationTable() {
    // 實驗室地板網格
    const floorGrid = new THREE.GridHelper(96, 32, 0x3b638c, 0x22384f);
    floorGrid.position.y = -5.6;
    this.scene.add(floorGrid);

    // 1. ZH-VB60S 靜止機體底座與四支氣囊減振避震柱
    const chassisMat = new THREE.MeshStandardMaterial({ color: 0x26384a, roughness: 0.52, metalness: 0.45 });
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(34, 3.2, 30), chassisMat);
    chassis.position.y = -4.0;
    this.scene.add(chassis);

    const springMat = new THREE.MeshStandardMaterial({ color: 0xd48c50, roughness: 0.4, metalness: 0.5 });
    for (const [sx, sz] of [[-12, -10], [12, -10], [-12, 10], [12, 10]]) {
      const mount = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.5, 1.4, 14), springMat);
      mount.position.set(sx, -1.8, sz);
      this.scene.add(mount);
    }

    // 2. ZH-VB60S 振動工作檯面（跟隨 shakeGroup 上下／水平振動）
    const tableMat = new THREE.MeshStandardMaterial({ color: 0x43576b, roughness: 0.42, metalness: 0.55 });
    const tablePlate = new THREE.Mesh(new THREE.BoxGeometry(30, 1.2, 26), tableMat);
    tablePlate.position.y = -1.1;
    tablePlate.receiveShadow = true;
    this.shakeGroup.add(tablePlate);

    // 3. 19.5 × 19.5 cm 薑餅屋專用裝箱限界底板（含中央 13.5×19.5 cm 安全區 ＋ 左右各 3 cm 紅白斜紋夾具禁建區！）
    const boardW = BOX_CONSTRAINTS.boardWidth; // 19.5 cm
    const boardD = BOX_CONSTRAINTS.boardDepth; // 19.5 cm

    const boardCanvas = document.createElement('canvas');
    boardCanvas.width = 1024;
    boardCanvas.height = 1024;
    const ctx = boardCanvas.getContext('2d');

    ctx.fillStyle = '#1F3B57';
    ctx.fillRect(0, 0, 1024, 1024);

    const pxPerCm = 1024 / boardW;
    ctx.strokeStyle = 'rgba(135, 198, 245, 0.25)';
    ctx.lineWidth = 2;
    for (let cm = 0; cm <= Math.ceil(boardW); cm++) {
      const p = cm * pxPerCm;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 1024); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(1024, p); ctx.stroke();
    }

    // 左右各 3 cm 夾具禁建區（紅白警戒斜條紋）
    const clampPx = BOX_CONSTRAINTS.clampMarginX * pxPerCm; // 3 * 51.2 = 153.6 px
    const drawHazardZone = (startX) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(startX, 0, clampPx, 1024);
      ctx.clip();
      ctx.fillStyle = '#4E1A1D';
      ctx.fillRect(startX, 0, clampPx, 1024);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.58)';
      ctx.lineWidth = 22;
      for (let y = -200; y < 1300; y += 52) {
        ctx.beginPath();
        ctx.moveTo(startX - 20, y);
        ctx.lineTo(startX + clampPx + 20, y + 110);
        ctx.stroke();
      }
      ctx.restore();

      // 邊界亮紅虛線
      const edgeX = startX === 0 ? clampPx : startX;
      ctx.strokeStyle = '#FF5252';
      ctx.lineWidth = 6;
      ctx.setLineDash([16, 10]);
      ctx.beginPath(); ctx.moveTo(edgeX, 0); ctx.lineTo(edgeX, 1024); ctx.stroke();
      ctx.setLineDash([]);

      // 禁建文字標示
      ctx.save();
      ctx.translate(startX + clampPx / 2, 512);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = '#FFE4E6';
      ctx.font = '900 34px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('內縮 3 cm 夾具固定區（禁建／禁裝飾）', 0, 12);
      ctx.restore();
    };

    drawHazardZone(0);
    drawHazardZone(1024 - clampPx);

    // 中央區標註尺寸
    ctx.fillStyle = '#FFD58A';
    ctx.font = 'bold 26px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('可建區 13.5 × 19.5 cm (裝箱限界 19.5×19.5)', 512, 46);
    ctx.fillText('◀ 3cm ▶      13.5 cm 建築淨寬      ◀ 3cm ▶', 512, 996);

    const boardTex = new THREE.CanvasTexture(boardCanvas);
    boardTex.anisotropy = 4;

    const boardSideMat = new THREE.MeshStandardMaterial({ color: 0xc9a374, roughness: 0.78 });
    const boardTopMat = new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.75 });
    const boardMesh = new THREE.Mesh(
      new THREE.BoxGeometry(boardW, 0.5, boardD),
      [boardSideMat, boardSideMat, boardTopMat, boardSideMat, boardSideMat, boardSideMat]
    );
    boardMesh.position.y = -0.25;
    boardMesh.receiveShadow = true;
    this.shakeGroup.add(boardMesh);

    // 4. 左右兩條實體銀色機械夾具壓條（壓在左右 3 cm 區外側，鎖在 ZH-VB60S 台面上！）
    this.clampMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.3,
      metalness: 0.72
    });
    const boltMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.85 });

    this.clampBars = [];
    for (const dir of [-1, 1]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.75, boardD + 1.8), this.clampMat);
      bar.position.set(dir * (boardW / 2 - 1.35), 0.38, 0);
      bar.castShadow = true;
      this.shakeGroup.add(bar);
      this.clampBars.push(bar);

      // 壓條前後兩顆固定螺絲柱
      for (const bz of [-8.8, 0, 8.8]) {
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.3, 10), boltMat);
        bolt.position.set(dir * (boardW / 2 - 1.35), 0.7, bz);
        this.shakeGroup.add(bolt);
      }
    }
  }

  /**
   * 建立 20 × 20 × 30 cm 實體裝箱限界線框（超界會變紅提醒！）
   */
  _initBoxEnvelope() {
    this.boxEnvelopeGroup = new THREE.Group();
    const { boardWidth: W, boardDepth: D, maxHeight: H } = BOX_CONSTRAINTS;

    const edgesGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(W, H, D));
    this.boxWireMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.65
    });
    const boxWire = new THREE.LineSegments(edgesGeo, this.boxWireMat);
    boxWire.position.set(0, H / 2, 0);
    this.boxEnvelopeGroup.add(boxWire);

    // 30 cm 頂部高度天花板半透明提示面
    this.boxCapMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.06,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const topCap = new THREE.Mesh(new THREE.PlaneGeometry(W, D), this.boxCapMat);
    topCap.rotation.x = -Math.PI / 2;
    topCap.position.set(0, H, 0);
    this.boxEnvelopeGroup.add(topCap);

    // 內部 14 × 20 × 30 cm 左右淨空參考垂直虛面（讓學生一眼看出 14 cm 牆寬邊界）
    const safeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(BOX_CONSTRAINTS.maxBuildWidth, H, D));
    this.safeWireMat = new THREE.LineBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.35
    });
    const safeWire = new THREE.LineSegments(safeGeo, this.safeWireMat);
    safeWire.position.set(0, H / 2, 0);
    this.boxEnvelopeGroup.add(safeWire);

    this.shakeGroup.add(this.boxEnvelopeGroup);
  }

  _setupResizeObserver() {
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
  }

  resize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  resetCamera() {
    const h = this.layout ? Math.max(15, this.layout.metrics.totalHeight) : 16;
    const dist = Math.max(30, h * 1.42 + 12);
    // 正面 3/4 建築立面視角，讓正面門窗與山牆清楚對齊原圖對照！
    this.camera.position.set(dist * 0.44, dist * 0.42, dist * 0.96);
    this.controls.target.set(0, Math.min(13, h * 0.46), 0);
    this.controls.update();
  }

  setOption(key, value) {
    this.options[key] = value;
    this._refreshVisualStyle();
  }

  updateModel(design, layout, analysis) {
    this.design = design;
    this.layout = layout;
    this.analysis = analysis;

    this.stopSimulation(true);
    this._clearHouseMeshes();

    const bricks = layout.bricks;
    const count = bricks.length;

    const brickGeo = new THREE.BoxGeometry(1, 1, 1);
    const brickMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.74,
      metalness: 0.04,
      wireframe: this.options.blueprint
    });

    this.brickMesh = new THREE.InstancedMesh(brickGeo, brickMat, Math.max(1, count));
    this.brickMesh.castShadow = true;
    this.brickMesh.receiveShadow = true;
    this.houseGroup.add(this.brickMesh);

    this.brickBodies = bricks.map((b, idx) => {
      const seed = ((idx * 9301 + 49297) % 233280) / 233280;
      const baseHex = this._getNaturalBrickColor(b, seed);
      return {
        ...b,
        baseHex,
        px: b.x, py: b.y, pz: b.z,
        vx: 0, vy: 0, vz: 0,
        arx: b.rx, ary: b.ry, arz: b.rz,
        vrx: 0, vry: 0, vrz: 0,
        detached: false
      };
    });

    this.slabGroup = new THREE.Group();
    if (!layout.metrics.isBrickRoof) {
      this._buildRoofSlab(design, layout);
    }
    this.houseGroup.add(this.slabGroup);

    this.icingGroup = new THREE.Group();
    this._buildIcingTrim(design, layout);
    this._buildOpeningsDetails(design, layout);
    this.houseGroup.add(this.icingGroup);

    this._buildWeakMarkers(design, layout, analysis);

    // 依合規檢核動態更新外盒與夾具警戒色
    const isOk = layout.compliance?.ok ?? true;
    const clampViol = layout.compliance?.clampViolationX ?? false;
    this.boxWireMat.color.setHex(isOk ? 0x38bdf8 : 0xff3b3b);
    this.boxCapMat.color.setHex(isOk ? 0x38bdf8 : 0xff3b3b);
    this.boxCapMat.opacity = isOk ? 0.05 : 0.14;
    this.safeWireMat.color.setHex(clampViol ? 0xff3b3b : 0x4ade80);
    this.safeWireMat.opacity = clampViol ? 0.85 : 0.32;
    this.clampMat.color.setHex(clampViol ? 0xef4444 : 0xcbd5e1);

    this._applyBrickTransforms();
    this._refreshVisualStyle();
  }

  _getNaturalBrickColor(b, seed) {
    if (b.part === 'buttress' || b.part === 'plinth') {
      return new THREE.Color().setHSL(0.085, 0.56, 0.52 + (seed - 0.5) * 0.06);
    }
    if (b.part === 'shearwall') {
      return new THREE.Color().setHSL(0.57, 0.42, 0.48 + (seed - 0.5) * 0.05);
    }
    if (b.part === 'roof') {
      return new THREE.Color().setHSL(0.068, 0.58, 0.38 + (seed - 0.5) * 0.06);
    }
    return new THREE.Color().setHSL(0.075, 0.58, 0.44 + (seed - 0.5) * 0.08);
  }

  _getHeatmapColor(b) {
    // 若該磚塊超出左右 3cm 夾具區或 30cm 高度，強制顯示違規亮紅！
    if (Math.abs(b.x) + b.sx * 0.5 > BOX_CONSTRAINTS.maxBuildWidth / 2 + 0.05 || b.y + b.sy * 0.5 > BOX_CONSTRAINTS.maxHeight + 0.05) {
      return new THREE.Color(0xff1744);
    }
    const risk = this.analysis?.zoneRisk?.[b.zone] ?? 0.25;
    if (risk >= 0.62) return new THREE.Color(0xe53935);
    if (risk >= 0.36) return new THREE.Color(0xf59e0b);
    return new THREE.Color(0x22a569);
  }

  _buildRoofSlab(design, layout) {
    const shape = layout.shape || design.roofType || 'gable';
    const meta = layout.shapeMeta || {};
    const W = Number(design.width);
    const D = Number(design.depth);
    const baseY = layout.metrics.baseOffsetY;
    const roofY = baseY + layout.metrics.actualWallH;
    const roofH = layout.metrics.roofH;
    const ox = layout.metrics.overhangX ?? 0.55;
    const oz = layout.metrics.overhangZ ?? 0.65;

    const slabMat = new THREE.MeshStandardMaterial({ color: 0xc97b42, roughness: 0.72 });
    const frostMat = new THREE.MeshStandardMaterial({ color: 0xfff8ee, roughness: 0.38 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: 0.28, metalness: 0.45 });
    const blueTileMat = new THREE.MeshStandardMaterial({ color: 0x1b4e89, roughness: 0.48, metalness: 0.12 });
    const glowMat = new THREE.MeshStandardMaterial({ color: 0xffe999, emissive: 0xffb830, emissiveIntensity: 0.85, roughness: 0.2 });

    // ---------------------------------------------------------------------
    // 路線一核心：通用 AI 多量體 3D 屋頂、飛簷、尖塔、拱橋與糖霜裝飾生成器
    // ---------------------------------------------------------------------
    if (meta.isCustomBlueprint && Array.isArray(meta.customVolumes)) {
      for (const v of meta.customVolumes) {
        const vMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(v.roofColor || '#C97B42'),
          roughness: 0.58,
          metalness: v.roofColor === '#F4C44E' ? 0.42 : 0.08
        });
        const topY = v.y + v.h;
        const rH = Math.max(0.6, v.roofHeight || 2.8);

        // 特殊量體本體裝飾（拱橋拱頂／多面體稜線／金字塔每層白色糖霜框線）
        if (v.kind === 'arch_bridge') {
          const archR = v.w * 0.54;
          const arch = new THREE.Mesh(new THREE.CylinderGeometry(archR, archR, v.d + 0.3, 16, 1, false, 0, Math.PI), vMat);
          arch.rotation.z = Math.PI / 2;
          arch.rotation.y = Math.PI / 2;
          arch.position.set(v.x, topY - 0.15, v.z);
          arch.castShadow = true;
          this.slabGroup.add(arch);
          const archSnow = new THREE.Mesh(new THREE.CylinderGeometry(archR + 0.13, archR + 0.13, v.d + 0.36, 16, 1, false, 0.25, Math.PI - 0.5), frostMat);
          archSnow.rotation.z = Math.PI / 2;
          archSnow.rotation.y = Math.PI / 2;
          archSnow.position.copy(arch.position);
          this.slabGroup.add(archSnow);
          continue;
        }
        if (v.kind === 'sphere') {
          const midY = v.y + v.h * 0.5;
          for (let i = 0; i < 4; i++) {
            const hoop = new THREE.Mesh(new THREE.TorusGeometry(v.rBottom * 0.99, 0.12, 6, 12), frostMat);
            hoop.rotation.y = (i / 4) * Math.PI;
            hoop.position.set(v.x, midY, v.z);
            this.slabGroup.add(hoop);
          }
          const crown = new THREE.Mesh(new THREE.CylinderGeometry(v.rBottom * 0.34, v.rBottom * 0.4, 0.4, 8), frostMat);
          crown.position.set(v.x, topY + 0.15, v.z);
          this.slabGroup.add(crown);
          continue;
        }
        if (v.kind === 'step_pyramid' && Array.isArray(v.tiers)) {
          for (const tier of v.tiers) {
            const ledge = new THREE.Mesh(new THREE.BoxGeometry(tier.tw + 0.22, 0.16, tier.td + 0.22), frostMat);
            ledge.position.set(v.x, tier.y1 + 0.05, v.z);
            this.slabGroup.add(ledge);
          }
        }
        if (v.kind === 'dome') {
          const cap = new THREE.Mesh(new THREE.SphereGeometry(Math.max(1.2, v.rBottom * 0.34), 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), frostMat);
          cap.position.set(v.x, topY - 0.2, v.z);
          this.slabGroup.add(cap);
          if (v.roof === 'none' || v.roof === 'dome') continue;
        }

        // 依該量體的 roof 型式繪製精準 3D 屋頂！
        if (v.roof === 'none') continue;

        if (v.roof === 'flat') {
          const slab = new THREE.Mesh(new THREE.BoxGeometry(v.w + 0.45, 0.55, v.d + 0.45), vMat);
          slab.position.set(v.x, topY + 0.27, v.z);
          slab.castShadow = true;
          this.slabGroup.add(slab);
          const snow = new THREE.Mesh(new THREE.BoxGeometry(v.w + 0.52, 0.16, v.d + 0.52), frostMat);
          snow.position.set(v.x, topY + 0.60, v.z);
          this.slabGroup.add(snow);
        } else if (v.roof === 'gable' || v.roof === 'steep') {
          const halfSpan = v.w / 2 + 0.38;
          const slopeLen = Math.hypot(halfSpan, rH) + 0.28;
          const angle = Math.atan2(rH, halfSpan);
          for (const dir of [-1, 1]) {
            const panel = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.45, v.d + 0.72), vMat);
            panel.position.set(v.x + dir * (halfSpan / 2), topY + rH / 2 + 0.16, v.z);
            panel.rotation.z = dir * (-angle);
            panel.castShadow = true;
            this.slabGroup.add(panel);
            const frost = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.14, v.d + 0.78), frostMat);
            frost.position.set(v.x + dir * (halfSpan / 2) + dir * 0.06, topY + rH / 2 + 0.44, v.z);
            frost.rotation.z = dir * (-angle);
            this.slabGroup.add(frost);
          }
          const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, v.d + 0.85, 8), frostMat);
          ridge.rotation.x = Math.PI / 2;
          ridge.position.set(v.x, topY + rH + 0.45, v.z);
          this.slabGroup.add(ridge);
        } else if (v.roof === 'aframe') {
          const fullH = v.h + rH;
          const topHalfW = 0.75;
          const botHalfW = v.w / 2 + 0.4;
          const dx = Math.max(0.5, botHalfW - topHalfW);
          const slopeLen = Math.hypot(dx, fullH) + 0.35;
          const angle = Math.atan2(fullH, dx);
          for (const dir of [-1, 1]) {
            const panel = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.48, v.d + 0.8), vMat);
            panel.position.set(v.x + dir * ((botHalfW + topHalfW) / 2), v.y + fullH / 2 + 0.1, v.z);
            panel.rotation.z = dir * (-angle);
            panel.castShadow = true;
            this.slabGroup.add(panel);
            const frost = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.14, v.d + 0.88), frostMat);
            frost.position.set(v.x + dir * ((botHalfW + topHalfW) / 2) + dir * 0.2, v.y + fullH / 2 + 0.2, v.z);
            frost.rotation.z = dir * (-angle);
            this.slabGroup.add(frost);
          }
        } else if (v.roof === 'shed') {
          const fullSpan = v.w + 0.7;
          const slopeLen = Math.hypot(fullSpan, rH) + 0.2;
          const angle = Math.atan2(rH, fullSpan);
          const panel = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.46, v.d + 0.7), vMat);
          panel.position.set(v.x, topY + rH / 2 + 0.25, v.z);
          panel.rotation.z = -angle;
          panel.castShadow = true;
          this.slabGroup.add(panel);
          const frost = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.14, v.d + 0.76), frostMat);
          frost.position.set(v.x + 0.04, topY + rH / 2 + 0.52, v.z);
          frost.rotation.z = -angle;
          this.slabGroup.add(frost);
        } else if (v.roof === 'cone') {
          const baseR = (v.kind === 'cylinder' ? v.rTop : Math.max(v.w, v.d) * 0.52) + 0.24;
          const collar = new THREE.Mesh(new THREE.CylinderGeometry(baseR + 0.16, baseR + 0.08, 0.4, 14), frostMat);
          collar.position.set(v.x, topY + 0.18, v.z);
          this.slabGroup.add(collar);
          const spire = new THREE.Mesh(new THREE.ConeGeometry(baseR, rH, 16), vMat);
          spire.position.set(v.x, topY + 0.35 + rH / 2, v.z);
          spire.castShadow = true;
          this.slabGroup.add(spire);
          const tip = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), frostMat);
          tip.position.set(v.x, topY + 0.35 + rH + 0.15, v.z);
          this.slabGroup.add(tip);
        } else if (v.roof === 'pyramid') {
          const topTier = v.tiers?.[v.tiers.length - 1];
          const rw = topTier ? topTier.tw : v.w;
          const rd = topTier ? topTier.td : v.d;
          const topR = Math.hypot(rw, rd) * 0.52;
          const apex = new THREE.Mesh(new THREE.ConeGeometry(topR, rH + 0.3, 4), vMat);
          apex.rotation.y = Math.PI / 4;
          apex.position.set(v.x, topY + rH / 2, v.z);
          apex.castShadow = true;
          this.slabGroup.add(apex);
        } else if (v.roof === 'dome') {
          const domeR = (v.kind === 'cylinder' ? v.rTop : Math.min(v.w, v.d) * 0.5) + 0.12;
          const domeMesh = new THREE.Mesh(new THREE.SphereGeometry(domeR, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), vMat);
          domeMesh.scale.y = Math.max(0.65, rH / Math.max(1, domeR));
          domeMesh.position.set(v.x, topY, v.z);
          domeMesh.castShadow = true;
          this.slabGroup.add(domeMesh);
        } else if (v.roof === 'lantern') {
          const rTop = v.kind === 'cylinder' ? v.rTop : Math.min(v.w, v.d) * 0.45;
          const deckR = rTop + 0.95;
          const deck = new THREE.Mesh(new THREE.CylinderGeometry(deckR, deckR * 0.94, 0.45, 20), slabMat);
          deck.position.set(v.x, topY + 0.22, v.z);
          this.slabGroup.add(deck);
          const rail = new THREE.Mesh(new THREE.TorusGeometry(deckR - 0.14, 0.11, 8, 22), slabMat);
          rail.rotation.x = Math.PI / 2;
          rail.position.set(v.x, topY + 1.25, v.z);
          this.slabGroup.add(rail);
          const lanternH = Math.max(1.8, rH * 0.45);
          const lantern = new THREE.Mesh(new THREE.CylinderGeometry(rTop * 0.78, rTop * 0.78, lanternH, 16), glowMat);
          lantern.position.set(v.x, topY + 0.45 + lanternH / 2, v.z);
          this.slabGroup.add(lantern);
          const coneH = Math.max(1.8, rH * 0.55);
          const cone = new THREE.Mesh(new THREE.ConeGeometry(rTop * 1.22, coneH, 16), vMat);
          cone.position.set(v.x, topY + 0.45 + lanternH + coneH / 2, v.z);
          cone.castShadow = true;
          this.slabGroup.add(cone);
          const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 12), frostMat);
          pearl.position.set(v.x, topY + 0.45 + lanternH + coneH + 0.2, v.z);
          this.slabGroup.add(pearl);
        } else if (v.roof === 'pagoda_tier') {
          const r1 = Math.max(v.w, v.d) * 0.74;
          const r2 = r1 * 0.72;
          const h1 = rH * 0.44;
          const h2 = rH * 0.54;
          const eave1 = new THREE.Mesh(new THREE.ConeGeometry(r1, h1, 8), vMat);
          eave1.rotation.y = Math.PI / 8;
          eave1.position.set(v.x, topY + h1 * 0.5, v.z);
          eave1.castShadow = true;
          this.slabGroup.add(eave1);
          const trim1 = new THREE.Mesh(new THREE.TorusGeometry(r1 * 0.94, 0.16, 6, 8), frostMat);
          trim1.rotation.x = Math.PI / 2;
          trim1.rotation.z = Math.PI / 8;
          trim1.position.set(v.x, topY + 0.1, v.z);
          this.slabGroup.add(trim1);
          const midDrum = new THREE.Mesh(new THREE.CylinderGeometry(r2 * 0.72, r2 * 0.76, 0.8, 8), frostMat);
          midDrum.rotation.y = Math.PI / 8;
          midDrum.position.set(v.x, topY + h1 * 0.72, v.z);
          this.slabGroup.add(midDrum);
          const eave2 = new THREE.Mesh(new THREE.ConeGeometry(r2, h2, 8), vMat);
          eave2.rotation.y = Math.PI / 8;
          eave2.position.set(v.x, topY + h1 * 0.8 + h2 * 0.5, v.z);
          eave2.castShadow = true;
          this.slabGroup.add(eave2);
          const trim2 = new THREE.Mesh(new THREE.TorusGeometry(r2 * 0.94, 0.14, 6, 8), frostMat);
          trim2.rotation.x = Math.PI / 2;
          trim2.rotation.z = Math.PI / 8;
          trim2.position.set(v.x, topY + h1 * 0.82, v.z);
          this.slabGroup.add(trim2);
          const finial = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 14), goldMat);
          finial.position.set(v.x, topY + h1 * 0.8 + h2 + 0.3, v.z);
          this.slabGroup.add(finial);
        } else if (v.roof === 'bell_spire') {
          const bell = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.9, 12), goldMat);
          bell.position.set(v.x, topY - 0.95, v.z);
          this.slabGroup.add(bell);
          const spireR = Math.hypot(v.w, v.d) * 0.56;
          const spire = new THREE.Mesh(new THREE.ConeGeometry(spireR, rH, 4), vMat);
          spire.rotation.y = Math.PI / 4;
          spire.position.set(v.x, topY + rH / 2, v.z);
          spire.castShadow = true;
          this.slabGroup.add(spire);
          const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.5, 0.24), slabMat);
          crossV.position.set(v.x, topY + rH + 0.6, v.z);
          const crossH = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.26, 0.24), slabMat);
          crossH.position.set(v.x, topY + rH + 0.85, v.z);
          this.slabGroup.add(crossV, crossH);
        }
      }
      return;
    }

    if (shape === 'igloo') {
      // 🧊 極地冰屋：頂部雪白圓頂蓋 ＋ 前方拱形隧道屋頂
      const cap = new THREE.Mesh(new THREE.SphereGeometry(Math.max(1.5, (meta.radius || 5) * 0.34), 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), frostMat);
      cap.position.set(0, roofY - 0.25, 0);
      this.slabGroup.add(cap);

      const tLen = Math.max(1.8, (meta.tunnelZ1 || 7) - (meta.tunnelZ0 || 4.5) + 0.5);
      const tMidZ = ((meta.tunnelZ0 || 4.5) + (meta.tunnelZ1 || 7)) * 0.5;
      const archR = (meta.tunnelW || 3.4) * 0.54;
      const archGeo = new THREE.CylinderGeometry(archR, archR, tLen, 16, 1, false, 0, Math.PI);
      const arch = new THREE.Mesh(archGeo, slabMat);
      arch.rotation.z = Math.PI / 2;
      arch.rotation.y = Math.PI / 2;
      arch.position.set(0, baseY + (meta.tunnelH || 3.5) - 0.2, tMidZ);
      arch.castShadow = true;
      this.slabGroup.add(arch);

      const archSnow = new THREE.Mesh(new THREE.CylinderGeometry(archR + 0.14, archR + 0.14, tLen + 0.1, 16, 1, false, 0.25, Math.PI - 0.5), frostMat);
      archSnow.rotation.z = Math.PI / 2;
      archSnow.rotation.y = Math.PI / 2;
      archSnow.position.copy(arch.position);
      this.slabGroup.add(archSnow);
    } else if (shape === 'step_pyramid') {
      // 🔺 埃及階梯金字塔：金色頂尖 ＋ 每層白色糖霜階梯邊框 ＋ 神殿入口頂蓋
      const topTier = meta.tiers?.[meta.tiers.length - 1] || { tw: 4, td: 4, y1: roofY };
      const topR = Math.hypot(topTier.tw, topTier.td) * 0.48;
      const apex = new THREE.Mesh(new THREE.ConeGeometry(topR, roofH + 0.4, 4), goldMat);
      apex.rotation.y = Math.PI / 4;
      apex.position.set(0, roofY + roofH / 2, 0);
      apex.castShadow = true;
      this.slabGroup.add(apex);

      for (const tier of (meta.tiers || [])) {
        const ledge = new THREE.Mesh(new THREE.BoxGeometry(tier.tw + 0.24, 0.18, tier.td + 0.24), frostMat);
        ledge.position.set(0, tier.y1 + 0.06, 0);
        this.slabGroup.add(ledge);
      }

      if (meta.portal) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(meta.portal.w + 0.4, 0.42, meta.portal.z1 - meta.portal.z0 + 0.5), frostMat);
        cap.position.set(0, baseY + meta.portal.h + 0.2, (meta.portal.z0 + meta.portal.z1) / 2);
        this.slabGroup.add(cap);
      }
    } else if (shape === 'lighthouse') {
      // 🗼 海港圓柱燈塔：觀景陽台欄杆 ＋ 360° 發光燈室 ＋ 彩色圓錐尖頂！
      const rTop = meta.rTop || 2.6;
      const deckR = rTop + 1.15;
      const deck = new THREE.Mesh(new THREE.CylinderGeometry(deckR, deckR * 0.94, 0.5, 20), slabMat);
      deck.position.set(0, roofY + 0.25, 0);
      this.slabGroup.add(deck);
      const deckSnow = new THREE.Mesh(new THREE.CylinderGeometry(deckR + 0.1, deckR + 0.1, 0.16, 20), frostMat);
      deckSnow.position.set(0, roofY + 0.55, 0);
      this.slabGroup.add(deckSnow);

      // 陽台圓環扶手與小柱
      const rail = new THREE.Mesh(new THREE.TorusGeometry(deckR - 0.15, 0.12, 8, 24), slabMat);
      rail.rotation.x = Math.PI / 2;
      rail.position.set(0, roofY + 1.45, 0);
      this.slabGroup.add(rail);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.0, 6), slabMat);
        post.position.set(Math.cos(a) * (deckR - 0.15), roofY + 0.95, Math.sin(a) * (deckR - 0.15));
        this.slabGroup.add(post);
      }

      // 360° 發光玻璃燈室
      const lanternH = Math.max(2.0, roofH * 0.44);
      const lantern = new THREE.Mesh(new THREE.CylinderGeometry(rTop * 0.78, rTop * 0.78, lanternH, 16), glowMat);
      lantern.position.set(0, roofY + 0.5 + lanternH / 2, 0);
      this.slabGroup.add(lantern);

      // 圓錐彩瓦尖頂＋白珠頂球
      const coneH = Math.max(2.2, roofH * 0.56);
      const coneMat = new THREE.MeshStandardMaterial({ color: 0xc94a38, roughness: 0.55 });
      const cone = new THREE.Mesh(new THREE.ConeGeometry(rTop * 1.25, coneH, 16), coneMat);
      cone.position.set(0, roofY + 0.5 + lanternH + coneH / 2, 0);
      cone.castShadow = true;
      this.slabGroup.add(cone);

      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 12), frostMat);
      pearl.position.set(0, roofY + 0.5 + lanternH + coneH + 0.25, 0);
      this.slabGroup.add(pearl);
    } else if (shape === 'pagoda') {
      // 🏯 東方亭台／中正紀念堂：雙層藍瓦八角飛簷屋頂 ＋ 白色糖霜簷邊 ＋ 金色寶頂！
      const hallW = meta.hallW || W * 0.78;
      const hallD = meta.hallD || D * 0.76;
      const r1 = Math.max(hallW, hallD) * 0.76;
      const r2 = r1 * 0.72;
      const h1 = roofH * 0.42;
      const h2 = roofH * 0.52;

      // 下層藍瓦八角飛簷
      const eave1 = new THREE.Mesh(new THREE.ConeGeometry(r1, h1, 8), blueTileMat);
      eave1.rotation.y = Math.PI / 8;
      eave1.position.set(0, roofY + h1 * 0.5, 0);
      eave1.castShadow = true;
      this.slabGroup.add(eave1);

      const trim1 = new THREE.Mesh(new THREE.TorusGeometry(r1 * 0.94, 0.18, 6, 8), frostMat);
      trim1.rotation.x = Math.PI / 2;
      trim1.rotation.z = Math.PI / 8;
      trim1.position.set(0, roofY + 0.1, 0);
      this.slabGroup.add(trim1);

      // 中間小層白糖霜過渡環
      const midDrum = new THREE.Mesh(new THREE.CylinderGeometry(r2 * 0.72, r2 * 0.76, 0.9, 8), frostMat);
      midDrum.rotation.y = Math.PI / 8;
      midDrum.position.set(0, roofY + h1 * 0.72, 0);
      this.slabGroup.add(midDrum);

      // 上層藍瓦八角攢尖頂
      const eave2 = new THREE.Mesh(new THREE.ConeGeometry(r2, h2, 8), blueTileMat);
      eave2.rotation.y = Math.PI / 8;
      eave2.position.set(0, roofY + h1 * 0.8 + h2 * 0.5, 0);
      eave2.castShadow = true;
      this.slabGroup.add(eave2);

      const trim2 = new THREE.Mesh(new THREE.TorusGeometry(r2 * 0.94, 0.16, 6, 8), frostMat);
      trim2.rotation.x = Math.PI / 2;
      trim2.rotation.z = Math.PI / 8;
      trim2.position.set(0, roofY + h1 * 0.82, 0);
      this.slabGroup.add(trim2);

      // 頂部金色葫蘆寶頂
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.62, 14, 14), goldMat);
      finial.position.set(0, roofY + h1 * 0.8 + h2 + 0.35, 0);
      this.slabGroup.add(finial);
    } else if (shape === 'castle') {
      // 🏰 童話多塔城堡：中央主殿斜頂 ＋ 四角圓錐威化尖塔帽 ＋ 糖霜垛口！
      const keepW = meta.keepW || W * 0.72;
      const keepD = meta.keepD || D * 0.68;
      const halfSpan = keepW / 2 + 0.45;
      const keepRoofH = roofH * 0.88;
      const slopeLen = Math.hypot(halfSpan, keepRoofH) + 0.25;
      const angle = Math.atan2(keepRoofH, halfSpan);

      for (const dir of [-1, 1]) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.5, keepD + 0.8), slabMat);
        panel.position.set(dir * (halfSpan / 2), roofY + keepRoofH / 2 + 0.15, 0);
        panel.rotation.z = dir * (-angle);
        panel.castShadow = true;
        this.slabGroup.add(panel);
        const frost = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.15, keepD + 0.85), frostMat);
        frost.position.set(dir * (halfSpan / 2) + dir * 0.06, roofY + keepRoofH / 2 + 0.44, 0);
        frost.rotation.z = dir * (-angle);
        this.slabGroup.add(frost);
      }

      // 四角圓塔尖頂帽
      const coneMat = new THREE.MeshStandardMaterial({ color: 0xdca05a, roughness: 0.65 });
      const tR = meta.turretR || 1.7;
      const tTopY = baseY + (meta.turretH || layout.metrics.actualWallH + 2);
      for (const [tx, tz] of (meta.turretCoords || [])) {
        const collar = new THREE.Mesh(new THREE.CylinderGeometry(tR + 0.28, tR + 0.18, 0.45, 14), frostMat);
        collar.position.set(tx, tTopY + 0.2, tz);
        this.slabGroup.add(collar);

        const spire = new THREE.Mesh(new THREE.ConeGeometry(tR + 0.15, 3.6, 14), coneMat);
        spire.position.set(tx, tTopY + 0.4 + 1.8, tz);
        spire.castShadow = true;
        this.slabGroup.add(spire);

        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), frostMat);
        tip.position.set(tx, tTopY + 4.15, tz);
        this.slabGroup.add(tip);
      }
    } else if (shape === 'church') {
      // ⛪ 哥德鐘樓教堂：主殿雙坡屋頂 ＋ 鐘樓尖塔帽 ＋ 懸吊金鐘 ＋ 薑餅十字架！
      const naveW = meta.naveW || W;
      const naveD = meta.naveD || D;
      const naveRoofH = meta.naveRoofH || 4.5;
      const halfSpan = naveW / 2 + 0.5;
      const slopeLen = Math.hypot(halfSpan, naveRoofH) + 0.25;
      const angle = Math.atan2(naveRoofH, halfSpan);

      for (const dir of [-1, 1]) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.5, naveD + 0.9), slabMat);
        panel.position.set(dir * (halfSpan / 2), roofY + naveRoofH / 2 + 0.15, 0);
        panel.rotation.z = dir * (-angle);
        panel.castShadow = true;
        this.slabGroup.add(panel);
        const frost = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.15, naveD + 0.95), frostMat);
        frost.position.set(dir * (halfSpan / 2) + dir * 0.06, roofY + naveRoofH / 2 + 0.44, 0);
        frost.rotation.z = dir * (-angle);
        this.slabGroup.add(frost);
      }

      // 鐘樓尖頂屋頂＋懸掛金鐘＋頂部十字架
      const tW = meta.towerW || 3.8;
      const tD = meta.towerD || 3.8;
      const tZ = meta.towerZ || (naveD / 2 - 1.2);
      const tTopY = baseY + (meta.towerH || layout.metrics.actualWallH + 6);
      const bell = new THREE.Mesh(new THREE.ConeGeometry(0.65, 1.0, 12), goldMat);
      bell.position.set(0, tTopY - 1.1, tZ);
      this.slabGroup.add(bell);

      const spireR = Math.hypot(tW, tD) * 0.56;
      const spireH = 3.0;
      const spire = new THREE.Mesh(new THREE.ConeGeometry(spireR, spireH, 4), slabMat);
      spire.rotation.y = Math.PI / 4;
      spire.position.set(0, tTopY + spireH / 2, tZ);
      spire.castShadow = true;
      this.slabGroup.add(spire);

      // 十字架
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.8, 0.28), slabMat);
      crossV.position.set(0, tTopY + spireH + 0.7, tZ);
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.3, 0.28), slabMat);
      crossH.position.set(0, tTopY + spireH + 1.0, tZ);
      this.slabGroup.add(crossV, crossH);
    } else if (shape === 'geodesic') {
      // ⚽ 幾何多面體球屋：頂部圓蓋 ＋ 白色糖霜經緯幾何稜線！
      const R = meta.radius || 5.2;
      const midY = baseY + (meta.pedH || 2) + (meta.sphereH || 9) * 0.5;
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.36, R * 0.42, 0.45, 8), frostMat);
      crown.position.set(0, roofY + 0.15, 0);
      this.slabGroup.add(crown);

      // 糖霜多面體稜線外環
      for (let i = 0; i < 4; i++) {
        const hoop = new THREE.Mesh(new THREE.TorusGeometry(R * 0.99, 0.14, 6, 12), frostMat);
        hoop.rotation.y = (i / 4) * Math.PI;
        hoop.position.set(0, midY, 0);
        this.slabGroup.add(hoop);
      }
    } else if (shape === 'flat') {
      const m = new THREE.Mesh(new THREE.BoxGeometry(W + 0.6, 0.7, D + 0.6), slabMat);
      m.position.set(0, roofY + 0.35, 0);
      m.castShadow = true;
      this.slabGroup.add(m);
      const icing = new THREE.Mesh(new THREE.BoxGeometry(W + 0.7, 0.2, D + 0.7), frostMat);
      icing.position.set(0, roofY + 0.76, 0);
      this.slabGroup.add(icing);
    } else if (shape === 'aframe') {
      const fullH = layout.metrics.actualWallH + roofH;
      const topHalfW = 0.85;
      const botHalfW = W / 2 + ox;
      const dx = botHalfW - topHalfW;
      const slopeLen = Math.hypot(dx, fullH) + 0.4;
      const angle = Math.atan2(fullH, dx);

      for (const dir of [-1, 1]) {
        const midX = dir * ((botHalfW + topHalfW) / 2);
        const midY = baseY + fullH / 2 + 0.1;
        const panel = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.55, D + oz * 2), slabMat);
        panel.position.set(midX, midY, 0);
        panel.rotation.z = dir * (-angle);
        panel.castShadow = true;
        this.slabGroup.add(panel);

        const frost = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.16, D + oz * 2 + 0.12), frostMat);
        frost.position.set(midX + dir * 0.25, midY + 0.14, 0);
        frost.rotation.z = dir * (-angle);
        this.slabGroup.add(frost);
      }
      const cap = new THREE.Mesh(new THREE.BoxGeometry(topHalfW * 2 + 0.6, 0.48, D + oz * 2 + 0.15), frostMat);
      cap.position.set(0, baseY + fullH + 0.25, 0);
      this.slabGroup.add(cap);
    } else if (shape === 'shed') {
      const fullSpan = W + ox * 2;
      const slopeLen = Math.hypot(fullSpan, roofH) + 0.25;
      const angle = Math.atan2(roofH, fullSpan);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.55, D + oz * 2), slabMat);
      panel.position.set(0, roofY + roofH / 2 + 0.32, 0);
      panel.rotation.z = -angle;
      panel.castShadow = true;
      this.slabGroup.add(panel);

      const frost = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.16, D + oz * 2 + 0.1), frostMat);
      frost.position.set(0.05, roofY + roofH / 2 + 0.64, 0);
      frost.rotation.z = -angle;
      this.slabGroup.add(frost);
    } else if (shape === 'gable' || shape === 'steep') {
      const innerBackingMat = new THREE.MeshStandardMaterial({ color: 0x8d4a22, roughness: 0.82 });
      const gShape = new THREE.Shape();
      gShape.moveTo(-W / 2 + 0.35, 0);
      gShape.lineTo(W / 2 - 0.35, 0);
      gShape.lineTo(0, roofH - 0.1);
      gShape.closePath();
      const gGeo = new THREE.ExtrudeGeometry(gShape, { depth: 0.3, bevelEnabled: false });
      const frontBacker = new THREE.Mesh(gGeo, innerBackingMat);
      frontBacker.position.set(0, roofY, D / 2 - 1.15);
      this.slabGroup.add(frontBacker);
      const rearBacker = new THREE.Mesh(gGeo, innerBackingMat);
      rearBacker.position.set(0, roofY, -D / 2 + 0.85);
      this.slabGroup.add(rearBacker);

      const halfSpan = W / 2 + ox;
      const slopeLen = Math.hypot(halfSpan, roofH) + 0.35;
      const angle = Math.atan2(roofH, halfSpan);
      for (const dir of [-1, 1]) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.55, D + oz * 2), slabMat);
        panel.position.set(dir * (halfSpan / 2), roofY + roofH / 2 + 0.22, 0);
        panel.rotation.z = dir * (-angle);
        panel.castShadow = true;
        this.slabGroup.add(panel);

        const frost = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.16, D + oz * 2 + 0.1), frostMat);
        frost.position.set(dir * (halfSpan / 2) + dir * 0.08, roofY + roofH / 2 + 0.53, 0);
        frost.rotation.z = dir * (-angle);
        this.slabGroup.add(frost);
      }
    }
  }

  _buildIcingTrim(design, layout) {
    if (layout.shapeMeta?.isCustomBlueprint) return;
    const shape = layout.shape || design.roofType;
    // 圓形與特殊建築已於 _buildRoofSlab 加上專屬糖霜裝飾，僅為標準矩形屋型加四角糖霜線
    if (!['gable', 'steep', 'flat', 'shed', 'aframe'].includes(shape)) return;

    const W = Number(design.width);
    const D = Number(design.depth);
    const yBase = layout.metrics.baseOffsetY;
    const wallH = layout.metrics.actualWallH;
    const roofH = layout.metrics.roofH;
    const icingMat = new THREE.MeshStandardMaterial({ color: 0xfff8ef, roughness: 0.35 });

    if (shape !== 'aframe') {
      for (const [cx, cz] of [[-W / 2, D / 2], [W / 2, D / 2], [-W / 2, -D / 2], [W / 2, -D / 2]]) {
        const strip = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, wallH, 8), icingMat);
        strip.position.set(cx, yBase + wallH / 2, cz);
        this.icingGroup.add(strip);
      }
    }

    if (shape === 'gable' || shape === 'steep' || shape === 'aframe') {
      const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, D + 1.4, 10), icingMat);
      ridge.rotation.x = Math.PI / 2;
      ridge.position.set(0, yBase + wallH + roofH + 0.55, 0);
      this.icingGroup.add(ridge);
    }
  }

  /**
   * 依據 brickEngine 精算出的 openings 陣列，建立 3D 白色糖霜門框、拱門、十字窗格與暖光玻璃！
   */
  _buildOpeningsDetails(design, layout) {
    const openings = layout.openings || [];
    if (openings.length === 0) return;

    const W = Number(design.width);
    const D = Number(design.depth);
    const yBase = layout.metrics.baseOffsetY;
    const T_b = layout.orientation.wallThick;

    const frameMat = new THREE.MeshStandardMaterial({ color: 0xfff8ef, roughness: 0.35 });
    const doorWoodMat = new THREE.MeshStandardMaterial({ color: 0x5c2e16, roughness: 0.72 });
    const knobMat = new THREE.MeshStandardMaterial({ color: 0xffd58a, roughness: 0.3, metalness: 0.4 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xffe49e,
      emissive: 0xffb74d,
      emissiveIntensity: 0.55,
      roughness: 0.25
    });

    for (const op of openings) {
      const h = op.y1 - op.y0;
      const w = op.w;
      const yMid = yBase + (op.y0 + op.y1) * 0.5;
      const frameT = 0.22;

      const group = new THREE.Group();
      if (op.side === 'front') {
        group.position.set(op.x, yMid, op.customZ !== undefined ? op.customZ : (D / 2 - T_b * 0.22));
      } else if (op.side === 'left') {
        group.position.set(op.customX !== undefined ? op.customX : (-W / 2 + T_b * 0.22), yMid, op.z);
        group.rotation.y = -Math.PI / 2;
      } else if (op.side === 'right') {
        group.position.set(op.customX !== undefined ? op.customX : (W / 2 - T_b * 0.22), yMid, op.z);
        group.rotation.y = Math.PI / 2;
      }

      if (op.type === 'door') {
        // 深可可色薑餅大門門板
        const panel = new THREE.Mesh(new THREE.BoxGeometry(w - 0.16, h - 0.08, 0.28), doorWoodMat);
        panel.position.z = -0.1;
        group.add(panel);

        // 糖霜左右門柱與門楣
        const leftJamb = new THREE.Mesh(new THREE.BoxGeometry(frameT, h, 0.38), frameMat);
        leftJamb.position.set(-w / 2 + frameT / 2, 0, 0.04);
        const rightJamb = leftJamb.clone();
        rightJamb.position.x = w / 2 - frameT / 2;
        const topLintel = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, frameT, 0.40), frameMat);
        topLintel.position.set(0, h / 2 - frameT / 2, 0.05);
        group.add(leftJamb, rightJamb, topLintel);

        // 金色糖珠門把
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), knobMat);
        knob.position.set(w * 0.26, -h * 0.06, 0.16);
        group.add(knob);
      } else {
        // 暖黃透光窗戶玻璃
        const pane = new THREE.Mesh(new THREE.BoxGeometry(w - 0.18, h - 0.18, 0.22), glassMat);
        pane.position.z = -0.06;
        group.add(pane);

        // 白色糖霜窗框四邊
        const topBar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, frameT, 0.36), frameMat);
        topBar.position.set(0, h / 2 - frameT / 2, 0.06);
        const botBar = topBar.clone();
        botBar.position.y = -h / 2 + frameT / 2;
        const leftBar = new THREE.Mesh(new THREE.BoxGeometry(frameT, h, 0.36), frameMat);
        leftBar.position.set(-w / 2 + frameT / 2, 0, 0.06);
        const rightBar = leftBar.clone();
        rightBar.position.x = w / 2 - frameT / 2;

        // 十字糖霜窗格
        const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.14, h - frameT, 0.32), frameMat);
        vBar.position.set(0, 0, 0.07);
        const hBar = new THREE.Mesh(new THREE.BoxGeometry(w - frameT, 0.14, 0.32), frameMat);
        hBar.position.set(0, 0, 0.07);

        group.add(topBar, botBar, leftBar, rightBar, vBar, hBar);
      }

      this.icingGroup.add(group);
    }
  }

  _buildWeakMarkers(design, layout, analysis) {
    while (this.markerGroup.children.length > 0) {
      const child = this.markerGroup.children.pop();
      child.geometry?.dispose();
      child.material?.dispose();
    }
    this.markerMeshes = [];

    const W = Number(design.width);
    const D = Number(design.depth);
    const yBase = layout.metrics.baseOffsetY;
    const wallH = layout.metrics.actualWallH;
    const roofH = layout.metrics.roofH;

    const zonePositions = {
      ground_openings: [0, yBase + wallH * 0.42, D / 2 + 0.7],
      roof_junction:   [W / 2 + 0.4, yBase + wallH + 0.4, D / 2 * 0.4],
      wall_joints:     [-W / 2 - 0.6, yBase + wallH * 0.55, 0],
      base_corners:    [W / 2 + 0.6, yBase + 1.2, D / 2 + 0.6],
      upper_tower:     [0, yBase + wallH + roofH * 0.6, D / 2 * 0.35]
    };

    const placedZones = new Set();
    for (const wp of analysis.weakPoints) {
      if (placedZones.has(wp.zone)) continue;
      placedZones.add(wp.zone);
      const pos = zonePositions[wp.zone] || [0, yBase + wallH, 0];
      const color = wp.severity === 'high' ? 0xff3b3b : 0xffb020;

      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(0.72, 16, 16),
        new THREE.MeshBasicMaterial({ color })
      );
      orb.position.set(...pos);

      const halo = new THREE.Mesh(
        new THREE.RingGeometry(0.92, 1.32, 24),
        new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
      );
      halo.position.set(...pos);

      this.markerGroup.add(orb);
      this.markerGroup.add(halo);
      this.markerMeshes.push({ orb, halo });
    }
  }

  _clearHouseMeshes() {
    if (this.brickMesh) {
      this.houseGroup.remove(this.brickMesh);
      this.brickMesh.geometry.dispose();
      this.brickMesh.material.dispose();
      this.brickMesh = null;
    }
    if (this.slabGroup) {
      this.houseGroup.remove(this.slabGroup);
      this.slabGroup = null;
    }
    if (this.icingGroup) {
      this.houseGroup.remove(this.icingGroup);
      this.icingGroup = null;
    }
  }

  _refreshVisualStyle() {
    if (!this.brickMesh) return;
    this.brickMesh.material.wireframe = this.options.blueprint;

    for (let i = 0; i < this.brickBodies.length; i++) {
      const b = this.brickBodies[i];
      if (this.options.heatmap) {
        this.tmpColor.copy(this._getHeatmapColor(b));
      } else {
        this.tmpColor.copy(b.baseHex);
      }
      this.brickMesh.setColorAt(i, this.tmpColor);
    }
    if (this.brickMesh.instanceColor) {
      this.brickMesh.instanceColor.needsUpdate = true;
    }

    if (this.markerGroup) {
      this.markerGroup.visible = this.options.markers && !this.sim.collapsed;
    }
    if (this.icingGroup) {
      this.icingGroup.visible = !this.options.blueprint && !this.sim.collapsed;
    }
    if (this.boxEnvelopeGroup) {
      this.boxEnvelopeGroup.visible = this.options.boxFrame;
    }

    this._applyBrickTransforms();
  }

  _applyBrickTransforms(swayX = 0, swayY = 0, swayZ = 0, twistAngle = 0) {
    if (!this.brickMesh || !this.layout) return;
    const totalH = Math.max(1, this.layout.metrics.totalHeight);

    for (let i = 0; i < this.brickBodies.length; i++) {
      const b = this.brickBodies[i];

      if (this.options.cutaway && b.side === 'front' && !this.sim.collapsed) {
        this.dummy.scale.set(0.0001, 0.0001, 0.0001);
        this.dummy.position.set(0, -100, 0);
        this.dummy.updateMatrix();
        this.brickMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      if (b.detached) {
        this.dummy.position.set(b.px, b.py, b.pz);
        this.dummy.rotation.set(b.arx, b.ary, b.arz);
      } else {
        const hFrac = Math.pow(Math.max(0, b.y) / totalH, 1.32);
        const dx = swayX * hFrac;
        const dy = swayY * hFrac;
        const dz = swayZ * hFrac;

        let x = b.x;
        let z = b.z;
        if (Math.abs(twistAngle) > 0.0001) {
          const t = twistAngle * hFrac;
          const cos = Math.cos(t);
          const sin = Math.sin(t);
          const rx = x * cos - z * sin;
          const rz = x * sin + z * cos;
          x = rx;
          z = rz;
        }

        this.dummy.position.set(x + dx, b.y + dy, z + dz);
        this.dummy.rotation.set(b.rx, b.ry + twistAngle * hFrac, b.rz);
      }

      this.dummy.scale.set(b.sx, b.sy, b.sz);
      this.dummy.updateMatrix();
      this.brickMesh.setMatrixAt(i, this.dummy.matrix);
    }

    this.brickMesh.instanceMatrix.needsUpdate = true;

    if (this.slabGroup && !this.sim.collapsed) {
      this.slabGroup.position.set(swayX, swayY, swayZ);
      this.slabGroup.rotation.y = twistAngle;
    }
    if (this.icingGroup && !this.sim.collapsed) {
      this.icingGroup.position.set(swayX * 0.6, swayY * 0.6, swayZ * 0.6);
      this.icingGroup.rotation.y = twistAngle * 0.6;
    }
  }

  /**
   * 啟動 ZH-VB60S 經濟型機械振動測試（垂直定頻 / 15→60 Hz 掃頻）
   */
  startMachineTest({ mode = 'fixed', freqHz = 25, ampMmPP = 2.0, onTick, onComplete }) {
    this.stopSimulation(true);
    this.sim.running = true;
    this.sim.collapsed = false;
    this.sim.testKind = 'machine';
    this.sim.machineMode = mode;
    this.sim.freqHz = freqHz;
    this.sim.ampMmPP = ampMmPP;
    this.sim.currentFreqHz = mode === 'sweep' ? VIBRATION_MACHINE.minFreqHz : freqHz;
    this.sim.currentAccelG = 0;
    this.sim.peakAccelG = 0;
    this.sim.maxPassedFreqHz = 0;
    this.sim.inResonance = false;
    this.sim.elapsed = 0;
    this.sim.duration = mode === 'sweep' ? 8.5 : 5.5;
    this.sim.integrity = 100;
    this.sim.peakDriftMm = 0;
    this.sim.onTick = onTick;
    this.sim.onComplete = onComplete;

    if (this.markerGroup) this.markerGroup.visible = false;
  }

  /**
   * 啟動台灣地震震度分級模擬（3級～7級水平地震波）
   */
  startEarthquake({ intensity, rampList = null, onTick, onComplete }) {
    this.stopSimulation(true);
    this.sim.running = true;
    this.sim.collapsed = false;
    this.sim.testKind = 'earthquake';
    this.sim.elapsed = 0;
    this.sim.integrity = 100;
    this.sim.peakDriftMm = 0;
    this.sim.highestPassed = null;
    this.sim.rampMode = Array.isArray(rampList) && rampList.length > 0;
    this.sim.rampList = rampList || [];
    this.sim.rampIndex = 0;
    this.sim.rampStepElapsed = 0;
    this.sim.intensity = this.sim.rampMode ? rampList[0] : intensity;
    this.sim.duration = this.sim.rampMode ? rampList.length * 2.3 : 5.4;
    this.sim.onTick = onTick;
    this.sim.onComplete = onComplete;

    if (this.markerGroup) this.markerGroup.visible = false;
  }

  stopSimulation(resetPose = true) {
    this.sim.running = false;
    this.sim.currentPga = 0;
    this.sim.currentAccelG = 0;
    this.shakeGroup.position.set(0, 0, 0);

    if (resetPose) {
      this.sim.collapsed = false;
      this.sim.integrity = 100;
      for (const b of this.brickBodies) {
        b.px = b.x; b.py = b.y; b.pz = b.z;
        b.vx = 0; b.vy = 0; b.vz = 0;
        b.arx = b.rx; b.ary = b.ry; b.arz = b.rz;
        b.vrx = 0; b.vry = 0; b.vrz = 0;
        b.detached = false;
      }
      if (this.slabGroup) {
        this.slabGroup.visible = true;
        this.slabGroup.position.set(0, 0, 0);
        this.slabGroup.rotation.set(0, 0, 0);
      }
      if (this.icingGroup) {
        this.icingGroup.visible = !this.options.blueprint;
        this.icingGroup.position.set(0, 0, 0);
        this.icingGroup.rotation.set(0, 0, 0);
      }
      if (this.markerGroup) {
        this.markerGroup.visible = this.options.markers;
      }
      this._applyBrickTransforms(0, 0, 0, 0);
    }
  }

  _triggerCollapse() {
    if (this.sim.collapsed) return;
    this.sim.collapsed = true;
    const primaryZone = this.analysis?.primaryFailureZone || 'roof_junction';

    if (this.icingGroup) this.icingGroup.visible = false;
    if (this.slabGroup) {
      this.slabGroup.position.set(1.8, -0.4, 1.5);
      this.slabGroup.rotation.set(0.32, 0.2, -0.5);
    }

    const isVertical = this.sim.testKind === 'machine';
    for (let i = 0; i < this.brickBodies.length; i++) {
      const b = this.brickBodies[i];
      if (b.course <= 0 && b.part === 'plinth') continue;

      const isPrimary = b.zone === primaryZone;
      const radialAngle = Math.atan2(b.z, b.x) + (Math.random() - 0.5) * 0.9;
      const burstSpeed = (isPrimary ? 10.5 : 5.8) + Math.random() * 5.5;

      b.detached = true;
      b.vx = Math.cos(radialAngle) * burstSpeed + (Math.random() - 0.5) * 3.5;
      b.vy = (isVertical ? 8.5 : 4.2) + (isPrimary ? 4.0 : 1.0) + Math.random() * 4.5;
      b.vz = Math.sin(radialAngle) * burstSpeed + (Math.random() - 0.5) * 3.5;
      b.vrx = (Math.random() - 0.5) * 6;
      b.vry = (Math.random() - 0.5) * 6;
      b.vrz = (Math.random() - 0.5) * 6;
    }
  }

  _stepPhysics(dt) {
    const clampedDt = Math.min(dt, 0.04);

    if (this.markerMeshes && this.markerGroup?.visible) {
      const t = performance.now() * 0.004;
      for (const m of this.markerMeshes) {
        const s = 0.9 + Math.sin(t) * 0.22;
        m.halo.scale.set(s, s, s);
        m.halo.lookAt(this.camera.position);
      }
    }

    if (!this.sim.running && !this.sim.collapsed) return;

    if (this.sim.collapsed) {
      let moving = false;
      for (const b of this.brickBodies) {
        if (!b.detached) continue;
        b.vy -= 62 * clampedDt;
        b.px += b.vx * clampedDt;
        b.py += b.vy * clampedDt;
        b.pz += b.vz * clampedDt;
        b.arx += b.vrx * clampedDt;
        b.ary += b.vry * clampedDt;
        b.arz += b.vrz * clampedDt;

        const floorY = Math.max(0.45, b.sy * 0.5);
        if (b.py < floorY) {
          b.py = floorY;
          b.vy = -b.vy * 0.24;
          b.vx *= 0.72;
          b.vz *= 0.72;
          b.vrx *= 0.65;
          b.vry *= 0.65;
          b.vrz *= 0.65;
          if (Math.abs(b.vy) < 0.6) b.vy = 0;
        }
        if (Math.abs(b.vx) > 0.15 || Math.abs(b.vy) > 0.15 || Math.abs(b.vz) > 0.15) {
          moving = true;
        }
      }
      this._applyBrickTransforms(0, 0, 0, 0);
      if (!this.sim.running && !moving) return;
    }

    if (!this.sim.running) return;

    this.sim.elapsed += clampedDt;

    if (this.sim.testKind === 'machine') {
      this._stepMachineVibration(clampedDt);
    } else {
      this._stepEarthquakeVibration(clampedDt);
    }
  }

  _stepMachineVibration(dt) {
    const score = this.analysis?.totalScore ?? 65;
    const resonanceHz = this.analysis?.resonanceHz ?? 34;
    const maxCapG = this.analysis?.maxMachineG ?? 7.5;

    const progress = Math.min(1, this.sim.elapsed / this.sim.duration);
    const freq = this.sim.machineMode === 'sweep'
      ? VIBRATION_MACHINE.minFreqHz + (VIBRATION_MACHINE.maxFreqHz - VIBRATION_MACHINE.minFreqHz) * progress
      : this.sim.freqHz;

    this.sim.currentFreqHz = Math.round(freq * 10) / 10;

    // 啟停平滑包絡
    let env = 1;
    if (progress < 0.08) env = progress / 0.08;
    else if (this.sim.machineMode === 'fixed' && progress > 0.88) env = Math.max(0, (1 - progress) / 0.12);

    const baseAccelG = computeMachineAccelG(freq, this.sim.ampMmPP) * env;
    // 共振放大倍數（當頻率逼近建築自然共振頻率時，結構應力顯著放大！）
    const freqDist = Math.abs(freq - resonanceHz);
    const resonanceBoost = 1 + 0.72 * Math.exp(-(freqDist * freqDist) / 28);
    const inResonance = freqDist <= 4.0 && env > 0.4;
    this.sim.inResonance = inResonance;

    const effectiveG = Math.min(14.0, baseAccelG * resonanceBoost);
    this.sim.currentAccelG = Math.round(baseAccelG * 10) / 10;
    this.sim.peakAccelG = Math.max(this.sim.peakAccelG, this.sim.currentAccelG);

    // 視覺化垂直高頻振動（映射到人眼可清楚觀察的 6~18 Hz 視覺節奏）
    const visualHz = 6 + ((freq - 15) / 45) * 12;
    const waveY = Math.sin(this.sim.elapsed * visualHz * Math.PI * 2) * env;
    const visualAmpY = (this.sim.ampMmPP / 2.5) * 0.58;

    // ZH-VB60S 主要是垂直振動，帶有細微機械橫向耦合
    this.shakeGroup.position.set(waveY * 0.08, waveY * visualAmpY, Math.cos(this.sim.elapsed * visualHz * 4.2) * 0.06 * env);

    // 結構彈性響應（共振時頂部晃動與上下跳動加倍）
    const stiffnessFactor = Math.max(0.35, (112 - score) / 56);
    const swayY = -waveY * visualAmpY * 0.55 * resonanceBoost;
    const swayX = Math.sin(this.sim.elapsed * visualHz * Math.PI) * 0.34 * resonanceBoost * stiffnessFactor * env;
    const swayZ = Math.cos(this.sim.elapsed * visualHz * Math.PI * 0.85) * 0.28 * resonanceBoost * stiffnessFactor * env;
    const twist = (this.design?.symmetry === 'asymmetric' ? 0.12 : 0.015) * waveY * resonanceBoost;

    const driftMm = Math.round(Math.hypot(swayX, swayY, swayZ) * 10 * 10) / 10;
    this.sim.peakDriftMm = Math.max(this.sim.peakDriftMm, driftMm);

    const demandRatio = effectiveG / Math.max(1.2, maxCapG);

    if (!this.sim.collapsed) {
      if (demandRatio < 1.0) {
        this.sim.maxPassedFreqHz = Math.max(this.sim.maxPassedFreqHz, this.sim.currentFreqHz);
      }
      const targetIntegrity = demandRatio >= 1.0
        ? Math.max(0, 100 - demandRatio * 108)
        : (demandRatio >= 0.78 ? Math.round(100 - (demandRatio - 0.68) * 140) : Math.round(100 - demandRatio * 16));

      const dropRate = demandRatio >= 1.0 ? 52 : 20;
      if (this.sim.integrity > targetIntegrity && env > 0.4) {
        this.sim.integrity = Math.max(targetIntegrity, this.sim.integrity - dropRate * dt);
      }

      if (this.sim.integrity <= 18 && demandRatio >= 1.0) {
        this.sim.integrity = 0;
        this._triggerCollapse();
        this.sim.duration = this.sim.elapsed + 1.5;
      }

      this._applyBrickTransforms(swayX, swayY, swayZ, twist);
    }

    if (this.sim.onTick) {
      this.sim.onTick({
        testKind: 'machine',
        freqHz: this.sim.currentFreqHz,
        accelG: this.sim.currentAccelG,
        wave: waveY * (inResonance ? 1.0 : 0.75),
        driftMm,
        integrity: Math.round(this.sim.integrity),
        inResonance,
        collapsed: this.sim.collapsed
      });
    }

    if (this.sim.elapsed >= this.sim.duration) {
      this._finishSimulation();
    }
  }

  _stepEarthquakeVibration(dt) {
    const score = this.analysis?.totalScore ?? 65;

    if (this.sim.rampMode) {
      this.sim.rampStepElapsed += dt;
      if (this.sim.rampStepElapsed >= 2.25) {
        if (!this.sim.collapsed) {
          this.sim.highestPassed = this.sim.intensity;
        }
        this.sim.rampIndex++;
        this.sim.rampStepElapsed = 0;
        if (this.sim.rampIndex >= this.sim.rampList.length) {
          this._finishSimulation();
          return;
        }
        this.sim.intensity = this.sim.rampList[this.sim.rampIndex];
      }
    }

    const lvl = this.sim.intensity;
    let env = 1;
    if (!this.sim.rampMode) {
      const p = this.sim.elapsed / this.sim.duration;
      if (p < 0.18) env = p / 0.18;
      else if (p > 0.78) env = Math.max(0, (1 - p) / 0.22);
    } else {
      env = Math.min(1, this.sim.rampStepElapsed / 0.35);
    }

    const t = this.sim.elapsed;
    const waveX = (Math.sin(t * lvl.freq * Math.PI * 2) * 0.7 + Math.sin(t * lvl.freq * 3.7) * 0.3) * env;
    const waveZ = (Math.cos(t * lvl.freq * Math.PI * 1.65) * 0.55 + Math.sin(t * lvl.freq * 2.9) * 0.25) * env;

    this.shakeGroup.position.set(waveX * lvl.amp, 0, waveZ * lvl.amp * 0.55);

    this.sim.currentPga = Math.round(Math.abs(waveX) * lvl.pga);
    const demandRatio = lvl.minScore / Math.max(15, score);

    const stiffnessFactor = Math.max(0.4, (115 - score) / 55);
    const swayX = -waveX * lvl.amp * 0.65 * stiffnessFactor;
    const swayZ = -waveZ * lvl.amp * 0.45 * stiffnessFactor;
    const twist = (this.design?.symmetry === 'asymmetric' ? 0.14 : 0.02) * waveX * lvl.amp;

    const driftMm = Math.round(Math.hypot(swayX, swayZ) * 10 * 10) / 10;
    this.sim.peakDriftMm = Math.max(this.sim.peakDriftMm, driftMm);

    if (!this.sim.collapsed) {
      const targetIntegrity = demandRatio >= 1.0
        ? Math.max(0, 100 - demandRatio * 108)
        : (demandRatio >= 0.84 ? Math.round(100 - (demandRatio - 0.72) * 145) : Math.round(100 - demandRatio * 18));

      const dropRate = demandRatio >= 1.0 ? 48 : 22;
      if (this.sim.integrity > targetIntegrity && env > 0.55) {
        this.sim.integrity = Math.max(targetIntegrity, this.sim.integrity - dropRate * dt);
      }

      if (this.sim.integrity <= 18 && demandRatio >= 1.0) {
        this.sim.integrity = 0;
        this._triggerCollapse();
        if (this.sim.rampMode) {
          this.sim.duration = this.sim.elapsed + 1.6;
        }
      }

      this._applyBrickTransforms(swayX, 0, swayZ, twist);
    }

    if (this.sim.onTick) {
      this.sim.onTick({
        testKind: 'earthquake',
        pga: this.sim.currentPga,
        wave: waveX,
        driftMm,
        integrity: Math.round(this.sim.integrity),
        intensity: lvl,
        collapsed: this.sim.collapsed
      });
    }

    if (this.sim.elapsed >= this.sim.duration) {
      this._finishSimulation();
    }
  }

  _finishSimulation() {
    this.sim.running = false;
    this.shakeGroup.position.set(0, 0, 0);
    if (!this.sim.collapsed) {
      this._applyBrickTransforms(0, 0, 0, 0);
      if (this.sim.testKind === 'earthquake') {
        this.sim.highestPassed = this.sim.rampMode
          ? this.sim.rampList[this.sim.rampList.length - 1]
          : this.sim.intensity;
      } else {
        this.sim.maxPassedFreqHz = this.sim.machineMode === 'sweep'
          ? VIBRATION_MACHINE.maxFreqHz
          : this.sim.freqHz;
      }
    }

    if (this.sim.onComplete) {
      this.sim.onComplete({
        testKind: this.sim.testKind,
        collapsed: this.sim.collapsed,
        integrity: Math.round(this.sim.integrity),
        peakDriftMm: this.sim.peakDriftMm,
        // 地震結果
        testedIntensity: this.sim.intensity,
        highestPassed: this.sim.highestPassed,
        rampMode: this.sim.rampMode,
        // ZH-VB60S 結果
        machineMode: this.sim.machineMode,
        testedFreqHz: this.sim.currentFreqHz,
        ampMmPP: this.sim.ampMmPP,
        peakAccelG: this.sim.peakAccelG,
        maxPassedFreqHz: this.sim.maxPassedFreqHz
      });
    }
  }

  captureSnapshot() {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  _startLoop() {
    const animate = () => {
      requestAnimationFrame(animate);
      const dt = this.clock.getDelta();
      this.controls.update();
      this._stepPhysics(dt);
      this.renderer.render(this.scene, this.camera);
    };
    animate();
  }
}
