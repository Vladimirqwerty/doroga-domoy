/* ============================================================
   ART — графический модуль игры «Дорога домой»
   Объёмный top-down: текстуры земли, постройки с гранями и тенями,
   персонажи с анимацией, свет и атмосфера.
   ============================================================ */
(function () {
  'use strict';

  /* ==================== ЦВЕТ ==================== */
  function hex2rgb(h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgb2hex(r, g, b) {
    const c = v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
    return '#' + c(r) + c(g) + c(b);
  }
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  function shade(hex, amt) {
    const [r, g, b] = hex2rgb(hex);
    if (amt >= 0) return rgb2hex(r + (255 - r) * amt, g + (255 - g) * amt, b + (255 - b) * amt);
    return rgb2hex(r * (1 + amt), g * (1 + amt), b * (1 + amt));
  }
  function mix(a, b, t) {
    const A = hex2rgb(a), B = hex2rgb(b);
    return rgb2hex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
  }
  /* порыв ветра в точке мира: −1..1, плавный и «согласованный» по карте */
  function windAt(x, y, t) {
    return Math.sin(t * 0.85 + x * 0.011 + y * 0.008) * 0.62 +
           Math.sin(t * 1.63 + x * 0.027 - y * 0.014) * 0.38;
  }

  /* ==================== ПРИМИТИВЫ ==================== */
  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function ell(ctx, x, y, rx, ry, col) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, 6.2832);
    ctx.fill();
  }
  function rect(ctx, x, y, w, h, col) {
    ctx.fillStyle = col; ctx.fillRect(x, y, w, h);
  }
  /* мягкая тень под объектом — через кэшированный спрайт (быстрее градиента) */
  let shadowSprite = null;
  function getShadowSprite() {
    if (shadowSprite) return shadowSprite;
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(0,0,0,1)');
    grd.addColorStop(0.45, 'rgba(0,0,0,0.62)');
    grd.addColorStop(0.75, 'rgba(0,0,0,0.22)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    shadowSprite = c;
    return c;
  }
  function softShadow(ctx, x, y, rx, ry, alpha) {
    const s = getShadowSprite();
    ctx.save();
    ctx.globalAlpha = alpha == null ? 0.32 : alpha;
    ctx.drawImage(s, x - rx, y - ry, rx * 2, ry * 2);
    ctx.restore();
  }
  /* объёмный бокс: верхняя грань + передняя (юг) + правая (восток) */
  function box(ctx, x, y, w, h, depth, top, front, side) {
    if (side) { rect(ctx, x + w, y, depth, h, side); }
    if (front) { rect(ctx, x, y + h, w, depth, front); }
    rect(ctx, x, y, w, h, top);
  }
  function woodPlanks(ctx, x, y, w, h, base, rnd, vertical) {
    rect(ctx, x, y, w, h, base);
    const step = 7;
    const len = vertical ? h : w;
    const n = Math.floor(len / step);
    for (let i = 0; i < n; i++) {
      const v = (rnd() - 0.5) * 0.16;
      const c = shade(base, v);
      if (vertical) rect(ctx, x, y + i * step, w, step - 1, c);
      else rect(ctx, x + i * step, y, step - 1, h, c);
    }
    // волокна
    ctx.strokeStyle = 'rgba(0,0,0,0.13)';
    ctx.lineWidth = 1;
    for (let i = 0; i < n * 2; i++) {
      ctx.beginPath();
      if (vertical) {
        const yy = y + rnd() * h;
        ctx.moveTo(x + 2 + rnd() * (w - 6), yy);
        ctx.lineTo(x + 2 + rnd() * (w - 6), yy + rnd() * 4);
      } else {
        const xx = x + rnd() * w;
        ctx.moveTo(xx, y + 2 + rnd() * (h - 6));
        ctx.lineTo(xx + rnd() * 4, y + 2 + rnd() * (h - 6));
      }
      ctx.stroke();
    }
  }
  function metalPlate(ctx, x, y, w, h, base, rnd) {
    rect(ctx, x, y, w, h, base);
    for (let i = 0; i < 5; i++) {
      rect(ctx, x, y + rnd() * h, w, 1 + rnd() * 2, shade(base, (rnd() - 0.5) * 0.2));
    }
    // заклёпки
    ctx.fillStyle = shade(base, 0.28);
    const rr = Math.max(1, Math.round(w / 12));
    for (const [px, py] of [[x + 3, y + 3], [x + w - 4, y + 3], [x + 3, y + h - 4], [x + w - 4, y + h - 4]]) {
      ctx.beginPath(); ctx.arc(px, py, rr, 0, 6.2832); ctx.fill();
    }
  }

  /* ==================== ЗЕМЛЯ ==================== */
  /* ГФ2: атлас валиден только если реально отрисуем (404 даёт onerror, но complete=true и broken-состояние) */
  function pxOk(im) { return !!im && im.complete && im.naturalWidth > 0; }

  /* ГФ2: пиксельная земля — тайловый газон (r10), город/дорога — серый тайл, разметка поверх.
     Тропы/ручей дикой глуши остаются процедурными линиями (поверх тайлов). */
  function paintGroundPx(ctx, W, H, TILE, regionAt, rnd, opts, px) {
    ctx.imageSmoothingEnabled = false;
    const S = 32, TS = 16;
    const cells = Math.ceil(W / S), rows = Math.ceil(H / S);
    /* газон: тёмная трава r11 (c1..c3) + редкие светлые блики r10 — вместо ярко-неоновой зелени */
    for (let ty = 0; ty < rows; ty++) for (let tx = 0; tx < cells; tx++) {
      const c = 1 + (tx * 3 + ty * 5) % 3;
      const light = (tx * 7 + ty * 13) % 6 === 0;
      ctx.drawImage(px.floors, c * TS, (light ? 10 : 11) * TS, TS, TS, tx * S, ty * S, S, S);
    }
    /* дикая глушь Акта 1: тропы и ручей поверх газона (без города/дороги) */
    if (opts && opts.wild) {
      ctx.strokeStyle = 'rgba(112,90,58,0.55)'; ctx.lineWidth = TILE * 0.9; ctx.lineCap = 'round';
      for (let t = 0; t < 4; t++) {
        const x0 = -40, y0 = rnd() * H, x1 = W + 40, y1 = rnd() * H;
        const mx = W * (0.3 + rnd() * 0.4), my = rnd() * H;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(mx, my, x1, y1); ctx.stroke();
      }
      ctx.lineWidth = TILE * 0.5; ctx.strokeStyle = 'rgba(126,102,64,0.35)';
      for (let t = 0; t < 3; t++) {
        const x0 = rnd() * W, y0 = -40, x1 = rnd() * W, y1 = H + 40;
        const mx = rnd() * W, my = H * (0.3 + rnd() * 0.4);
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(mx, my, x1, y1); ctx.stroke();
      }
      ctx.lineCap = 'butt';
      ctx.strokeStyle = 'rgba(88,110,96,0.5)'; ctx.lineWidth = TILE * 0.5;
      const by = H * (0.3 + rnd() * 0.4);
      ctx.beginPath(); ctx.moveTo(-20, by);
      ctx.bezierCurveTo(W * 0.3, by - 90, W * 0.6, by + 90, W + 20, by - 40); ctx.stroke();
      return;
    }
    /* город: серый тайл (брусчатка) по городским клеткам */
    const gc = Math.ceil(W / TILE);
    const isCity = (cx, cy) => regionAt(cx, cy) === 'city';
    ctx.save();
    ctx.beginPath();
    for (let cy = 0; cy < gc; cy++) for (let cx = 0; cx < gc; cx++) if (isCity(cx, cy)) ctx.rect(cx * TILE, cy * TILE, TILE, TILE);
    ctx.clip();
    for (let ty = 0; ty < rows; ty++) for (let tx = 0; tx < cells; tx++)
      ctx.drawImage(px.floors, 15 * TS, 15 * TS, TS, TS, tx * S, ty * S, S, S);
    ctx.restore();
    /* шоссе: серый тайл + жёлтая пунктирная разметка */
    const roadW = TILE * 1.8, roadY = H * 0.47, roadX = W * 0.53;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, roadY - roadW / 2, W, roadW);
    ctx.rect(roadX - roadW / 2, 0, roadW, H);
    ctx.clip();
    for (let ty = 0; ty < rows; ty++) for (let tx = 0; tx < cells; tx++)
      ctx.drawImage(px.floors, 16 * TS, 15 * TS, TS, TS, tx * S, ty * S, S, S);
    ctx.restore();
  }
  function paintGround(ctx, W, H, TILE, regionAt, rnd, opts) {
    /* ГФ2 (2026-12-16): пиксельная земля — тайлы Floors вместо процедурных пятен.
       Рисуется один раз в кэш-канвас мира. Без атласов — фолбэк на процедурный рендер. */
    const px = opts && opts.px;
    if (px && pxOk(px.floors)) { paintGroundPx(ctx, W, H, TILE, regionAt, rnd, opts, px); return; }
    ctx.fillStyle = '#3b5739';
    ctx.fillRect(0, 0, W, H);
    // плотность деталей держим постоянной при изменении размера мира
    const K = (W * H) / (2304 * 2304);
    const N = n => Math.max(1, Math.round(n * K));

    // крупные пятна породы
    for (let i = 0; i < N(420); i++) {
      const x = rnd() * W, y = rnd() * H, r = 60 + rnd() * 260;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const warm = rnd() > 0.55;
      g.addColorStop(0, warm ? 'rgba(94,74,48,0.35)' : 'rgba(74,104,66,0.35)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
    }

    // --- локации (кроме города) мягкими блоками ---
    const step = TILE * 2;
    /* р1.20: дикая глушь Акта 1 — без города и асфальта: мох, грунтовые тропы, валуны.
       Рисуем свою землю и выходим — городские блоки/дороги не трогаем. */
    if (opts && opts.wild) {
      for (let i = 0; i < N(320); i++) {
        const x = rnd() * W, y = rnd() * H, r2 = 40 + rnd() * 90;
        ell(ctx, x, y, r2, r2 * 0.7, rnd() > 0.5 ? 'rgba(64,98,56,0.5)' : 'rgba(52,80,48,0.45)');
      }
      // поляны (светлее)
      for (let i = 0; i < N(26); i++) {
        const x = rnd() * W, y = rnd() * H, r2 = 90 + rnd() * 130;
        ell(ctx, x, y, r2, r2 * 0.72, 'rgba(118,110,66,0.30)');
      }
      // грунтовые тропы — широкие кривые от края до края
      ctx.strokeStyle = 'rgba(112,90,58,0.55)'; ctx.lineWidth = TILE * 0.9; ctx.lineCap = 'round';
      for (let t = 0; t < 4; t++) {
        const x0 = -40, y0 = rnd() * H, x1 = W + 40, y1 = rnd() * H;
        const mx = W * (0.3 + rnd() * 0.4), my = rnd() * H;
        ctx.beginPath(); ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(mx, my, x1, y1); ctx.stroke();
      }
      ctx.lineWidth = TILE * 0.5; ctx.strokeStyle = 'rgba(126,102,64,0.35)';
      for (let t = 0; t < 3; t++) {
        const x0 = rnd() * W, y0 = -40, x1 = rnd() * W, y1 = H + 40;
        const mx = rnd() * W, my = H * (0.3 + rnd() * 0.4);
        ctx.beginPath(); ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(mx, my, x1, y1); ctx.stroke();
      }
      ctx.lineCap = 'butt';
      // ручей
      ctx.strokeStyle = 'rgba(88,110,96,0.5)'; ctx.lineWidth = TILE * 0.5;
      const by = H * (0.3 + rnd() * 0.4);
      ctx.beginPath(); ctx.moveTo(-20, by);
      ctx.bezierCurveTo(W * 0.3, by - 90, W * 0.6, by + 90, W + 20, by - 40); ctx.stroke();
      // крап: трава, камешки, ветки
      for (let i = 0; i < N(5200); i++) {
        const x = rnd() * W, y = rnd() * H, v = rnd();
        if (v > 0.72) rect(ctx, x, y, 2, 3, 'rgba(88,120,62,0.5)');
        else if (v > 0.4) rect(ctx, x, y, 2, 2, 'rgba(58,86,50,0.45)');
        else ell(ctx, x, y, 2 + rnd() * 3, 1.6 + rnd() * 2, 'rgba(92,88,72,0.4)');
      }
      return;
    }
    for (let ty = 0; ty < H; ty += step) {
      for (let tx = 0; tx < W; tx += step) {
        const reg = regionAt(Math.floor((tx + step / 2) / TILE), Math.floor((ty + step / 2) / TILE));
        if (reg === 'city') continue;
        ctx.save();
        ctx.globalAlpha = 0.92;
        paintRegion(ctx, tx, ty, step, reg, rnd);
        ctx.restore();
      }
    }

    // мелкая трава и камешки по зелёным местам
    for (let i = 0; i < N(9000); i++) {
      const x = rnd() * W, y = rnd() * H;
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(126,170,104,0.30)' : 'rgba(40,62,40,0.28)';
      ctx.fillRect(x, y, 1 + rnd() * 2, 2 + rnd() * 3);
    }
    for (let i = 0; i < N(700); i++) {
      const x = rnd() * W, y = rnd() * H;
      ell(ctx, x, y, 1.5 + rnd() * 2.5, 1.5 + rnd() * 2, 'rgba(120,116,104,0.5)');
    }
    // пучки травы — «пушистый» газон
    for (let i = 0; i < N(2200); i++) {
      const x = rnd() * W, y = rnd() * H;
      const n = 2 + ((rnd() * 3) | 0);
      const base = rnd() > 0.5 ? 'rgba(116,160,88,' : 'rgba(84,126,66,';
      ctx.strokeStyle = base + (0.35 + rnd() * 0.35) + ')';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (let k = 0; k < n; k++) {
        const dx = (rnd() - 0.5) * 5;
        ctx.moveTo(x + dx, y);
        ctx.quadraticCurveTo(x + dx * 1.4, y - 2.5, x + dx * 1.9 + (rnd() - 0.5) * 2, y - 4 - rnd() * 3);
      }
      ctx.stroke();
    }
    // редкие цветы и сухостой
    for (let i = 0; i < N(260); i++) {
      const x = rnd() * W, y = rnd() * H;
      const col = rnd() > 0.6 ? 'rgba(226,214,120,0.55)' : rnd() > 0.5 ? 'rgba(214,150,180,0.45)' : 'rgba(240,240,230,0.4)';
      ell(ctx, x, y, 1.4, 1.1, col);
      ctx.fillStyle = 'rgba(70,104,56,0.4)';
      ctx.fillRect(x - 0.5, y, 1, 2.5);
    }

    // --- город: единая асфальтовая поверхность, обрезанная по границе локации ---
    const cells = Math.ceil(W / TILE);
    const isCity = (cx, cy) => regionAt(cx, cy) === 'city';
    ctx.save();
    ctx.beginPath();
    for (let cy = 0; cy < cells; cy++) {
      for (let cx = 0; cx < cells; cx++) {
        if (!isCity(cx, cy)) continue;
        ctx.rect(cx * TILE, cy * TILE, TILE, TILE);
      }
    }
    ctx.clip();
    ctx.fillStyle = '#56525b';
    ctx.fillRect(0, 0, W, H);
    // пятна бетона
    for (let i = 0; i < N(300); i++) {
      const x = rnd() * W, y = rnd() * H, r = 40 + rnd() * 170;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const warm = rnd() > 0.55;
      g.addColorStop(0, warm ? 'rgba(122,110,92,0.26)' : 'rgba(58,56,66,0.3)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
    }
    // крап асфальта
    for (let i = 0; i < N(7000); i++) {
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.07)';
      ctx.fillRect(rnd() * W, rnd() * H, 2, 2);
    }
    // трещины
    ctx.strokeStyle = 'rgba(26,26,30,0.4)'; ctx.lineWidth = 1.4;
    for (let i = 0; i < N(70); i++) {
      let x = rnd() * W, y = rnd() * H;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let s = 0; s < 5; s++) { x += rnd() * 36 - 18; y += rnd() * 36 - 18; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    ctx.restore();

    // --- щебень по краю города ---
    const rub = ['#6a6560', '#7d766c', '#55504c', '#8a8073'];
    for (let cy = 0; cy < cells; cy++) {
      for (let cx = 0; cx < cells; cx++) {
        if (!isCity(cx, cy)) continue;
        const x = cx * TILE, y = cy * TILE;
        const edges = [
          [1, 0, x + TILE - 10, y, 10, TILE],
          [-1, 0, x, y, 10, TILE],
          [0, 1, x, y + TILE - 10, TILE, 10],
          [0, -1, x, y, TILE, 10]
        ];
        for (const e of edges) {
          if (isCity(cx + e[0], cy + e[1])) continue;
          for (let i = 0; i < 16; i++) {
            const px = e[2] + rnd() * e[4], py = e[3] + rnd() * e[5];
            rect(ctx, px, py, 2 + rnd() * 4, 2 + rnd() * 3, rub[(rnd() * rub.length) | 0]);
          }
        }
      }
    }

    // --- дорога поверх всего ---
    const roadW = TILE * 1.8;
    const roadY = H * 0.47, roadX = W * 0.53;
    ctx.save();
    // грунтовая обочина
    ctx.fillStyle = 'rgba(88,72,48,0.5)';
    ctx.fillRect(0, roadY - roadW / 2 - 7, W, roadW + 14);
    ctx.fillRect(roadX - roadW / 2 - 7, 0, roadW + 14, H);
    ctx.fillStyle = '#3a3a40';
    ctx.fillRect(0, roadY - roadW / 2, W, roadW);
    ctx.fillRect(roadX - roadW / 2, 0, roadW, H);
    // крап асфальта
    for (let i = 0; i < N(1400); i++) {
      const onH = rnd() > 0.5;
      const x = onH ? rnd() * W : roadX - roadW / 2 + rnd() * roadW;
      const y = onH ? roadY - roadW / 2 + rnd() * roadW : rnd() * H;
      ctx.fillStyle = 'rgba(' + (rnd() > 0.5 ? '255,255,255' : '0,0,0') + ',' + (rnd() * 0.08) + ')';
      ctx.fillRect(x, y, 2 + rnd() * 3, 2 + rnd() * 3);
    }
    // трещины
    ctx.strokeStyle = 'rgba(20,20,24,0.55)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < N(26); i++) {
      let x = rnd() * W, y = rnd() * H;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let s = 0; s < 5; s++) { x += rnd() * 40 - 20; y += rnd() * 40 - 20; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    // разметка убрана (ГФ8): асфальт без пунктира
    ctx.restore();

    // --- жизнь города: лужи, сорняки, мусор, люки ---
    const cellCount = Math.ceil(W / TILE);
    const citySpot = () => {
      for (let i = 0; i < 12; i++) {
        const cx = (rnd() * cellCount) | 0, cy = (rnd() * cellCount) | 0;
        if (isCity(cx, cy)) return [(cx + rnd()) * TILE, (cy + rnd()) * TILE];
      }
      return null;
    };
    for (let i = 0; i < N(46); i++) {
      const p = citySpot(); if (!p) continue;
      const [px, py] = p, rx = 8 + rnd() * 20, ry = rx * (0.45 + rnd() * 0.25);
      ctx.fillStyle = 'rgba(30,36,42,0.42)';
      ctx.beginPath(); ctx.ellipse(px, py, rx, ry, 0, 0, 6.2832); ctx.fill();
      ctx.fillStyle = 'rgba(96,118,132,0.30)';
      ctx.beginPath(); ctx.ellipse(px - rx * 0.15, py - ry * 0.2, rx * 0.78, ry * 0.7, 0, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = 'rgba(150,166,176,0.22)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(px, py, rx * 0.92, ry * 0.85, 0, 0, 6.2832); ctx.stroke();
    }
    // сорняки, пробившиеся сквозь асфальт
    for (let i = 0; i < N(900); i++) {
      const p = citySpot(); if (!p) continue;
      const [px, py] = p;
      ctx.strokeStyle = rnd() > 0.5 ? 'rgba(104,146,76,0.5)' : 'rgba(78,116,58,0.45)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (let k = 0; k < 3; k++) {
        const dx = (rnd() - 0.5) * 4;
        ctx.moveTo(px + dx, py);
        ctx.quadraticCurveTo(px + dx * 1.5, py - 2, px + dx * 2.2, py - 3.5 - rnd() * 3);
      }
      ctx.stroke();
    }
    // бумажный мусор и осколки
    const trashCols = ['rgba(220,216,200,0.5)', 'rgba(190,120,90,0.4)', 'rgba(140,150,160,0.45)', 'rgba(210,200,120,0.35)'];
    for (let i = 0; i < N(520); i++) {
      const p = citySpot(); if (!p) continue;
      const [px, py] = p;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rnd() * 6.2832);
      ctx.fillStyle = trashCols[(rnd() * trashCols.length) | 0];
      ctx.fillRect(-2, -1.2, 3 + rnd() * 3, 2 + rnd() * 2);
      ctx.restore();
    }
    // канализационные люки
    for (let i = 0; i < N(14); i++) {
      const p = citySpot(); if (!p) continue;
      const [px, py] = p, rr = 7 + rnd() * 2;
      ell(ctx, px, py, rr, rr * 0.72, 'rgba(34,34,38,0.75)');
      ell(ctx, px - 1, py - 1, rr * 0.78, rr * 0.54, 'rgba(78,78,84,0.85)');
      ctx.strokeStyle = 'rgba(28,28,32,0.6)'; ctx.lineWidth = 1;
      for (let k = -2; k <= 2; k++) {
        ctx.beginPath(); ctx.moveTo(px - rr * 0.6, py + k * 2); ctx.lineTo(px + rr * 0.6, py + k * 2); ctx.stroke();
      }
    }
  }

  function paintRegion(ctx, x, y, s, reg, rnd) {
    if (reg === 'forest') {
      for (let i = 0; i < 14; i++) {
        const px = x + rnd() * s, py = y + rnd() * s;
        ell(ctx, px, py, 5 + rnd() * 9, 4 + rnd() * 6, 'rgba(56,92,52,0.62)');
      }
      for (let i = 0; i < 4; i++) {
        const px = x + rnd() * s, py = y + rnd() * s;
        ctx.fillStyle = 'rgba(74,58,36,0.5)';
        ctx.fillRect(px, py, 10 + rnd() * 14, 3);
      }
    } else if (reg === 'fields') {
      ctx.strokeStyle = 'rgba(126,132,66,0.45)'; ctx.lineWidth = 3;
      for (let i = 0; i < 6; i++) {
        const py = y + (i + 0.5) * s / 6;
        ctx.beginPath();
        ctx.moveTo(x, py);
        for (let k = 0; k <= 6; k++) ctx.lineTo(x + k * s / 6, py + (rnd() - 0.5) * 5);
        ctx.stroke();
      }
    } else if (reg === 'zone') {
      for (let i = 0; i < 5; i++) {
        const px = x + rnd() * s, py = y + rnd() * s;
        ell(ctx, px, py, 8 + rnd() * 16, 6 + rnd() * 12, 'rgba(28,26,24,0.26)');
      }
      for (let i = 0; i < 8; i++) {
        const px = x + rnd() * s, py = y + rnd() * s;
        rect(ctx, px, py, 6 + rnd() * 10, 4, 'rgba(120,116,108,0.45)');
      }
    } else if (reg === 'swamp') {
      for (let i = 0; i < 6; i++) {
        const px = x + rnd() * s, py = y + rnd() * s;
        const rr = 12 + rnd() * 22;
        const g = ctx.createRadialGradient(px, py, 0, px, py, rr);
        g.addColorStop(0, 'rgba(44,58,40,0.62)');
        g.addColorStop(0.7, 'rgba(58,72,50,0.4)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(px, py, rr, 0, 6.2832); ctx.fill();
      }
    }
  }

  /* ==================== ПОСТРОЙКИ ==================== */
  /* Каждая постройка рисуется как объёмный объект в своей клетке */
  /* ГФ11: пиксельный станок (pixor-lab) — общий помощник для forge/recycler/power_st/battery/turret */
  function machinePx(ctx, key, x, y, TILE, opt) {
    const im = opt.px && opt.px[key];
    if (!pxOk(im)) return null;
    const k = TILE / 32;
    const dw = 48 * k, dh = 64 * k;
    const dx = x + TILE * 0.5 - dw / 2, dy = y + TILE * 0.92 - dh;
    softShadow(ctx, x + TILE * 0.5, y + TILE * 0.92, dw * 0.36, TILE * 0.16, 0.3);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(im, 0, 0, 48, 64, dx, dy, dw, dh);
    ctx.restore();
    return { dx, dy, dw, dh };
  }

  function drawStruct(ctx, type, x, y, TILE, opt) {
    const o = opt || {};
    const t = o.time || 0;
    const D = Math.round(TILE * 0.55);   // глубина объёма
    switch (type) {
      case 'wall_wood': {
        softShadow(ctx, x + TILE * 0.55, y + TILE * 0.95, TILE * 0.5, TILE * 0.28, 0.34);
        woodPlanks(ctx, x + TILE * 0.06, y + TILE * 0.06, TILE * 0.88, TILE * 0.82, '#7d5a33', o.rnd, true);
        // передняя грань
        woodPlanks(ctx, x + TILE * 0.06, y + TILE * 0.88, TILE * 0.88, D, '#5c4224', o.rnd, false);
        // верхний брус
        rect(ctx, x + TILE * 0.06, y + TILE * 0.06, TILE * 0.88, 3, '#9a7444');
        break;
      }
      case 'wall_metal': {
        softShadow(ctx, x + TILE * 0.55, y + TILE * 0.95, TILE * 0.5, TILE * 0.28, 0.4);
        metalPlate(ctx, x + TILE * 0.08, y + TILE * 0.08, TILE * 0.84, TILE * 0.8, '#5b636b', o.rnd);
        metalPlate(ctx, x + TILE * 0.08, y + TILE * 0.88, TILE * 0.84, D, '#3f464c', o.rnd);
        rect(ctx, x + TILE * 0.08, y + TILE * 0.08, TILE * 0.84, 3, '#8b959d');
        break;
      }
      case 'door': {
        softShadow(ctx, x + TILE * 0.55, y + TILE * 0.95, TILE * 0.45, TILE * 0.25, 0.32);
        woodPlanks(ctx, x + TILE * 0.1, y + TILE * 0.08, TILE * 0.8, TILE * 0.84, '#8a6134', o.rnd, true);
        woodPlanks(ctx, x + TILE * 0.1, y + TILE * 0.92, TILE * 0.8, D, '#63451f', o.rnd, false);
        rect(ctx, x + TILE * 0.18, y + TILE * 0.16, TILE * 0.64, 3, '#c08a4e');
        rect(ctx, x + TILE * 0.18, y + TILE * 0.72, TILE * 0.64, 3, '#c08a4e');
        ell(ctx, x + TILE * 0.76, y + TILE * 0.5, 2.6, 2.6, '#e3c96b');
        break;
      }
            case 'car_wreck': {
        // р1.38: остов машины — реалистичный разбитый седан (в стиле новой машины из пролога):
        // скруглённый кузов с гранями, смятая кабина со стойками, паутина трещин на стекле,
        // погнутый бампер, разбитая фара-гнездо, колёса (одно отлетело), пар из-под капота,
        // лужи масла и осколки — и дерево удара позади
        const cxw = x + TILE * 0.5, cyw = y + TILE * 0.5;
        const T = opt.time || 0;
        softShadow(ctx, x + TILE * 0.5, y + TILE * 0.98, TILE * 0.62, TILE * 0.22, 0.42);
        /* ГФ7: остов из TopDown Vehicles — брошенный мшистый седан (100×100, морда вправо),
           рисуем ДО дерева, чтобы ствол лёг поверх смятого носа. Фолбэк — процедурный ниже. */
        const wImg = opt.px && opt.px.carWreck;
        const pxWreck = pxOk(wImg);
        if (pxWreck) {
          ell(ctx, cxw + TILE * 0.05, cyw + TILE * 0.62, TILE * 0.78, TILE * 0.17, 'rgba(20,24,26,.5)');   // лужа масла
          ell(ctx, cxw - TILE * 0.62, cyw + TILE * 0.48, TILE * 0.30, TILE * 0.10, 'rgba(60,70,74,.35)');
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(wImg, cxw - 50, cyw - 52, 100, 100);
          ctx.restore();
        }
        // --- дерево удара (справа-сзади от смятого носа): ГФ8 — общий пиксельный спрайт, фолбэк процедурный ---
        const trX = cxw + TILE * (pxWreck ? 1.12 : 0.66), trBaseY = cyw + TILE * 0.14, trTopY = cyw - TILE * 0.72;
        if (pxOk(opt.px && opt.px.hitTree)) {
          drawHitTree(ctx, trX, trBaseY, opt.px.hitTree, TILE);
        } else {
        ctx.fillStyle = '#5d4a33';                                  // ствол
        ctx.beginPath();
        ctx.moveTo(trX - TILE * 0.07, trBaseY);
        ctx.quadraticCurveTo(trX - TILE * 0.10, trBaseY - TILE * 0.42, trX - TILE * 0.04, trTopY);
        ctx.lineTo(trX + TILE * 0.08, trTopY);
        ctx.quadraticCurveTo(trX + TILE * 0.12, trBaseY - TILE * 0.40, trX + TILE * 0.08, trBaseY);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(60,40,25,.5)';                        // ссадина на стволе от удара
        ell(ctx, trX - TILE * 0.02, trBaseY - TILE * 0.22, TILE * 0.05, TILE * 0.16, '#7a5a3a');
        ctx.fillStyle = '#3f5b38';                                  // крона
        ell(ctx, trX, trTopY - TILE * 0.18, TILE * 0.30, TILE * 0.22, '#3f5b38');
        ell(ctx, trX - TILE * 0.18, trTopY - TILE * 0.04, TILE * 0.19, TILE * 0.15, '#46653f');
        ell(ctx, trX + TILE * 0.16, trTopY - TILE * 0.06, TILE * 0.17, TILE * 0.14, '#355030');
        ell(ctx, trX - TILE * 0.02, trTopY - TILE * 0.30, TILE * 0.15, TILE * 0.12, '#46653f');
        // сломанная ветка свисает над смятым капотом
        ctx.strokeStyle = '#5d4a33'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(trX - TILE * 0.05, trTopY + TILE * 0.08);
        ctx.quadraticCurveTo(trX - TILE * 0.3, trTopY - TILE * 0.02, cxw + TILE * 0.05, cyw - TILE * 0.30);
        ctx.stroke();
        ctx.fillStyle = '#46653f';
        ell(ctx, cxw + TILE * 0.06, cyw - TILE * 0.32, TILE * 0.08, TILE * 0.06, '#46653f');
        }
        // --- кузов: скруглённый, нос вмят в дерево (процедурный фолбэк) ---
        if (!pxWreck) {
        const bx = x - TILE * 0.14, by = y + TILE * 0.22, bw = TILE * 1.26, bh = TILE * 0.58;
        // лужи масла/лужа дождя под машиной
        ell(ctx, bx + bw * 0.6, by + bh + 7, 14, 4, 'rgba(20,24,26,.55)');
        ell(ctx, bx + bw * 0.15, by + bh + 5, 9, 3, 'rgba(60,70,74,.35)');
        // нижняя тень кузова
        rect(ctx, bx + 2, by + bh * 0.62, bw - 4, bh * 0.38, '#2e3336');
        // корпус: скруглённый, крыша смещена назад (нос подмят)
        ctx.fillStyle = '#a8443c';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(bx + 2, by, bw - 4, bh, 6); else ctx.rect(bx + 2, by, bw - 4, bh);
        ctx.fill();
        ctx.strokeStyle = '#6d2f28'; ctx.lineWidth = 1.6;
        if (ctx.roundRect) ctx.roundRect(bx + 2, by, bw - 4, bh, 6); ctx.stroke();
        // объём кузова: блик по верхней кромке + тень по нижней
        ctx.fillStyle = 'rgba(255,235,190,0.18)';
        ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(bx + 4, by + 2, bw - 8, bh * 0.22, 3); ctx.fill();
        ctx.fillStyle = 'rgba(40,16,10,0.4)';
        ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(bx + 4, by + bh * 0.72, bw - 8, bh * 0.22, 3); ctx.fill();
        // смятый капот: рёбра замятия сходят на нет к дереву
        ctx.strokeStyle = '#7e352e'; ctx.lineWidth = 1.6;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(bx + bw * (0.55 + i * 0.1), by + bh * 0.18);
          ctx.quadraticCurveTo(bx + bw * (0.7 + i * 0.08), by + bh * 0.4, bx + bw * (0.62 + i * 0.1), by + bh * 0.8);
          ctx.stroke();
        }
        ell(ctx, bx + bw * 0.78, by + bh * 0.42, bw * 0.07, bh * 0.16, '#7e352e');   // вмятина
        ell(ctx, bx + bw * 0.68, by + bh * 0.66, bw * 0.05, bh * 0.10, '#6d2f28');
        // кабина: смята, со стойками
        ctx.fillStyle = '#b8574c';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(bx + bw * 0.14, by - bh * 0.5, bw * 0.52, bh * 0.62, 4); else ctx.rect(bx + bw * 0.14, by - bh * 0.5, bw * 0.52, bh * 0.62);
        ctx.fill();
        ctx.strokeStyle = '#6d2f28'; ctx.lineWidth = 1.6;
        if (ctx.roundRect) ctx.roundRect(bx + bw * 0.14, by - bh * 0.5, bw * 0.52, bh * 0.62, 4); ctx.stroke();
        // лобовое стекло — треснувшее (паутина трещин)
        ctx.fillStyle = '#20262b';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(bx + bw * 0.30, by - bh * 0.44, bw * 0.26, bh * 0.5, 3); else ctx.rect(bx + bw * 0.30, by - bh * 0.44, bw * 0.26, bh * 0.5);
        ctx.fill();
        ctx.strokeStyle = '#9fb2b8'; ctx.lineWidth = 1;
        for (let i = 0; i < 5; i++) {                               // трещины-лучи
          const ang = 0.6 + i * 1.15;
          ctx.beginPath(); ctx.moveTo(bx + bw * 0.43, by - bh * 0.2);
          ctx.lineTo(bx + bw * 0.43 + Math.cos(ang) * TILE * 0.11, by - bh * 0.2 + Math.sin(ang) * TILE * 0.09);
          ctx.stroke();
        }
        ell(ctx, bx + bw * 0.43, by - bh * 0.2, 2.5, 2, 'rgba(159,178,184,0.5)');   // точка удара
        // заднее стекло целое, с отсветом
        ctx.fillStyle = '#262c31';
        ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(bx + bw * 0.17, by - bh * 0.4, bw * 0.1, bh * 0.44, 2); ctx.fill();
        ctx.fillStyle = 'rgba(190,220,230,0.3)';
        ctx.fillRect(bx + bw * 0.185, by - bh * 0.36, 2, bh * 0.32);
        // стойки кабины
        rect(ctx, bx + bw * 0.14, by - bh * 0.5, 4, bh * 0.6, '#6d2f28');
        rect(ctx, bx + bw * 0.6, by - bh * 0.5, 4, bh * 0.58, '#6d2f28');
        // дверь водителя — распахнута (выбил её после удара)
        ctx.fillStyle = '#8a3a33';
        ctx.beginPath();
        ctx.moveTo(bx + bw * 0.22, by + bh * 0.62);
        ctx.lineTo(bx + bw * 0.10, by + bh * 1.12);                 // распахнута вниз-влево
        ctx.lineTo(bx + bw * 0.30, by + bh * 1.12);
        ctx.lineTo(bx + bw * 0.34, by + bh * 0.64);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#c9a86a';
        rect(ctx, bx + bw * 0.30, by + bh * 0.95, 4, 3, '#c9a86a');  // ручка двери
        // погнутый передний бампер (оторван, висит)
        ctx.fillStyle = '#5a2620';
        ctx.beginPath();
        ctx.moveTo(bx + bw * 0.62, by + bh * 0.9);
        ctx.quadraticCurveTo(bx + bw * 0.86, by + bh * 1.06, bx + bw * 0.98, by + bh * 0.86);
        ctx.lineTo(bx + bw * 0.94, by + bh * 1.02);
        ctx.quadraticCurveTo(bx + bw * 0.84, by + bh * 1.12, bx + bw * 0.64, by + bh * 1.02);
        ctx.closePath(); ctx.fill();
        // разбитая фара — тёмное гнездо с осколками
        ctx.fillStyle = '#1c2226';
        ell(ctx, bx + bw * 0.82, by + bh * 0.3, 6, 4, '#1c2226');
        ctx.fillStyle = 'rgba(190,220,230,0.5)';
        for (let i = 0; i < 4; i++) rect(ctx, bx + bw * 0.78 + i * 3, by + bh * 0.26 + (i % 2) * 3, 1.6, 1.6, 'rgba(190,220,230,0.55)');
        // колёса: переднее сошло с диска, заднее повернуто
        ell(ctx, bx + bw * 0.86, by + bh + 1, TILE * 0.10, TILE * 0.06, '#20262a');
        ell(ctx, bx + bw * 0.18, by + bh, TILE * 0.10, TILE * 0.06, '#20262a');
        ell(ctx, bx + bw * 1.06, by + bh * 0.78, TILE * 0.11, TILE * 0.07, '#1c2226');   // отлетевшее колесо
        ell(ctx, bx + bw * 1.06, by + bh * 0.78, TILE * 0.045, TILE * 0.03, '#3a4046');  // диск
        // осколки стекла на асфальте
        ctx.fillStyle = 'rgba(159,178,184,.8)';
        for (let i = 0; i < 7; i++) {
          const sx2 = bx + bw * 0.5 + Math.sin(i * 2.7) * bw * 0.3, sy2 = by + bh + 3 + Math.cos(i * 1.9) * 5;
          ctx.fillRect(sx2, sy2, 2, 2);
        }
        }   // !pxWreck
        // пар из-под смятого капота — живой, тянется вверх (р1.38)
        for (let i = 0; i < 3; i++) {
          const ph = ((T * 0.4 + i * 0.33) % 1);
          const py2 = cyw - TILE * 0.34 - ph * TILE * 0.9;
          const px2 = cxw + TILE * (pxWreck ? 0.78 : 0.1) + Math.sin(T * 1.4 + i * 2) * 2.5;
          const pr2 = 3 + ph * 7;
          ell(ctx, px2, py2, pr2, pr2 * 0.7, 'rgba(190,195,198,' + (0.3 * (1 - ph)).toFixed(3) + ')');
        }
        break;
      }
case 'hut': {
        /* ГФ9: пиксельная хижина — log-cabin (pixor-library-village, clean, кадр 0 — длинная стена с окнами,
           фасад к игроку, труба слева). ГФ9.1: был кадр 1 (фронтон с дверью) — юзер попросил развернуть.
           Фолбэк — процедурный сруб ниже. Живой дым и тёплое свечение — поверх спрайта. */
        const pxHut = pxOk(opt.px && opt.px.hut);
        if (pxHut) {
          const cxh = x + TILE * 0.5;
          const k = TILE / 21;                       // 96px кадр → ~164px, контент ~3T ширины
          const dw = 96 * k, dh = 96 * k;
          const dx = cxh - dw / 2, dy = y + TILE * 1.75 - dh;   // низ спрайта на уровне земли
          softShadow(ctx, cxh, y + TILE * 1.55, TILE * 1.5, TILE * 0.2, 0.32);   /* ГФ16c: тень СТРОГО в footprint 3×3 — не вылезает на проход */
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(opt.px.hut, 0, 0, 96, 96, dx, dy, dw, dh);   /* hut.png — одиночный кадр 96×96 (не лист!) */
          ctx.restore();
          // тёплое свечение окна/двери ночью
          if (opt.night) {
            const wg = ctx.createRadialGradient(cxh, y + TILE * 0.6, 2, cxh, y + TILE * 0.6, TILE * 1.1);
            wg.addColorStop(0, 'rgba(255,208,120,0.30)'); wg.addColorStop(1, 'rgba(255,208,120,0)');
            ctx.fillStyle = wg;
            ctx.beginPath(); ctx.arc(cxh, y + TILE * 0.6, TILE * 1.1, 0, 6.2832); ctx.fill();
          }
          // живой дым из трубы (труба слева на длинной стене кадра 0)
          const ct = opt.time || 0, chX = dx + dw * 0.20, chY = dy + dh * 0.30;
          for (let i = 0; i < 4; i++) {
            const ph = ((ct * 0.28 + i * 0.25) % 1);
            const sy2 = chY - ph * TILE * 1.5;
            const sx2 = chX + Math.sin(ct * 1.1 + i * 2.1) * 3 + ph * TILE * 0.55;
            const sr2 = TILE * (0.09 + ph * 0.16);
            const sa2 = 0.5 * (1 - ph) * (i === 0 ? 0.9 : 1);
            ell(ctx, sx2, sy2, sr2, sr2 * 0.72, 'rgba(176,176,170,' + sa2.toFixed(3) + ')');
          }
          break;
        }
        // р1.23: хижина-сруб — НОВАЯ БАЗА Акта 1, ещё крупнее (референс «Чёрный Стартатель»):
        // спрайт ~4.1T на подложке 3×3, высокая крыша, крыльцо, окно, поленница, дымок
        const bx = x - TILE * 1.55, by = y - TILE * 0.7;   // левый верх дома
        const bw = TILE * 4.1, bh = TILE * 2.1;
        softShadow(ctx, bx + bw * 0.5, by + bh + TILE * 0.3, bw * 0.5, TILE * 0.28, 0.45);
        // сруб: бревенчатая стена
        ctx.fillStyle = '#6f5538';
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeStyle = '#56412b'; ctx.lineWidth = 2.6;           // горизонтальные брёвна
        for (let i = 0; i < 10; i++) {
          const ly = by + bh * (0.1 + i * 0.09);
          ctx.beginPath(); ctx.moveTo(bx, ly);
          ctx.lineTo(bx + bw, ly); ctx.stroke();
          if (i % 3 === 1) ell(ctx, bx + bw * (0.18 + ((i * 29) % 60) / 100), ly - 2, 1.8, 1.3, '#3e2e1c');   // р1.40: сучки
        }
        /* р1.40: тень от козырька крыши на верхней стене */
        ctx.fillStyle = 'rgba(24,14,6,0.35)';
        ctx.fillRect(bx, by, bw, bh * 0.1);
        ctx.strokeStyle = '#46351f'; ctx.lineWidth = 3.4;           // торцы брёвен (углы)
        ctx.strokeRect(bx, by, bw, bh);
        // высокая двускатная крыша со свесами — ЦЕЛЬНАЯ (р1.33: не было «дыры» у пика)
        ctx.fillStyle = '#7d4c30';
        ctx.beginPath();
        ctx.moveTo(bx - TILE * 0.42, by + TILE * 0.14);
        ctx.lineTo(bx + bw * 0.5, by - TILE * 1.5);
        ctx.lineTo(bx + bw + TILE * 0.42, by + TILE * 0.14);
        ctx.closePath(); ctx.fill();
        // тень нижнего ската внутри крыши (без выхода за контур)
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(bx - TILE * 0.42, by + TILE * 0.14);
        ctx.lineTo(bx + bw * 0.5, by - TILE * 1.5);
        ctx.lineTo(bx + bw + TILE * 0.42, by + TILE * 0.14);
        ctx.closePath(); ctx.clip();
        ctx.fillStyle = 'rgba(40,22,10,0.28)';
        ctx.beginPath();
        ctx.moveTo(bx - TILE * 0.42, by + TILE * 0.14);
        ctx.lineTo(bx + bw * 0.5, by - TILE * 1.1);
        ctx.lineTo(bx + bw + TILE * 0.42, by + TILE * 0.14);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,235,190,0.10)';
        ctx.fillRect(bx - TILE * 0.42, by + TILE * 0.02, bw + TILE * 0.84, TILE * 0.16);
        ctx.restore();
        ctx.strokeStyle = '#5c3824'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(bx - TILE * 0.42, by + TILE * 0.14);
        ctx.lineTo(bx + bw * 0.5, by - TILE * 1.5); ctx.lineTo(bx + bw + TILE * 0.42, by + TILE * 0.14); ctx.stroke();
        /* р1.40: гонты — ряды дранки на скатах (крыша не плоская заливка) */
        ctx.strokeStyle = 'rgba(58,34,18,0.5)'; ctx.lineWidth = 1.5;
        const pkY = by - TILE * 1.5, evY = by + TILE * 0.14;
        for (let r2 = 1; r2 <= 3; r2++) {
          const ry = pkY + (evY - pkY) * (r2 / 3.4);
          const half = ((ry - pkY) / (evY - pkY)) * (bw * 0.5 + TILE * 0.42);
          ctx.beginPath(); ctx.moveTo(bx + bw * 0.5 - half, ry); ctx.lineTo(bx + bw * 0.5 + half, ry); ctx.stroke();
        }
        /* р1.40: мох на скате */
        ell(ctx, bx + bw * 0.2, by - TILE * 0.55, 6, 3, 'rgba(90,130,70,0.35)');
        ell(ctx, bx + bw * 0.72, by - TILE * 0.9, 5, 2.5, 'rgba(90,130,70,0.3)');
        // каменная труба; дым — ЖИВОЙ: поднимается, дрейфует по ветру, рассеивается (р1.35)
        ctx.fillStyle = '#60605c';
        ctx.fillRect(bx + bw * 0.72, by - TILE * 1.48, TILE * 0.34, TILE * 1.1);
        ctx.fillStyle = '#4c4c48';
        ctx.fillRect(bx + bw * 0.72, by - TILE * 1.48, TILE * 0.34, TILE * 0.16);
        const ct = opt.time || 0;
        for (let i = 0; i < 4; i++) {
          const ph = ((ct * 0.28 + i * 0.25) % 1);                      // 0..1 цикл дымка
          const sy2 = by - TILE * 1.62 - ph * TILE * 1.5;              // подъём
          const sx2 = bx + bw * 0.79 + Math.sin(ct * 1.1 + i * 2.1) * 3 + ph * TILE * 0.55;   // дрейф вправо
          const sr2 = TILE * (0.09 + ph * 0.16);                       // расширяется
          const sa2 = 0.5 * (1 - ph) * (i === 0 ? 0.9 : 1);
          ell(ctx, sx2, sy2, sr2, sr2 * 0.72, 'rgba(176,176,170,' + sa2.toFixed(3) + ')');
        }
        // тёплое окно с рамой-крестом
        ctx.fillStyle = '#2a2118';
        ctx.fillRect(bx + bw * 0.07, by + bh * 0.24, TILE * 0.86, TILE * 0.8);
        ctx.fillStyle = 'rgba(240,192,90,.8)';
        ctx.fillRect(bx + bw * 0.11, by + bh * 0.32, TILE * 0.66, TILE * 0.6);
        ctx.strokeStyle = '#3e2e1c'; ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(bx + bw * 0.31, by + bh * 0.24); ctx.lineTo(bx + bw * 0.31, by + bh * 0.74);
        ctx.moveTo(bx + bw * 0.07, by + bh * 0.5); ctx.lineTo(bx + bw * 0.55, by + bh * 0.5);
        ctx.stroke();
        // дверь в центре нижней стены
        ctx.fillStyle = '#3a2b19';
        ctx.fillRect(bx + bw * 0.5, by + bh * 0.36, TILE * 0.86, bh * 0.64 + TILE * 0.06);
        ctx.strokeStyle = '#2a1e10'; ctx.lineWidth = 2.5;
        ctx.strokeRect(bx + bw * 0.5, by + bh * 0.36, TILE * 0.86, bh * 0.64 + TILE * 0.06);
        ctx.fillStyle = '#8a744a';
        ctx.fillRect(bx + bw * 0.5 + TILE * 0.66, by + bh * 0.68, 5, 5);   // ручка
        // крыльцо со ступеньками
        ctx.fillStyle = '#55452e';
        ctx.fillRect(bx + bw * 0.42, by + bh + TILE * 0.05, TILE * 1.06, TILE * 0.24);
        ctx.fillRect(bx + bw * 0.46, by + bh + TILE * 0.05, TILE * 0.98, TILE * 0.12);
        // поленница у правой стены
        for (let i = 0; i < 4; i++) {
          ell(ctx, bx + bw * 0.93 + i * 3, by + bh - TILE * (0.5 - i * 0.22), TILE * 0.2, TILE * 0.11, i % 2 ? '#7a5636' : '#6b4a2e');
        }
        break;
      }
      case 'trap': {
        ell(ctx, x + TILE / 2, y + TILE / 2, TILE * 0.34, TILE * 0.3, 'rgba(18,16,20,0.75)');
        ctx.strokeStyle = '#c86adf'; ctx.lineWidth = 2;
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(x + TILE / 2 + i * 8, y + TILE * 0.26);
          ctx.lineTo(x + TILE / 2 + i * 8, y + TILE * 0.74);
          ctx.stroke();
        }
        break;
      }
      case 'farm': {
        rect(ctx, x + TILE * 0.08, y + TILE * 0.12, TILE * 0.84, TILE * 0.8, '#4a3524');
        for (let i = 0; i < 4; i++) {
          const px = x + TILE * (0.18 + i * 0.21);
          rect(ctx, px, y + TILE * 0.18, TILE * 0.12, TILE * 0.68, '#6b4a2f');
          const sway = Math.sin(t * 2 + i) * 1.5;
          for (let k = 0; k < 3; k++) {
            const gy = y + TILE * (0.3 + k * 0.2);
            rect(ctx, px + TILE * 0.03 + sway * (k / 3), gy, 2.5, TILE * 0.16, '#79b03c');
            ell(ctx, px + TILE * 0.06 + sway * (k / 3), gy, 3, 2.4, '#a8d15c');
          }
        }
        break;
      }
      case 'solar': {
        softShadow(ctx, x + TILE * 0.55, y + TILE * 0.95, TILE * 0.45, TILE * 0.22, 0.3);
        // опора
        rect(ctx, x + TILE * 0.45, y + TILE * 0.6, 4, TILE * 0.3, '#4b5259');
        // панель под углом
        ctx.save();
        ctx.translate(x + TILE / 2, y + TILE * 0.42);
        ctx.transform(1, -0.32, 0.32, 1, 0, 0);
        const w = TILE * 0.78, h = TILE * 0.5;
        rect(ctx, -w / 2, -h / 2, w, h, '#16304a');
        ctx.strokeStyle = 'rgba(126,224,208,0.85)'; ctx.lineWidth = 1.4;
        for (let i = 1; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-w / 2 + i * w / 3, -h / 2); ctx.lineTo(-w / 2 + i * w / 3, h / 2); ctx.stroke(); }
        ctx.beginPath(); ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); ctx.stroke();
        ctx.strokeStyle = '#9fb6c4'; ctx.lineWidth = 1.6; ctx.strokeRect(-w / 2, -h / 2, w, h);
        ctx.restore();
        if (!o.night) { ell(ctx, x + TILE * 0.78, y + TILE * 0.16, 3, 3, '#7ee0d0'); }
        break;
      }
      case 'generator': {
        softShadow(ctx, x + TILE * 0.55, y + TILE * 0.92, TILE * 0.45, TILE * 0.25, 0.34);
        metalPlate(ctx, x + TILE * 0.12, y + TILE * 0.18, TILE * 0.7, TILE * 0.62, '#4a5057', o.rnd);
        metalPlate(ctx, x + TILE * 0.12, y + TILE * 0.8, TILE * 0.7, D, '#333940', o.rnd);
        // выхлопная труба
        rect(ctx, x + TILE * 0.66, y + TILE * 0.02, 5, TILE * 0.24, '#3a4046');
        // крыльчатка
        const on = o.fuel !== false;
        ctx.save();
        ctx.translate(x + TILE * 0.34, y + TILE * 0.42);
        ctx.rotate(t * (on ? 6 : 0));
        ctx.fillStyle = on ? '#c8a04a' : '#5a5a52';
        for (let i = 0; i < 4; i++) { ctx.rotate(1.5708); ctx.fillRect(-1.5, -8, 3, 8); }
        ctx.restore();
        ell(ctx, x + TILE * 0.34, y + TILE * 0.42, 6, 6, on ? '#2b2f33' : '#31353a');
        ell(ctx, x + TILE * 0.78, y + TILE * 0.26, 2.6, 2.6, on ? '#7ee081' : '#7a3030');
        break;
      }
      case 'battery': {
        /* ГФ11: пиксельный станок (brain-jar) + индикатор заряда */
        const mb = machinePx(ctx, 'mBattery', x, y, TILE, opt);
        if (mb) {
          const e = opt.energy != null ? opt.energy : 1;
          const col = e > 0.5 ? '#7ee0d0' : e > 0.2 ? '#f0c05a' : '#e4635a';
          const blink = (Math.sin(t * 3) + 1) / 2;
          ell(ctx, mb.dx + mb.dw * 0.5, mb.dy + mb.dh * 0.25, 3 + blink * 1.6, 3 + blink * 1.6, col === '#7ee0d0' ? 'rgba(126,224,208,' + (0.3 + blink * 0.35).toFixed(3) + ')' : col === '#f0c05a' ? 'rgba(240,192,90,' + (0.3 + blink * 0.35).toFixed(3) + ')' : 'rgba(228,99,90,' + (0.35 + blink * 0.4).toFixed(3) + ')');
          break;
        }
        softShadow(ctx, x + TILE * 0.55, y + TILE * 0.9, TILE * 0.35, TILE * 0.2, 0.3);
        rect(ctx, x + TILE * 0.26, y + TILE * 0.16, TILE * 0.48, TILE * 0.68, '#2c3a42');
        rect(ctx, x + TILE * 0.26, y + TILE * 0.84, TILE * 0.48, D, '#1f2a31');
        rect(ctx, x + TILE * 0.42, y + TILE * 0.08, TILE * 0.16, 4, '#5a6a73');
        const e = clamp(o.energy || 0, 0, 1);
        rect(ctx, x + TILE * 0.3, y + TILE * 0.3, TILE * 0.4 * e, TILE * 0.12, '#7ee0d0');
        ctx.strokeStyle = '#4a5a63'; ctx.lineWidth = 1;
        ctx.strokeRect(x + TILE * 0.26, y + TILE * 0.16, TILE * 0.48, TILE * 0.68);
        break;
      }
      case 'turret': {
        /* ГФ11: пиксельный станок (crystal-ball) + прицельная линия по aim */
        const mt = machinePx(ctx, 'mTurret', x, y, TILE, opt);
        if (mt) {
          if (opt.aim != null) {
            ctx.strokeStyle = 'rgba(228,99,90,0.4)'; ctx.lineWidth = 1.2;
            ctx.setLineDash([4, 5]);
            ctx.beginPath();
            ctx.moveTo(x + TILE * 0.5, mt.dy + mt.dh * 0.35);
            ctx.lineTo(x + TILE * 0.5 + Math.cos(opt.aim) * TILE * 1.9, mt.dy + mt.dh * 0.35 + Math.sin(opt.aim) * TILE * 1.9);
            ctx.stroke();
            ctx.setLineDash([]);
          }
          break;
        }
        softShadow(ctx, x + TILE * 0.55, y + TILE * 0.9, TILE * 0.42, TILE * 0.22, 0.34);
        // основание
        rect(ctx, x + TILE * 0.18, y + TILE * 0.34, TILE * 0.64, TILE * 0.5, '#39424a');
        rect(ctx, x + TILE * 0.18, y + TILE * 0.84, TILE * 0.64, D, '#272d33');
        // купол
        const g = ctx.createRadialGradient(x + TILE * 0.42, y + TILE * 0.34, 2, x + TILE * 0.5, y + TILE * 0.42, TILE * 0.3);
        g.addColorStop(0, o.powered ? '#9fe8ff' : '#6b4040');
        g.addColorStop(1, o.powered ? '#3d6f80' : '#3a2a2a');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x + TILE * 0.5, y + TILE * 0.42, TILE * 0.26, 0, 6.2832); ctx.fill();
        // ствол
        const a = o.aim || 0;
        ctx.save();
        ctx.translate(x + TILE * 0.5, y + TILE * 0.42);
        ctx.rotate(a);
        rect(ctx, 0, -3, TILE * 0.42, 6, '#20262b');
        rect(ctx, TILE * 0.3, -4, 5, 8, '#454d55');
        ctx.restore();
        break;
      }
      case 'lamp': {
        softShadow(ctx, x + TILE * 0.55, y + TILE * 0.92, TILE * 0.25, TILE * 0.14, 0.28);
        rect(ctx, x + TILE * 0.46, y + TILE * 0.24, 4, TILE * 0.62, '#3a4249');
        ell(ctx, x + TILE * 0.5, y + TILE * 0.92, 6, 3, '#2f363c');
        if (o.powered) {
          const g = ctx.createRadialGradient(x + TILE * 0.5, y + TILE * 0.22, 1, x + TILE * 0.5, y + TILE * 0.22, TILE * 0.3);
          g.addColorStop(0, 'rgba(255,240,190,0.95)');
          g.addColorStop(1, 'rgba(255,220,140,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(x + TILE * 0.5, y + TILE * 0.22, TILE * 0.3, 0, 6.2832); ctx.fill();
          ell(ctx, x + TILE * 0.5, y + TILE * 0.22, 5, 5, '#ffe9a8');
        } else ell(ctx, x + TILE * 0.5, y + TILE * 0.22, 4.5, 4.5, '#5a5a52');
        break;
      }
      case 'bench': {
        softShadow(ctx, x + TILE * 0.55, y + TILE * 0.92, TILE * 0.44, TILE * 0.2, 0.3);
        rect(ctx, x + TILE * 0.08, y + TILE * 0.42, TILE * 0.84, TILE * 0.42, '#6b4a2b');
        rect(ctx, x + TILE * 0.08, y + TILE * 0.84, TILE * 0.84, D, '#4a3220');
        rect(ctx, x + TILE * 0.08, y + TILE * 0.42, TILE * 0.84, 3, '#9a7444');
        // инструменты
        rect(ctx, x + TILE * 0.18, y + TILE * 0.3, 3, TILE * 0.14, '#b9c2c9');
        rect(ctx, x + TILE * 0.3, y + TILE * 0.32, TILE * 0.18, 3, '#8a6134');
        ell(ctx, x + TILE * 0.68, y + TILE * 0.34, 4, 4, '#c8a04a');
        break;
      }
      case 'medpost': {   /* р1.44: полноценное здание 2×2 — сруб, крыша, крыльцо-тент, щит с крестом, каталка */
        /* ГФ9: пиксельный медпункт — cottage (pixor-library-village, clean, кадр 0 — соломенная крыша).
           Поверх — щит с красным крестом (геймплейный маркер), ночное свечение, каталка. Фолбэк — процедурный ниже. */
        const pxMed = pxOk(opt.px && opt.px.medpost);
        if (pxMed) {
          const bxm = x - TILE * 0.12, bym = y - TILE * 0.85;
          const bwm = TILE * 2.9, bhm = TILE * 1.6;
          const k = TILE / 25;                       // 96px кадр → ~138px
          const dw = 96 * k, dh = 96 * k;
          const dx = bxm + bwm * 0.5 - dw / 2, dy = bym + bhm + TILE * 0.15 - dh;   // низ на уровне земли
          softShadow(ctx, bxm + bwm * 0.5, bym + bhm + TILE * 0.12, bwm * 0.34, TILE * 0.14, 0.32);   /* ГФ16c: тень в границах 2×2 footprint */
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(opt.px.medpost, 0, 0, 96, 96, dx, dy, dw, dh);
          ctx.restore();
          // щит с красным крестом на фронтоне (маркер медпункта)
          const sgx = dx + dw * 0.5, sgy = dy + dh * 0.30, sgw = TILE * 0.42;
          ctx.fillStyle = '#efe9dc';
          ctx.fillRect(sgx - sgw / 2, sgy, sgw, sgw * 0.88);
          ctx.strokeStyle = '#b8b0a0'; ctx.lineWidth = 2;
          ctx.strokeRect(sgx - sgw / 2, sgy, sgw, sgw * 0.88);
          ctx.fillStyle = '#b8433a';
          ctx.fillRect(sgx - sgw * 0.10, sgy + sgw * 0.10, sgw * 0.20, sgw * 0.68);
          ctx.fillRect(sgx - sgw * 0.34, sgy + sgw * 0.32, sgw * 0.68, sgw * 0.24);
          // тёплое окно: ночью светится — внутри кто-то дежурит
          const ngt = opt.night, wxx = dx + dw * 0.28, wyy = dy + dh * 0.62;
          ctx.fillStyle = ngt ? '#ffd98a' : 'rgba(42,33,24,0.0)';
          ctx.fillRect(wxx - TILE * 0.26, wyy - TILE * 0.26, TILE * 0.52, TILE * 0.52);
          if (ngt) {
            const wg = ctx.createRadialGradient(wxx, wyy, 2, wxx, wyy, TILE * 0.9);
            wg.addColorStop(0, 'rgba(255,214,140,0.35)'); wg.addColorStop(1, 'rgba(255,214,140,0)');
            ctx.fillStyle = wg;
            ctx.beginPath(); ctx.arc(wxx, wyy, TILE * 0.9, 0, 6.2832); ctx.fill();
          }
          // каталка-носилки у входа: рама + колёса + валик
          ctx.strokeStyle = '#8d959b'; ctx.lineWidth = 2;
          ctx.strokeRect(bxm + bwm * 1.04, bym + bhm * 0.62, TILE * 0.5, TILE * 0.16);
          ell(ctx, bxm + bwm * 1.07, bym + bhm * 0.82, 3, 3, '#3a4046');
          ell(ctx, bxm + bwm * 1.27, bym + bhm * 0.82, 3, 3, '#3a4046');
          ell(ctx, bxm + bwm * 1.29, bym + bhm * 0.58, 5, 3.4, '#dfe5e8');
          break;
        }
        const bx = x - TILE * 0.12, by = y - TILE * 0.85;
        const bw = TILE * 2.9, bh = TILE * 1.6;
        softShadow(ctx, bx + bw * 0.5, by + bh + TILE * 0.22, bw * 0.48, TILE * 0.22, 0.42);
        // сруб: бревенчатая стена (тон хижины)
        ctx.fillStyle = '#6f5538';
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeStyle = '#56412b'; ctx.lineWidth = 2.2;
        for (let i = 0; i < 7; i++) {
          const ly = by + bh * (0.12 + i * 0.135);
          ctx.beginPath(); ctx.moveTo(bx, ly); ctx.lineTo(bx + bw, ly); ctx.stroke();
          if (i % 2 === 1) ell(ctx, bx + bw * (0.15 + ((i * 37) % 55) / 100), ly - 1.6, 1.5, 1.1, '#3e2e1c');
        }
        ctx.fillStyle = 'rgba(24,14,6,0.32)';
        ctx.fillRect(bx, by, bw, bh * 0.11);
        ctx.strokeStyle = '#46351f'; ctx.lineWidth = 3;
        ctx.strokeRect(bx, by, bw, bh);
        // двускатная крыша со свесами и дранкой
        ctx.fillStyle = '#7d4c30';
        ctx.beginPath();
        ctx.moveTo(bx - TILE * 0.3, by + TILE * 0.12);
        ctx.lineTo(bx + bw * 0.5, by - TILE * 1.15);
        ctx.lineTo(bx + bw + TILE * 0.3, by + TILE * 0.12);
        ctx.closePath(); ctx.fill();
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(bx - TILE * 0.3, by + TILE * 0.12);
        ctx.lineTo(bx + bw * 0.5, by - TILE * 1.15);
        ctx.lineTo(bx + bw + TILE * 0.3, by + TILE * 0.12);
        ctx.closePath(); ctx.clip();
        ctx.fillStyle = 'rgba(40,22,10,0.26)';
        ctx.beginPath();
        ctx.moveTo(bx - TILE * 0.3, by + TILE * 0.12);
        ctx.lineTo(bx + bw * 0.5, by - TILE * 0.85);
        ctx.lineTo(bx + bw + TILE * 0.3, by + TILE * 0.12);
        ctx.closePath(); ctx.fill();
        ctx.restore();
        ctx.strokeStyle = '#5c3824'; ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.moveTo(bx - TILE * 0.3, by + TILE * 0.12);
        ctx.lineTo(bx + bw * 0.5, by - TILE * 1.15); ctx.lineTo(bx + bw + TILE * 0.3, by + TILE * 0.12); ctx.stroke();
        ctx.strokeStyle = 'rgba(58,34,18,0.5)'; ctx.lineWidth = 1.3;
        const mpk = by - TILE * 1.15, mev = by + TILE * 0.12;
        for (let r3 = 1; r3 <= 3; r3++) {
          const ry = mpk + (mev - mpk) * (r3 / 3.4);
          const half = ((ry - mpk) / (mev - mpk)) * (bw * 0.5 + TILE * 0.3);
          ctx.beginPath(); ctx.moveTo(bx + bw * 0.5 - half, ry); ctx.lineTo(bx + bw * 0.5 + half, ry); ctx.stroke();
        }
        ell(ctx, bx + bw * 0.22, by - TILE * 0.4, 5, 2.5, 'rgba(90,130,70,0.32)');
        // белый щит с красным крестом на фронтоне
        ctx.fillStyle = '#efe9dc';
        ctx.fillRect(bx + bw * 0.5 - TILE * 0.34, by + bh * 0.02, TILE * 0.68, TILE * 0.6);
        ctx.strokeStyle = '#b8b0a0'; ctx.lineWidth = 2;
        ctx.strokeRect(bx + bw * 0.5 - TILE * 0.34, by + bh * 0.02, TILE * 0.68, TILE * 0.6);
        ctx.fillStyle = '#b8433a';
        ctx.fillRect(bx + bw * 0.5 - TILE * 0.07, by + bh * 0.08, TILE * 0.14, TILE * 0.46);
        ctx.fillRect(bx + bw * 0.5 - TILE * 0.22, by + bh * 0.2, TILE * 0.44, TILE * 0.13);
        // тёплое окно: ночью светится — внутри кто-то дежурит
        const night = opt.night;
        ctx.fillStyle = night ? '#ffd98a' : '#2a2118';
        ctx.fillRect(bx + bw * 0.1, by + bh * 0.3, TILE * 0.62, TILE * 0.62);
        ctx.strokeStyle = '#3a2c1c'; ctx.lineWidth = 2;
        ctx.strokeRect(bx + bw * 0.1, by + bh * 0.3, TILE * 0.62, TILE * 0.62);
        ctx.beginPath(); ctx.moveTo(bx + bw * 0.1 + TILE * 0.31, by + bh * 0.3); ctx.lineTo(bx + bw * 0.1 + TILE * 0.31, by + bh * 0.3 + TILE * 0.62);
        ctx.moveTo(bx + bw * 0.1, by + bh * 0.3 + TILE * 0.31); ctx.lineTo(bx + bw * 0.1 + TILE * 0.62, by + bh * 0.3 + TILE * 0.31); ctx.stroke();
        if (night) {
          const wg = ctx.createRadialGradient(bx + bw * 0.22, by + bh * 0.52, 2, bx + bw * 0.22, by + bh * 0.52, TILE * 0.9);
          wg.addColorStop(0, 'rgba(255,214,140,0.35)'); wg.addColorStop(1, 'rgba(255,214,140,0)');
          ctx.fillStyle = wg;
          ctx.beginPath(); ctx.arc(bx + bw * 0.22, by + bh * 0.52, TILE * 0.9, 0, 6.2832); ctx.fill();
        }
        // дверь под тентом-крыльцом
        ctx.fillStyle = '#4a3220';
        ctx.fillRect(bx + bw * 0.66, by + bh * 0.34, TILE * 0.56, TILE * 0.9);
        ctx.strokeStyle = '#33221c'; ctx.lineWidth = 2;
        ctx.strokeRect(bx + bw * 0.66, by + bh * 0.34, TILE * 0.56, TILE * 0.9);
        ell(ctx, bx + bw * 0.71, by + bh * 0.78, 2, 2, '#c8a04a');
        // крыльцо-тент: столбики + полосатый навес
        ctx.strokeStyle = '#46351f'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(bx + bw * 0.6, by + bh + 2); ctx.lineTo(bx + bw * 0.6, by + bh - TILE * 0.34);
        ctx.moveTo(bx + bw + 2, by + bh + 2); ctx.lineTo(bx + bw + 2, by + bh - TILE * 0.34); ctx.stroke();
        ctx.fillStyle = '#b8433a';
        ctx.beginPath(); ctx.moveTo(bx + bw * 0.55, by + bh - TILE * 0.34);
        ctx.lineTo(bx + bw + TILE * 0.08, by + bh - TILE * 0.34);
        ctx.lineTo(bx + bw + TILE * 0.02, by + bh - TILE * 0.12);
        ctx.lineTo(bx + bw * 0.54, by + bh - TILE * 0.12);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(240,232,214,0.85)';
        for (let s3 = 0; s3 < 3; s3++) ctx.fillRect(bx + bw * (0.585 + s3 * 0.12), by + bh - TILE * 0.335, TILE * 0.06, TILE * 0.18);
        // каталка-носилки у входа: рама + колёса + валик
        ctx.strokeStyle = '#8d959b'; ctx.lineWidth = 2;
        ctx.strokeRect(bx + bw * 1.04, by + bh * 0.62, TILE * 0.5, TILE * 0.16);
        ell(ctx, bx + bw * 1.07, by + bh * 0.82, 3, 3, '#3a4046');
        ell(ctx, bx + bw * 1.27, by + bh * 0.82, 3, 3, '#3a4046');
        ell(ctx, bx + bw * 1.29, by + bh * 0.58, 5, 3.4, '#dfe5e8');
        break;
      }
      case 'medpost_part': {   /* р1.44: блокиратор коллизии медпункта — невидим */
        break;
      }
      case 'lab': {   /* Э4: стол с колбами, вытяжка, тёплый свет */
        /* ГФ10: пиксельная лаборатория — lab-bench + test-tubes (pixor-lab, clean), lab.png 48×72.
           Фолбэк — процедурный стол ниже. Пульс бирюзового света у пробирок сохранён. */
        const pxLab = pxOk(opt.px && opt.px.lab);
        if (pxLab) {
          const k = TILE / 32;
          const dw = 48 * k, dh = 72 * k;
          const dx = x + TILE * 0.5 - dw / 2, dy = y + TILE * 0.95 - dh;   // низ на уровне земли
          softShadow(ctx, x + TILE * 0.5, y + TILE * 0.95, dw * 0.4, TILE * 0.18, 0.3);
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(opt.px.lab, 0, 0, 48, 72, dx, dy, dw, dh);
          ctx.restore();
          // пульс бирюзового света у пробирок (где химия «работает»)
          const pulse = (Math.sin(t * 2.4) + 1) / 2;
          const tx = dx + dw * 0.35, ty = dy + dh * 0.18;
          ell(ctx, tx, ty, 3 + pulse * 2, 3 + pulse * 2, 'rgba(126,224,208,' + (0.25 + pulse * 0.35).toFixed(3) + ')');
          ell(ctx, tx, ty, 1.6, 1.6, '#9ff0e2');
          break;
        }
        softShadow(ctx, x + TILE * 0.55, y + TILE * 0.92, TILE * 0.44, TILE * 0.2, 0.3);
        rect(ctx, x + TILE * 0.08, y + TILE * 0.42, TILE * 0.84, TILE * 0.4, '#3c4a52');
        rect(ctx, x + TILE * 0.08, y + TILE * 0.82, TILE * 0.84, D, '#2b363d');
        rect(ctx, x + TILE * 0.08, y + TILE * 0.42, TILE * 0.84, 3, '#5c6d76');
        // колбы с жидкостью
        ell(ctx, x + TILE * 0.3, y + TILE * 0.34, 4, 5, '#7ee0d0');
        ell(ctx, x + TILE * 0.44, y + TILE * 0.32, 3.5, 4.5, '#a7e05a');
        ell(ctx, x + TILE * 0.58, y + TILE * 0.34, 4, 5, '#e0b062');
        rect(ctx, x + TILE * 0.24, y + TILE * 0.36, TILE * 0.42, 3, '#8d959b');
        break;
      }
      case 'forge': {
        /* ГФ11: пиксельный станок (alembic) + живое пламя при работе */
        const mf = machinePx(ctx, 'mForge', x, y, TILE, opt);
        if (mf) {
          if (opt.fuel !== false) {
            const fg = ctx.createRadialGradient(mf.dx + mf.dw * 0.5, mf.dy + mf.dh * 0.3, 1, mf.dx + mf.dw * 0.5, mf.dy + mf.dh * 0.3, TILE * 0.3);
            fg.addColorStop(0, 'rgba(255,214,120,0.8)');
            fg.addColorStop(0.5, 'rgba(255,120,40,0.45)');
            fg.addColorStop(1, 'rgba(255,80,20,0)');
            ctx.fillStyle = fg;
            ctx.beginPath(); ctx.arc(mf.dx + mf.dw * 0.5, mf.dy + mf.dh * 0.3, TILE * 0.3, 0, 6.2832); ctx.fill();
          }
          break;
        }
        softShadow(ctx, x + TILE * 0.55, y + TILE * 0.92, TILE * 0.44, TILE * 0.2, 0.32);
        rect(ctx, x + TILE * 0.1, y + TILE * 0.4, TILE * 0.8, TILE * 0.46, '#4a332b');
        rect(ctx, x + TILE * 0.1, y + TILE * 0.86, TILE * 0.8, D, '#33221c');
        // горн с огнём
        const fg = ctx.createRadialGradient(x + TILE * 0.36, y + TILE * 0.5, 1, x + TILE * 0.36, y + TILE * 0.5, TILE * 0.24);
        fg.addColorStop(0, 'rgba(255,214,120,0.95)');
        fg.addColorStop(0.5, 'rgba(255,120,40,0.6)');
        fg.addColorStop(1, 'rgba(255,80,20,0)');
        ctx.fillStyle = fg;
        ctx.beginPath(); ctx.arc(x + TILE * 0.36, y + TILE * 0.5, TILE * 0.24, 0, 6.2832); ctx.fill();
        // наковальня
        rect(ctx, x + TILE * 0.6, y + TILE * 0.46, TILE * 0.22, TILE * 0.1, '#3a4046');
        rect(ctx, x + TILE * 0.68, y + TILE * 0.56, TILE * 0.06, TILE * 0.16, '#2a2f34');
        break;
      }
      case 'recycler': {
        /* ГФ11: пиксельный станок (mortar-pestle) + пульс выхода */
        const mr = machinePx(ctx, 'mRecycler', x, y, TILE, opt);
        if (mr) {
          const pulse = (Math.sin(t * 2.4) + 1) / 2;
          ell(ctx, mr.dx + mr.dw * 0.7, mr.dy + mr.dh * 0.4, 3.4 + pulse * 2, 3.4 + pulse * 2, 'rgba(126,224,208,' + (0.3 + pulse * 0.4).toFixed(3) + ')');
          ell(ctx, mr.dx + mr.dw * 0.7, mr.dy + mr.dh * 0.4, 1.8, 1.8, '#9ff0e2');
          break;
        }
        softShadow(ctx, x + TILE * 0.55, y + TILE * 0.92, TILE * 0.44, TILE * 0.2, 0.3);
        // корпус станка
        rect(ctx, x + TILE * 0.12, y + TILE * 0.38, TILE * 0.76, TILE * 0.48, '#3c4a52');
        rect(ctx, x + TILE * 0.12, y + TILE * 0.86, TILE * 0.76, D, '#2b363d');
        rect(ctx, x + TILE * 0.12, y + TILE * 0.38, TILE * 0.76, 3, '#5c6d76');
        // воронка с хламом
        rect(ctx, x + TILE * 0.18, y + TILE * 0.16, TILE * 0.5, TILE * 0.24, '#46565f');
        rect(ctx, x + TILE * 0.2, y + TILE * 0.16, TILE * 0.46, 3, '#6a7c86');
        for (let i = 0; i < 4; i++) {
          rect(ctx, x + TILE * (0.24 + i * 0.1), y + TILE * 0.21, 3, 3, '#8d959b');
        }
        // шестерня-перетиралка
        const ga = t * 3.2;
        ctx.save();
        ctx.translate(x + TILE * 0.34, y + TILE * 0.6);
        ctx.rotate(ga);
        ctx.fillStyle = '#8b969d';
        for (let i = 0; i < 8; i++) { ctx.rotate(0.7854); ctx.fillRect(-1.6, -6.4, 3.2, 4.2); }
        ctx.beginPath(); ctx.arc(0, 0, 4.4, 0, 6.2832); ctx.fill();
        ctx.fillStyle = '#4d585e';
        ctx.beginPath(); ctx.arc(0, 0, 1.8, 0, 6.2832); ctx.fill();
        ctx.restore();
        // выход электроники — мигает, когда переработка идёт
        const pulse = (Math.sin(t * 2.4) + 1) / 2;
        ell(ctx, x + TILE * 0.7, y + TILE * 0.52, 3.4, 3.4, 'rgba(126,224,208,' + (0.35 + pulse * 0.45) + ')');
        ell(ctx, x + TILE * 0.7, y + TILE * 0.52, 2, 2, '#9ff0e2');
        ctx.strokeStyle = 'rgba(126,224,208,0.45)'; ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x + TILE * 0.34, y + TILE * 0.6);
        ctx.lineTo(x + TILE * 0.62, y + TILE * 0.52);
        ctx.stroke();
        break;
      }
      case 'power_st': {
        /* ГФ11: пиксельный станок (tesla-coil) + мигающие индикаторы */
        const mp = machinePx(ctx, 'mPowerst', x, y, TILE, opt);
        if (mp) {
          const blink = (Math.sin(t * 3) + 1) / 2;
          ell(ctx, mp.dx + mp.dw * 0.3, mp.dy + mp.dh * 0.22, 2.6 + blink * 1.4, 2.6 + blink * 1.4, 'rgba(126,224,208,' + (0.4 + blink * 0.4).toFixed(3) + ')');
          ell(ctx, mp.dx + mp.dw * 0.5, mp.dy + mp.dh * 0.22, 2.2, 2.2, 'rgba(240,192,90,0.9)');
          ell(ctx, mp.dx + mp.dw * 0.7, mp.dy + mp.dh * 0.22, 2.2, 2.2, 'rgba(228,99,90,0.85)');
          break;
        }
        softShadow(ctx, x + TILE * 0.55, y + TILE * 0.92, TILE * 0.44, TILE * 0.2, 0.3);
        rect(ctx, x + TILE * 0.12, y + TILE * 0.3, TILE * 0.76, TILE * 0.56, '#2f4249');
        rect(ctx, x + TILE * 0.12, y + TILE * 0.86, TILE * 0.76, D, '#1f2d33');
        // щиток с индикаторами
        rect(ctx, x + TILE * 0.2, y + TILE * 0.38, TILE * 0.6, TILE * 0.34, '#15242b');
        const blink = (Math.sin(t * 3) + 1) / 2;
        ell(ctx, x + TILE * 0.3, y + TILE * 0.47, 2.4, 2.4, 'rgba(126,224,208,' + (0.5 + blink * 0.5) + ')');
        ell(ctx, x + TILE * 0.42, y + TILE * 0.47, 2.4, 2.4, 'rgba(240,192,90,0.9)');
        ell(ctx, x + TILE * 0.54, y + TILE * 0.47, 2.4, 2.4, 'rgba(228,99,90,0.85)');
        ctx.strokeStyle = 'rgba(126,224,208,0.55)'; ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x + TILE * 0.24, y + TILE * 0.62);
        ctx.lineTo(x + TILE * 0.36, y + TILE * 0.56);
        ctx.lineTo(x + TILE * 0.48, y + TILE * 0.66);
        ctx.lineTo(x + TILE * 0.72, y + TILE * 0.54);
        ctx.stroke();
        break;
      }
      case 'radio_st': {
        // рация: мачта с антенной, короб, мигающий светодиод
        softShadow(ctx, x + TILE * 0.55, y + TILE * 0.92, TILE * 0.44, TILE * 0.2, 0.3);
        box(ctx, x + TILE * 0.22, y + TILE * 0.72, TILE * 0.56, TILE * 0.28, 4, '#5e6a72', '#454f55', '#39423f');
        rect(ctx, x + TILE * 0.72, y + TILE * 0.2, 2.4, TILE * 0.64, '#8a9297');   // мачта
        ctx.strokeStyle = '#c9d3d6'; ctx.lineWidth = 1.2;                          // антенна
        ctx.beginPath(); ctx.moveTo(x + TILE * 0.75, y + TILE * 0.2); ctx.lineTo(x + TILE * 0.92, y + TILE * 0.05); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x + TILE * 0.75, y + TILE * 0.2); ctx.lineTo(x + TILE * 0.58, y + TILE * 0.08); ctx.stroke();
        ctx.strokeStyle = '#3a3f43';                                               // провод к коробу
        ctx.beginPath(); ctx.moveTo(x + TILE * 0.75, y + TILE * 0.56); ctx.lineTo(x + TILE * 0.5, y + TILE * 0.84); ctx.stroke();
        const led = (Math.sin(t * 4) + 1) / 2;
        ell(ctx, x + TILE * 0.5, y + TILE * 0.86, 1.8, 1.8, led > 0.5 ? '#ff5a4d' : '#8a4a44');
        break;
      }
      case 'trade_post': {   /* Э5: торговый пост — навес на столбах, флаг, прилавок-ящик */
        softShadow(ctx, x + TILE * 0.55, y + TILE * 0.94, TILE * 0.5, TILE * 0.2, 0.34);
        // прилавок-ящик (передняя часть, читается сбоку)
        box(ctx, x + TILE * 0.16, y + TILE * 0.72, TILE * 0.68, TILE * 0.26, 4, '#6b4f34', '#4f3a24', '#3a2a1a');
        rect(ctx, x + TILE * 0.2, y + TILE * 0.76, TILE * 0.6, 2.4, '#8a6a45');   // крышка ящика
        // навес на двух столбах
        rect(ctx, x + TILE * 0.14, y + TILE * 0.5, 2.6, TILE * 0.24, '#5a4632');
        rect(ctx, x + TILE * 0.82, y + TILE * 0.5, 2.6, TILE * 0.24, '#5a4632');
        ctx.fillStyle = '#7a5a3a';
        ctx.beginPath();
        ctx.moveTo(x + TILE * 0.1, y + TILE * 0.5);
        ctx.lineTo(x + TILE * 0.5, y + TILE * 0.28);
        ctx.lineTo(x + TILE * 0.9, y + TILE * 0.5);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#a8855a'; ctx.lineWidth = 1.1;   // полосатая крыша
        ctx.beginPath();
        ctx.moveTo(x + TILE * 0.32, y + TILE * 0.44); ctx.lineTo(x + TILE * 0.47, y + TILE * 0.34);
        ctx.moveTo(x + TILE * 0.68, y + TILE * 0.44); ctx.lineTo(x + TILE * 0.53, y + TILE * 0.34);
        ctx.stroke();
        // флаг с товаром
        rect(ctx, x + TILE * 0.78, y + TILE * 0.08, 2, TILE * 0.34, '#8a9297');
        ctx.fillStyle = '#e0635a';
        ctx.beginPath();
        ctx.moveTo(x + TILE * 0.79, y + TILE * 0.1);
        ctx.lineTo(x + TILE * 1.02, y + TILE * 0.18);
        ctx.lineTo(x + TILE * 0.79, y + TILE * 0.26);
        ctx.closePath(); ctx.fill();
        // товар на прилавке
        ell(ctx, x + TILE * 0.42, y + TILE * 0.66, 3.2, 3.2, '#f0c05a');
        break;
      }
      case 'spot_light': {   // V: прожектор — мачта, голова, линза
        softShadow(ctx, x + TILE * 0.5, y + TILE * 0.92, TILE * 0.32, TILE * 0.15, 0.3);
        ctx.fillStyle = '#2c3237';                       // основание
        ctx.fillRect(x + TILE * 0.3, y + TILE * 0.76, TILE * 0.4, TILE * 0.16);
        ctx.fillStyle = '#3a4148';                       // мачта
        ctx.fillRect(x + TILE * 0.44, y + TILE * 0.32, TILE * 0.12, TILE * 0.48);
        ctx.fillStyle = '#4a545c';                       // голова
        ctx.fillRect(x + TILE * 0.28, y + TILE * 0.12, TILE * 0.44, TILE * 0.26);
        const lens = 0.75 + 0.25 * Math.sin(t * 2.2 + 1.3);   // лёгкая пульсация линзы
        ctx.fillStyle = 'rgba(207,228,240,' + (0.6 + 0.35 * lens).toFixed(3) + ')';
        ctx.fillRect(x + TILE * 0.33, y + TILE * 0.16, TILE * 0.34, TILE * 0.18);
        break;
      }
      case 'wall_concrete': {   // V (долг R3): бетонная стена — плита, шов, трещины
        softShadow(ctx, x + TILE * 0.55, y + TILE * 0.95, TILE * 0.5, TILE * 0.28, 0.42);
        ctx.fillStyle = '#8d939a';
        ctx.fillRect(x + TILE * 0.06, y + TILE * 0.06, TILE * 0.88, TILE * 0.82);
        const cg = ctx.createLinearGradient(x, y, x + TILE, y + TILE);   // лёгкая градация
        cg.addColorStop(0, 'rgba(255,255,255,0.14)');
        cg.addColorStop(1, 'rgba(0,0,0,0.16)');
        ctx.fillStyle = cg;
        ctx.fillRect(x + TILE * 0.06, y + TILE * 0.06, TILE * 0.88, TILE * 0.82);
        ctx.fillStyle = '#6f767d';                       // передняя грань
        ctx.fillRect(x + TILE * 0.06, y + TILE * 0.88, TILE * 0.88, D);
        ctx.strokeStyle = 'rgba(40,46,52,0.5)'; ctx.lineWidth = 1.4;   // шов
        ctx.beginPath();
        ctx.moveTo(x + TILE * 0.06, y + TILE * 0.5);
        ctx.lineTo(x + TILE * 0.94, y + TILE * 0.5);
        ctx.stroke();
        const rc = o.rnd || Math.random;                 // трещины по seed
        ctx.strokeStyle = 'rgba(52,58,64,0.65)'; ctx.lineWidth = 1.2;
        for (let i = 0; i < 2; i++) {
          const cx0 = x + TILE * (0.18 + rc() * 0.6), cy0 = y + TILE * (0.2 + rc() * 0.5);
          ctx.beginPath();
          ctx.moveTo(cx0, cy0);
          ctx.lineTo(cx0 + (rc() - 0.5) * TILE * 0.3, cy0 + TILE * (0.1 + rc() * 0.22));
          ctx.stroke();
        }
        break;
      }
      case 'nuclear_gen': {   // V (долг R3): корпус, решётка радиатора, свечение изотопа
        softShadow(ctx, x + TILE * 0.55, y + TILE * 0.95, TILE * 0.52, TILE * 0.28, 0.42);
        ctx.fillStyle = '#5d6a5f';
        ctx.fillRect(x + TILE * 0.08, y + TILE * 0.1, TILE * 0.84, TILE * 0.72);
        ctx.fillStyle = '#4a554d';
        ctx.fillRect(x + TILE * 0.08, y + TILE * 0.88, TILE * 0.84, D);
        ctx.fillStyle = '#39423a';                       // решётка радиатора
        for (let i = 0; i < 4; i++) ctx.fillRect(x + TILE * 0.16, y + TILE * (0.2 + i * 0.16), TILE * 0.34, TILE * 0.08);
        const pulse = 0.6 + 0.4 * Math.sin(t * 3 + 2);   // изотопное окно пульсирует
        ctx.fillStyle = 'rgba(167,224,90,' + (0.55 + 0.4 * pulse).toFixed(3) + ')';
        ctx.fillRect(x + TILE * 0.62, y + TILE * 0.24, TILE * 0.2, TILE * 0.2);
        const ig = ctx.createRadialGradient(x + TILE * 0.72, y + TILE * 0.34, 0, x + TILE * 0.72, y + TILE * 0.34, TILE * 0.42);
        ig.addColorStop(0, 'rgba(167,224,90,' + (0.30 * pulse).toFixed(3) + ')');
        ig.addColorStop(1, 'rgba(167,224,90,0)');
        ctx.fillStyle = ig;
        ctx.beginPath(); ctx.arc(x + TILE * 0.72, y + TILE * 0.34, TILE * 0.42, 0, 6.2832); ctx.fill();
        break;
      }
      /* р1.23: блокиратор коллизии большой хижины — невидим (дефолт рисовал серую клетку) */
      case 'hut_part': {
        break;
      }
      default: {
        rect(ctx, x + 2, y + 2, TILE - 4, TILE - 4, '#8a8f94');
      }
    }
  }

  /* ==================== РЕСУРСНЫЕ ТОЧКИ И КАМНИ ==================== */
  /* ГРАФИКА (2026-12-15): кэш «живописной» ели — рисуется один раз, дальше drawImage.
     Рваные ярусы хвои с фактурой штрихов, контровой свет, кора — в сторону рисованных ассетов (референс «Чёрный Старатель»). */
  let treeCache = null;
  function buildTreeCache() {
    const mk = (hurt) => {
      const c = document.createElement('canvas'); c.width = 120; c.height = 146;
      const g = c.getContext('2d');
      const bx = 60, by = 144;
      let s = 12345;
      const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
      const dark   = hurt ? '#20371a' : '#243d1c';
      const mid    = hurt ? '#2c4a20' : '#33551f';
      const front  = hurt ? '#39602a' : '#3f662a';
      const light  = hurt ? '#456e2f' : '#4b7a30';
      const hi     = hurt ? '#4f7a36' : '#5a8c3a';
      // ствол с корой и корневым расширением
      g.fillStyle = '#3a2a1a';
      g.beginPath();
      g.moveTo(bx - 6, by); g.lineTo(bx - 3.4, by - 4); g.lineTo(bx - 2.6, by - 54); g.lineTo(bx + 2.6, by - 54);
      g.lineTo(bx + 3.4, by - 4); g.lineTo(bx + 6, by); g.closePath(); g.fill();
      g.fillStyle = '#4d3826'; g.fillRect(bx - 2.4, by - 52, 2.2, 48);
      g.strokeStyle = 'rgba(22,14,8,0.55)'; g.lineWidth = 1;
      for (let i = 0; i < 10; i++) {
        const yy = by - 6 - i * 4.6;
        g.beginPath(); g.moveTo(bx - 3 + rnd() * 2, yy); g.lineTo(bx + 3 - rnd() * 2, yy + rnd() * 3); g.stroke();
      }
      // ярусы хвои: снизу вверх, рваная кромка, 3 слоя глубины
      const TIERS = 5;
      for (let tier = 0; tier < TIERS; tier++) {
        const ty = by - 8 - tier * 26;            // низ яруса
        const tw = 46 - tier * 7.5;               // полуширина
        const th = 30 - tier * 2.2;               // высота яруса
        for (let layer = 0; layer < 3; layer++) {
          const depth = layer / 2;                 // 0 задний … 1 передний
          const dx = (depth - 0.5) * 6 * (tier % 2 ? -1 : 1);
          const col = layer === 0 ? dark : layer === 1 ? mid : front;
          g.fillStyle = col;
          g.beginPath();
          g.moveTo(bx - tw + dx, ty);
          // рваная нижняя кромка — зубцы-лапы
          const jags = 7 - tier;
          for (let j = 0; j <= jags; j++) {
            const jx = bx - tw + dx + (2 * tw * j) / jags;
            const jy = ty + (j % 2 ? 6 + rnd() * 5 : 1 + rnd() * 2) + depth * 3;
            g.lineTo(jx, jy);
          }
          g.lineTo(bx + tw * 0.24 + dx + rnd() * 3, ty - th);
          g.lineTo(bx - tw * 0.18 + dx - rnd() * 3, ty - th + 4);
          g.closePath(); g.fill();
          // фактура хвои — короткие штрихи по нижней кромке
          const n = 14 - tier;
          for (let i = 0; i < n; i++) {
            const px = bx - tw + dx + 4 + rnd() * (2 * tw - 8);
            const py = ty + 2 + rnd() * 6;
            g.strokeStyle = rnd() > 0.5 ? 'rgba(12,24,10,0.5)' : 'rgba(70,110,46,0.55)';
            g.lineWidth = 1.2;
            g.beginPath(); g.moveTo(px, py); g.lineTo(px + (rnd() - 0.5) * 4, py - 4 - rnd() * 4); g.stroke();
          }
        }
        // холодный контровой свет слева + тёплая подсветка справа (лунная сторона)
        g.strokeStyle = 'rgba(168,196,214,0.30)'; g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(bx - tw + 3, ty - 2); g.lineTo(bx - tw * 0.3, ty - th + 3); g.stroke();
        g.strokeStyle = 'rgba(216,190,120,0.22)';
        g.beginPath(); g.moveTo(bx + tw - 3, ty - 1); g.lineTo(bx + tw * 0.3, ty - th + 2); g.stroke();
        // тень под ярусом
        g.strokeStyle = 'rgba(10,20,8,0.4)'; g.lineWidth = 1.4;
        g.beginPath(); g.moveTo(bx - tw + 2, ty + 2); g.lineTo(bx + tw - 2, ty + 2); g.stroke();
      }
      // верхушка
      g.fillStyle = light;
      g.beginPath(); g.moveTo(bx - 6, by - 8 - 4 * 26 + 6); g.lineTo(bx + 6, by - 8 - 4 * 26 + 6); g.lineTo(bx, by - 8 - 4 * 26 - 14); g.closePath(); g.fill();
      g.fillStyle = hi;
      g.beginPath(); g.moveTo(bx - 3.4, by - 130); g.lineTo(bx + 3.4, by - 130); g.lineTo(bx, by - 142); g.closePath(); g.fill();
      // трава у корней
      for (let i = 0; i < 9; i++) {
        const gx = bx - 14 + i * 3.6 + rnd() * 2;
        g.strokeStyle = i % 2 ? 'rgba(94,140,66,0.9)' : 'rgba(60,96,40,0.9)';
        g.lineWidth = 1.3;
        g.beginPath(); g.moveTo(gx, by); g.quadraticCurveTo(gx + rnd() * 2 - 1, by - 4, gx + rnd() * 3 - 1.5, by - 7 - rnd() * 3); g.stroke();
      }
      return c;
    };
    return { ok: mk(false), hurt: mk(true) };
  }

  function drawPile(ctx, type, x, y, o) {
    const opt = o || {};
    const rnd = opt.rnd || Math.random;
    const hurt = opt.hurt || 0;          // 0..1 — насколько истощён ресурс
    if (opt.depleted) {                  // выработанная точка: скоро вырастет заново
      softShadow(ctx, x + 2, y + 3, 10, 4, 0.22);
      ell(ctx, x, y, 9, 3.6, 'rgba(48,42,32,0.45)');
      for (let i = 0; i < 3; i++) {
        const a = rnd() * 6.2832, rr = 4 + rnd() * 5;
        ell(ctx, x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.5, 1.6, 1.1, 'rgba(120,116,104,0.5)');
      }
      ctx.strokeStyle = 'rgba(126,224,129,0.30)'; ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.ellipse(x, y, 10, 4.4, 0, 0, 6.2832); ctx.stroke();
      ctx.setLineDash([]);
      return;
    }
    switch (type) {
      case 'tree': {
        /* ГФ2/ГФ8: пиксельные деревья. ГФ8: вместо ЦЕЛЫХ листов (несколько деревьев в ряд = «копипаст»)
           рисуем ОДНО дерево: ели/сухостои из trees.png (8 клеток 48×72) + одиночные moss/burned/broken.
           Выбор по seed (rnd), вариативность: вид, отражение, масштаб, сдвиг кроны. Фолбэк — «живописная ель». */
        const px = opt.px;
        /* р1.хх: выбор только из валидных (не сломанных) спрайтов — на 404-атласе не падаем */
        const sp = [];
        if (pxOk(px && px.trees)) {
          const nT = Math.max(1, Math.round(((px.trees.naturalWidth || px.trees.width) || 240) / 48));   // клеток в атласе
          for (let i = 0; i < nT; i++) sp.push({ k: 0, i, sc: 1.35 + (i % 4) * 0.07 });   // дерево из атласа
        }
        const singles = [
          [px && px.moss1, 0.95], [px && px.moss2, 1.15], [px && px.burned1, 0.9],
          [px && px.burned2, 1.0], [px && px.broken1, 1.4], [px && px.broken2, 1.4]
        ];
        for (const s of singles) if (pxOk(s[0])) sp.push({ k: 1, im: s[0], sc: s[1] });
        if (sp.length) {
          const chosen = sp[Math.floor(rnd() * sp.length) % sp.length];
          const sc = chosen.sc * (0.9 + rnd() * 0.4);
          const flip = rnd() > 0.5, wob = (rnd() - 0.5) * 7;
          const sw = opt.time ? windAt(x, y, opt.time) * 2.6 : 0;
          softShadow(ctx, x + 8, y + 8, 24, 9, 0.36);
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.translate(x + wob, y + 2);
          ctx.rotate(sw * 0.012);
          if (flip) ctx.scale(-1, 1);
          if (hurt > 0.55) ctx.globalAlpha = 0.9;
          if (chosen.k === 0) {
            const w = 48 * sc, h = 72 * sc;
            ctx.drawImage(px.trees, chosen.i * 48, 0, 48, 72, -w / 2, -h + 12, w, h);
          } else {
            const w = chosen.im.width * sc, h = chosen.im.height * sc;
            ctx.drawImage(chosen.im, -w / 2, -h + 12, w, h);
          }
          ctx.restore();
          break;
        }
        /* ГРАФИКА (2026-12-15): рисованная «живописная» ель — многослойные рваные ярусы
           хвои с текстурой штрихами, холодный контровой свет, кора. Рисуется один раз
           в оффскрин-канвас (2 варианта: здоровая/истощённая), дальше drawImage — дёшево. */
        if (!treeCache) treeCache = buildTreeCache();
        const sw = opt.time ? windAt(x, y, opt.time) * 2.6 : 0;
        softShadow(ctx, x + 8, y + 8, 24, 9, 0.36);
        const hurtCache = hurt > 0.55 ? treeCache.hurt : treeCache.ok;
        const s = 1.08;
        ctx.save();
        ctx.translate(x, y + 2);
        ctx.rotate(sw * 0.012);
        if (hurt > 0.55) { ctx.globalAlpha = 0.92; }
        ctx.drawImage(hurtCache, -60 * s, -146 * s, 120 * s, 146 * s);
        ctx.restore();
        break;
      }
      case 'bush': {
        /* ГФ2: пиксельный куст (Vegetation) + ягоды точками. Фолбэк — процедурный. */
        const px = opt.px;
        if (pxOk(px && px.veg)) {
          const sw = opt.time ? windAt(x, y, opt.time) * 1.5 : 0;
          softShadow(ctx, x + 4, y + 5, 14, 6, 0.3);
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          const w = 48 * 1.25, h = 32 * 1.25;
          ctx.drawImage(px.veg, 192, 160, 48, 32, x - w / 2 + sw * 0.5, y - h + 9, w, h);
          ctx.restore();
          const berry = hurt > 0.5 ? '#c96a6a' : '#c94f6a';
          ell(ctx, x + 5 + sw * 0.5, y - 7, 2, 2, berry);
          ell(ctx, x - 6 + sw * 0.5, y - 4, 2, 2, berry);
          ell(ctx, x + 1 + sw * 0.5, y - 10, 1.8, 1.8, berry);
          break;
        }
        const sw = opt.time ? windAt(x, y, opt.time) * 1.5 : 0;
        softShadow(ctx, x + 4, y + 5, 14, 6, 0.3);
        // тёмная подушка-тень (объём снизу)
        ell(ctx, x + sw * 0.4, y + 1, 15, 10, '#2f5220');
        ell(ctx, x + sw * 0.5, y - 1, 14, 11, '#41722a');
        ell(ctx, x - 6 + sw * 0.9, y - 5, 9, 8, '#6ea83a');
        ell(ctx, x + 6 + sw * 0.9, y - 4, 8, 7, '#63a033');
        ell(ctx, x - 2 + sw * 1.4, y - 9, 6, 5, '#7fbb45');
        // листики-капли поверх (фактура)
        ctx.strokeStyle = 'rgba(28,52,20,0.4)'; ctx.lineWidth = 1;
        for (let i = 0; i < 4; i++) {
          const lx = x - 8 + i * 5 + sw, ly = y - 3 - (i % 2) * 4;
          ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx + 1.5, ly - 3.5); ctx.stroke();
        }
        ell(ctx, x - 4 + sw * 1.4, y - 11, 2.6, 1.8, 'rgba(190,232,142,0.35)');
        const berry = hurt > 0.5 ? '#c96a6a' : '#c94f6a';
        ell(ctx, x + 4 + sw * 0.9, y - 6, 2, 2, berry);
        ell(ctx, x - 5 + sw * 0.9, y - 2, 2, 2, berry);
        ell(ctx, x + 1 + sw * 1.4, y - 10, 1.8, 1.8, berry);
        ell(ctx, x + 4.6 + sw * 0.9, y - 6.6, 0.7, 0.7, 'rgba(255,220,220,0.7)');
        break;
      }
      case 'crate': {
        softShadow(ctx, x + 5, y + 6, 15, 7, 0.32);
        /* ГФ8.15: пиксельный ящик (crate.png), фолбэк — процедурный */
        if (pxOk(opt.px && opt.px.crate)) {
          ctx.save(); ctx.imageSmoothingEnabled = false;
          ctx.drawImage(opt.px.crate, x - 14, y - 13, 28, 26);
          ctx.restore();
          break;
        }
        rect(ctx, x - 13, y - 12, 26, 24, '#2f6a76');
        rect(ctx, x - 13, y - 12, 26, 5, shade('#2f6a76', 0.14));
        rect(ctx, x - 13, y + 6, 26, 6, shade('#2f6a76', -0.24));
        ctx.strokeStyle = '#7ee0d0'; ctx.lineWidth = 1.8;
        ctx.strokeRect(x - 12, y - 11, 24, 22);
        ctx.beginPath(); ctx.moveTo(x - 11, y - 10); ctx.lineTo(x + 11, y + 10); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x + 11, y - 10); ctx.lineTo(x - 11, y + 10); ctx.stroke();
        rect(ctx, x - 6, y - 3, 12, 6, '#0e2830');
        ell(ctx, x, y, 2.2, 2.2, '#7ee0d0');
        break;
      }
      case 'medbox': {   /* ГФ8.15: пиксельная аптечка (medbox.png) */
        softShadow(ctx, x + 5, y + 6, 15, 7, 0.32);
        if (pxOk(opt.px && opt.px.medbox)) {
          ctx.save(); ctx.imageSmoothingEnabled = false;
          ctx.drawImage(opt.px.medbox, x - 14, y - 12, 28, 22);
          ctx.restore();
          break;
        }
        rect(ctx, x - 13, y - 11, 26, 21, '#dfe2d8');
        rect(ctx, x - 13, y - 11, 26, 4, '#c9cdc2');
        rect(ctx, x - 2, y - 6, 4, 11, '#c14a46'); rect(ctx, x - 6, y - 2, 12, 4, '#c14a46');
        break;
      }
      case 'wreckPile': {   /* ГФ8.15: пиксельный хлам остова (wreckPile.png); без спрайта — rubble-фолбэк */
        softShadow(ctx, x + 5, y + 6, 16, 7, 0.32);
        if (pxOk(opt.px && opt.px.wreckPile)) {
          ctx.save(); ctx.imageSmoothingEnabled = false;
          ctx.drawImage(opt.px.wreckPile, x - 22, y - 15, 44, 30);
          ctx.restore();
          break;
        }
      }
      default: {                          // rubble — куча обломков
        softShadow(ctx, x + 3, y + 4, 16, 7, 0.3);
        /* ГФ8.15: пиксельный лом (rubble.png), фолбэк — процедурный */
        if (pxOk(opt.px && opt.px.rubble)) {
          ctx.save(); ctx.imageSmoothingEnabled = false;
          ctx.drawImage(opt.px.rubble, x - 20, y - 13, 40, 26);
          ctx.restore();
          break;
        }
        const cols = ['#5f646c', '#6d7379', '#4b5056', '#7a8087'];
        for (let i = 0; i < 6; i++) {
          const a = rnd() * 6.2832, rr = rnd() * 11;
          const bx = x + Math.cos(a) * rr, by = y + Math.sin(a) * rr * 0.62;
          const bw = 5 + rnd() * 6, bh = 4 + rnd() * 5;
          rect(ctx, bx - bw / 2, by - bh / 2, bw, bh, cols[(rnd() * cols.length) | 0]);
          rect(ctx, bx - bw / 2, by - bh / 2, bw, 1.6, 'rgba(220,228,232,0.26)');
        }
        ctx.strokeStyle = '#7a6a55'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(x - 6, y + 2); ctx.lineTo(x + 4, y - 8); ctx.stroke();
        break;
      }
    }
  }

  function drawRock(ctx, x, y, r, o) {
    const opt = o || {};
    /* ГФ8.16: одиночные валуны (CraftPix rocks no_shadow, тень выпечена) — детерминированный выбор.
       Старый кроп px.rocks — фолбэк, затем процедурный. */
    const boulders = [opt.px && opt.px.rock1, opt.px && opt.px.rock2, opt.px && opt.px.rock3, opt.px && opt.px.rock4, opt.px && opt.px.rock5].filter(pxOk);   /* ГФ11: 5 валунов */
    if (boulders.length) {
      const im = boulders[Math.abs(Math.round(x * 0.13 + y * 0.29)) % boulders.length];
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      const w = 64 * 0.72, h = 64 * 0.72;
      ctx.drawImage(im, x - w / 2, y - h * 0.72, w, h);
      ctx.restore();
      return;
    }
    const px = opt.px;
    if (pxOk(px && px.rocks)) {
      softShadow(ctx, x + 3, y + 5, r * 1.05, r * 0.45, 0.32);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      const w = 96 * 0.42, h = 48 * 0.42;
      ctx.drawImage(px.rocks, 96, 16, 96, 48, x - w / 2, y - h * 0.62, w, h);
      ctx.restore();
      return;
    }
    softShadow(ctx, x + 3, y + 5, r * 1.05, r * 0.45, 0.32);
    ctx.fillStyle = '#464b51';
    ctx.beginPath(); ctx.ellipse(x, y + 1, r, r * 0.82, 0, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#6d7379';
    ctx.beginPath(); ctx.ellipse(x - r * 0.12, y - r * 0.16, r * 0.78, r * 0.62, 0, 0, 6.2832); ctx.fill();
    ctx.fillStyle = 'rgba(206,215,220,0.32)';
    ctx.beginPath(); ctx.ellipse(x - r * 0.3, y - r * 0.32, r * 0.33, r * 0.19, -0.4, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = 'rgba(28,32,36,0.45)'; ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.12, y - r * 0.52);
    ctx.lineTo(x + r * 0.2, y - r * 0.1);
    ctx.lineTo(x + r * 0.04, y + r * 0.36);
    ctx.stroke();
    ctx.fillStyle = 'rgba(120,170,120,0.22)';
    ctx.beginPath(); ctx.ellipse(x + r * 0.35, y + r * 0.2, r * 0.28, r * 0.14, 0.2, 0, 6.2832); ctx.fill();
  }

  /* ==================== ЗАПИСКА (сюжетная находка) ==================== */
  function drawNote(ctx, x, y, o) {
    const opt = o || {};
    const t = opt.time || 0;
    const bob = Math.sin(t * 1.6 + x * 0.05) * 1.6;
    const rot = Math.sin(t * 0.7 + y * 0.03) * 0.13;
    ctx.save();
    ctx.translate(x, y + bob);
    // тёплое свечение — подсказка «записка рядом»
    if (opt.glow) {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 36);
      g.addColorStop(0, 'rgba(244,224,158,0.30)');
      g.addColorStop(0.6, 'rgba(244,224,158,0.10)');
      g.addColorStop(1, 'rgba(244,224,158,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, 36, 0, 6.2832); ctx.fill();
    }
    softShadow(ctx, 1, 6, 12, 5, 0.3);
    ctx.rotate(rot);
    // лист
    rect(ctx, -10, -13, 20, 26, '#d8d1ba');
    rect(ctx, -10, -13, 20, 3, '#efe7d2');
    ctx.strokeStyle = 'rgba(58,50,38,0.5)'; ctx.lineWidth = 1;
    ctx.strokeRect(-10, -13, 20, 26);
    // загнутый уголок
    ctx.fillStyle = '#b9b096';
    ctx.beginPath();
    ctx.moveTo(10, -13); ctx.lineTo(10, -6); ctx.lineTo(3, -13); ctx.closePath();
    ctx.fill();
    // строчки текста
    ctx.strokeStyle = 'rgba(72,62,46,0.45)'; ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      const ly = -5 + i * 4.4;
      const w = 13 - (i % 2) * 5;
      ctx.beginPath(); ctx.moveTo(-7, ly); ctx.lineTo(-7 + w, ly); ctx.stroke();
    }
    ctx.restore();
  }

  /* ==================== ТРАНСПОРТ ==================== */
  function drawBike(ctx, x, y, o) {
    const opt = o || {};
    softShadow(ctx, x + 3, y + 7, 18, 7, 0.32);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(opt.face || 0);
    // колёса
    ell(ctx, -11, 0, 6, 6, '#14181c');
    ell(ctx, 11, 0, 6, 6, '#14181c');
    ell(ctx, -11, 0, 2.3, 2.3, '#5a646c');
    ell(ctx, 11, 0, 2.3, 2.3, '#5a646c');
    // рама
    ctx.strokeStyle = '#2f6a76'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(-10, -2); ctx.lineTo(0, -5); ctx.lineTo(8, -2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-10, 2); ctx.lineTo(0, 5); ctx.lineTo(8, 2); ctx.stroke();
    // бак и сиденье
    rect(ctx, -6, -6.5, 12, 7, '#39424a');
    rect(ctx, -5, -6, 10, 2, '#4e5a63');
    rect(ctx, -10, -6.5, 7, 4, '#20262b');
    // руль и фара
    ctx.strokeStyle = '#5a646c'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(7, -6); ctx.lineTo(13, -8.5); ctx.stroke();
    ell(ctx, 13.5, -7.5, 3, 2.4, '#ffe9a8');
    ctx.restore();
  }

  /* ==================== ПЕРСОНАЖИ ==================== */
  /* Человек: анатомия должна читаться даже в 32 px — голова, шея, плечи,
     руки с кистями, ноги, ботинки, ремень. Взгляд задаёт поворот головы. */
  function drawHuman(ctx, x, y, o) {
    // o: {t, phase, face, colors:{skin,jacket,pants,hair}, weapon, armor, scale, dead}
    const s = o.scale || 1;
    const c = o.colors;
    const bob = Math.sin(o.phase * 2) * 1.1 * s;
    const step = Math.sin(o.phase) * 3.4 * s;
    const fx = Math.cos(o.face), fy = Math.sin(o.face);
    const px = -fy, py = fx;                  // перпендикуляр направлению взгляда
    const skin = c.skin, jacket = c.jacket, pants = c.pants, hair = c.hair;

    softShadow(ctx, x + 2 * s, y + 2 * s, 11 * s, 5 * s, 0.36);

    /* --- ноги: дальняя темнее, ботинки отдельно --- */
    const legTop = y - 10.5 * s, legBot = y - 1.8 * s;
    rect(ctx, x - 5.4 * s + step, legTop, 4.2 * s, legBot - legTop, shade(pants, -0.18));
    rect(ctx, x + 1.2 * s - step, legTop, 4.2 * s, legBot - legTop, pants);
    /* р1.40: тень под коленом — нога объёмная, а не палка */
    rect(ctx, x - 5.4 * s + step, legTop + 4.4 * s, 4.2 * s, 1.8 * s, 'rgba(0,0,0,0.16)');
    rect(ctx, x + 1.2 * s - step, legTop + 4.4 * s, 4.2 * s, 1.8 * s, 'rgba(0,0,0,0.16)');
    const boot = shade(pants, -0.52);
    rect(ctx, x - 5.9 * s + step, legBot - 2.6 * s, 5.2 * s, 2.8 * s, boot);
    rect(ctx, x + 0.9 * s - step, legBot - 2.6 * s, 5.2 * s, 2.8 * s, shade(boot, 0.14));

    /* --- дальняя рука (за корпусом, чуть сзади) --- */
    const sh = { x: x, y: y - 19.5 * s + bob };           // плечо
    /* ракурсы: вбок / на игрока / вверх (спиной) */
    const down = fy > 0.35;
    const away = fy < -0.35;             // смотрит вверх — видно затылок
    ctx.save();
    ctx.translate(sh.x, sh.y);
    ctx.rotate(o.face + Math.PI * 0.86);
    rect(ctx, 1.6 * s, -1.9 * s, 6.4 * s, 3.8 * s, shade(jacket, -0.26));
    ell(ctx, 8.2 * s, 0, 1.8 * s, 1.8 * s, shade(skin, -0.18));
    ctx.restore();

    /* --- корпус: плечи шире талии --- */
    const tTop = y - 23.5 * s + bob, tBot = y - 9.5 * s + bob;
    const g = ctx.createLinearGradient(x - 8 * s, tTop, x + 8 * s, tBot);
    g.addColorStop(0, shade(jacket, 0.18));
    g.addColorStop(1, shade(jacket, -0.2));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - 7.4 * s, tTop + 3.4 * s);
    ctx.quadraticCurveTo(x - 8.4 * s, tTop - 0.4 * s, x - 4.4 * s, tTop - 1.5 * s);
    ctx.lineTo(x + 4.4 * s, tTop - 1.5 * s);
    ctx.quadraticCurveTo(x + 8.4 * s, tTop - 0.4 * s, x + 7.4 * s, tTop + 3.4 * s);
    ctx.quadraticCurveTo(x + 6.4 * s, tBot, x + 3.6 * s, tBot);
    ctx.lineTo(x - 3.6 * s, tBot);
    ctx.quadraticCurveTo(x - 6.4 * s, tBot, x - 7.4 * s, tTop + 3.4 * s);
    ctx.closePath();
    ctx.fill();
    // р1.25: тёмная обводка силуэта — человек читается на любой земле
    ctx.strokeStyle = shade(jacket, -0.5); ctx.lineWidth = 1.1 * s;
    ctx.stroke();
    // р1.40: рим-свет на плечах + вертикальные складки куртки (объём ткани)
    ctx.strokeStyle = 'rgba(255,235,190,0.22)'; ctx.lineWidth = 1 * s;
    ctx.beginPath(); ctx.moveTo(x - 5.5 * s, tTop - 0.6 * s); ctx.quadraticCurveTo(x, tTop - 2 * s, x + 5.5 * s, tTop - 0.6 * s); ctx.stroke();
    ctx.strokeStyle = shade(jacket, -0.3); ctx.lineWidth = 0.8 * s;
    ctx.beginPath(); ctx.moveTo(x - 3.4 * s, tTop + 5 * s); ctx.lineTo(x - 4.2 * s, tBot - 2 * s); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 3.4 * s, tTop + 5 * s); ctx.lineTo(x + 4.2 * s, tBot - 2 * s); ctx.stroke();
    // воротник
    ctx.fillStyle = shade(jacket, -0.34);
    ctx.beginPath();
    ctx.moveTo(x - 2.8 * s, tTop - 1.3 * s);
    ctx.lineTo(x, tTop + 3.4 * s);
    ctx.lineTo(x + 2.8 * s, tTop - 1.3 * s);
    ctx.closePath();
    ctx.fill();
    // молния и нагрудный карман
    ctx.strokeStyle = shade(jacket, -0.3); ctx.lineWidth = 1 * s;
    ctx.beginPath(); ctx.moveTo(x, tTop + 3.4 * s); ctx.lineTo(x, tBot - 1.6 * s); ctx.stroke();
    rect(ctx, x + 2.2 * s, tTop + 4.6 * s, 3.2 * s, 2.8 * s, shade(jacket, -0.12));
    // ремень (уже бёдер, не шире)
    rect(ctx, x - 5.4 * s, tBot - 2.2 * s, 10.8 * s, 2.2 * s, shade(pants, -0.28));
    // броня поверх куртки — мягкий нагрудник, а не яркая обводка
    if (o.armor) {
      const plate = o.armor === 'iron' ? '#8e9aa4' : '#a08a5c';
      ctx.fillStyle = plate;
      roundRect(ctx, x - 6.2 * s, tTop + 2.8 * s, 12.4 * s, 8.6 * s, 3 * s);
      ctx.fill();
      ctx.fillStyle = shade(plate, 0.22);
      roundRect(ctx, x - 5.8 * s, tTop + 3.2 * s, 11.6 * s, 2.4 * s, 1.2 * s);
      ctx.fill();
      ctx.strokeStyle = shade(plate, -0.34); ctx.lineWidth = 1.4 * s;
      ctx.beginPath();
      ctx.moveTo(x - 6.2 * s, tTop + 2.8 * s); ctx.lineTo(x - 6.2 * s, tTop + 11.4 * s);
      ctx.moveTo(x + 6.2 * s, tTop + 2.8 * s); ctx.lineTo(x + 6.2 * s, tTop + 11.4 * s);
      ctx.stroke();
    }
    /* --- голова: затылок + лицо --- */
    const hx = x + fx * 1.4 * s, hy = y - 27.5 * s + bob;
    rect(ctx, hx - 2 * s, hy + 2.8 * s, 4 * s, 3.6 * s, shade(skin, -0.2));   // шея

    /* --- каска: купол рисуем ДО лица, иначе он закрывает глаза --- */
    if (o.cap) {
      ctx.fillStyle = '#d8a83c';
      ctx.beginPath();
      ctx.arc(hx - fx * 1.1 * s, hy - fy * 1.1 * s, 6.4 * s, 0, 6.2832);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.24)';
      ctx.beginPath();
      ctx.arc(hx - fx * 2 * s, hy - fy * 2 * s - 1.8 * s, 2.5 * s, 0, 6.2832);
      ctx.fill();
    } else {
      // волосы (затылок)
      ctx.fillStyle = hair;
      ctx.beginPath();
      ctx.arc(hx - fx * 1.5 * s, hy - fy * 1 * s, away ? 6.2 * s : 5.9 * s, 0, 6.2832);
      ctx.fill();
    }
    if (!away) {
      // лицо
      ctx.fillStyle = skin;
      ctx.beginPath();
      ctx.arc(hx + fx * 1.5 * s, hy + fy * 1.5 * s, 5.1 * s, 0, 6.2832);
      ctx.fill();
      /* р1.40: тень от бровей — лицо объёмное */
      ctx.fillStyle = 'rgba(0,0,0,0.14)';
      ctx.fillRect(hx - 4.4 * s, hy - 2.4 * s + fy * 1.2 * s, 8.8 * s, 1.5 * s);
      // чёлка
      if (!o.cap) {
        ctx.fillStyle = hair;
        ctx.beginPath();
        ctx.arc(hx + fx * 0.4 * s, hy + fy * 0.4 * s - 1.4 * s, 5.0 * s, Math.PI * 1.06, Math.PI * 2.02);
        ctx.fill();
      }
      // глаза — перпендикулярно направлению взгляда
      const ex = hx + fx * 2.9 * s, ey = hy + fy * 2.0 * s + 0.4 * s;
      const bx = px * 2.1 * s, by = py * 2.1 * s;
      ctx.save();
      ctx.strokeStyle = shade(hair, -0.25); ctx.lineWidth = 1.1 * s; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex + bx + fx * 0.5 * s, ey + by + fy * 0.5 * s - 1.5 * s);
      ctx.lineTo(ex + bx * 0.45 + fx * 0.5 * s, ey + by * 0.45 + fy * 0.5 * s - 1.7 * s);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ex - bx + fx * 0.5 * s, ey - by + fy * 0.5 * s - 1.5 * s);
      ctx.lineTo(ex - bx * 0.45 + fx * 0.5 * s, ey - by * 0.45 + fy * 0.5 * s - 1.7 * s);
      ctx.stroke();
      ctx.restore();
      ell(ctx, ex + bx, ey + by, 1.15 * s, 1.3 * s, '#232830');
      ell(ctx, ex - bx, ey - by, 1.15 * s, 1.3 * s, '#232830');
      ell(ctx, ex + bx + 0.35 * s, ey + by - 0.35 * s, 0.42 * s, 0.42 * s, 'rgba(255,255,255,0.85)');
      ell(ctx, ex - bx + 0.35 * s, ey - by - 0.35 * s, 0.42 * s, 0.42 * s, 'rgba(255,255,255,0.85)');
    }
    if (o.cap) {
      // козырёк каски — поперёк лба, лицо открыто
      ctx.fillStyle = '#b98a2c';
      ctx.beginPath();
      ctx.ellipse(hx + fx * 0.6 * s, hy + fy * 0.6 * s - 3.4 * s, 4.4 * s, 1.5 * s, o.face, 0, 6.2832);
      ctx.fill();
    }

    /* --- ближняя рука + оружие ---
       Три ракурса: смотрит вбок — оружие в сторону взгляда;
       смотрит на игрока — оружие «на изготовку» через грудь;
       смотрит вверх — винтовка за спиной, дуло торчит из-за плеча. */
    if (away) {
      // винтовка за спиной: диагональ через плечо, дуло — за силуэтом
      ctx.save();
      ctx.translate(sh.x + 0.5 * s, sh.y + 2.5 * s);
      ctx.rotate(-0.62);
      if (o.weapon === 'gun') {
        rect(ctx, 3 * s, -1.7 * s, 11 * s, 3.4 * s, '#2b3136');
        rect(ctx, 11 * s, -0.9 * s, 3 * s, 1.8 * s, '#59636b');
      } else if (o.weapon === 'sword') {
        rect(ctx, 2 * s, -1.3 * s, 12 * s, 2.6 * s, '#c8cdd2');
        rect(ctx, 0.4 * s, -2.6 * s, 2.4 * s, 5.2 * s, '#7d5a33');
      }
      ctx.restore();
    } else if (down) {
      // оружие поперёк груди, руки на оружии
      ctx.save();
      ctx.translate(sh.x, sh.y + 1.5 * s);
      ctx.rotate(-0.62);
      if (o.weapon === 'gun') {
        rect(ctx, -5.5 * s, -1.9 * s, 15 * s, 3.8 * s, '#2b3136');
        rect(ctx, 5 * s, -1 * s, 4 * s, 2 * s, '#59636b');
        rect(ctx, -7.5 * s, -1.4 * s, 3 * s, 2.8 * s, '#3a4148');
      } else if (o.weapon === 'sword') {
        rect(ctx, -3 * s, -1.5 * s, 16 * s, 3 * s, '#c8cdd2');
        rect(ctx, -5.4 * s, -3 * s, 2.6 * s, 6 * s, '#7d5a33');
      }
      // кисти на оружии
      ell(ctx, -1.5 * s, -2.6 * s, 1.9 * s, 1.9 * s, skin);
      ell(ctx, 4.5 * s, 2.4 * s, 1.9 * s, 1.9 * s, skin);
      ctx.restore();
    } else {
      ctx.save();
      ctx.translate(sh.x, sh.y);
      ctx.rotate(o.face);
      rect(ctx, 3.2 * s, -2.2 * s, 7 * s, 4.4 * s, shade(jacket, -0.1));
      ell(ctx, 10.6 * s, 0, 2.1 * s, 2.1 * s, skin);
      if (o.weapon === 'gun') {
        rect(ctx, 9 * s, -2 * s, 11 * s, 4 * s, '#2b3136');
        rect(ctx, 12 * s, -1 * s, 3 * s, 2 * s, '#59636b');
        rect(ctx, 9.5 * s, 1.4 * s, 3 * s, 3 * s, '#3a4148');
      } else if (o.weapon === 'sword') {
        rect(ctx, 8 * s, -1.6 * s, 13 * s, 3.2 * s, '#c8cdd2');
        rect(ctx, 6.4 * s, -3.2 * s, 2.6 * s, 6.4 * s, '#7d5a33');
      }
      ctx.restore();
    }
  }

  function drawZombie(ctx, type, x, y, o) {
    const t = o.time || 0;
    const phase = o.phase || 0;
    const flash = o.flash > 0;
    const dead = o.dead || 0;                 // V: 0..1 поза трупа
    const squash = o.squash ? 0.08 : 0;       // V: сплющивание при попадании
    const lunge = o.lunge || 0;               // V: выпад 0..1
    const P = {
      walker: { skin: '#6f9a5f', jacket: '#4d5a45', pants: '#3a4438', hair: '#39422f', scale: 1 },
      runner: { skin: '#93a84a', jacket: '#6a6a3c', pants: '#40452c', hair: '#4a4a2a', scale: 0.95 },
      brute: { skin: '#7d5a8a', jacket: '#4a3a55', pants: '#3a2f42', hair: '#2f2434', scale: 1.35 },
      spitter: { skin: '#a08a3a', jacket: '#6b5c28', pants: '#4a4222', hair: '#3c3418', scale: 1.05 },
      tank: { skin: '#6b6b8a', jacket: '#3f4a52', pants: '#333a40', hair: '#262b30', scale: 1.45 },
      raider: { skin: '#c09a78', jacket: '#8a3f36', pants: '#3c3a42', hair: '#5a2a26', scale: 1.05 }
    }[type] || { skin: '#6f9a5f', jacket: '#4d5a45', pants: '#3a4438', hair: '#39422f', scale: 1 };

    const s = P.scale;
    const bob = dead ? 0 : Math.sin(t * 6) * 1.3 * s;
    const swing = dead ? 0 : Math.sin(t * 6 + (type === 'runner' ? 1.6 : 0)) * 3.6 * s;
    const lean = (type === 'runner' ? 0.22 : type === 'brute' ? -0.08 : 0.1) + lunge * 0.38;   // V: выпад наклоняет вперёд

    /* ГФ8.14: пиксельные заражённые/рейдеры — листы формата героя (кроп тела как у героя, S=2×scale).
       ГФ10: walker/runner имеют по 2 доп. облика (hue-shift листы zWalker2/3, zRunner2/3) —
       вариант выбирается на спавне (z.v), детерминирован до конца жизни зомби.
       Эффекты сохранены: наклон/выпад поворотом, squash трансформом, flash красным оверлеем, труп крутит вызывающий. */
    const ZVAR = { walker: ['zWalker', 'zWalker2', 'zWalker3'], runner: ['zRunner', 'zRunner2', 'zRunner3'] };
    const zvNames = ZVAR[type];
    const zsheet = zvNames ? (o.px && o.px[zvNames[(o.variant || 0) % zvNames.length]])
      : (o.px && ({ brute: o.px.zBrute, spitter: o.px.zSpitter, tank: o.px.zTank, raider: o.px.zRaider })[type]);
    if (pxOk(zsheet)) {
      const face = o.face || 0;
      const sn = Math.sin(face), cs = Math.cos(face);
      const row = Math.abs(sn) >= Math.abs(cs) ? (sn > 0 ? 0 : 3) : (cs > 0 ? 2 : 1);
      const fr = dead ? 0 : Math.floor(t * 7 + phase) % 6;
      const S = 2;                                       // ГФ8.15: ВСЕ заражённые — размер героя (huge-масштабы убраны)
      const lgx = cs * lunge * 7, lgy = sn * lunge * 7;
      if (!dead) softShadow(ctx, x + 2 * s, y + 3 * s, 11 * s, 5 * s, 0.34);
      ctx.save();
      if (squash) { const mx = x + Math.cos(o.hitDir || 0) * 2, my = y + Math.sin(o.hitDir || 0) * 2; ctx.translate(mx, my); ctx.scale(1.08, 0.92); ctx.translate(-mx, -my); }
      ctx.translate(x + lgx, y + lgy);
      ctx.rotate(lean * 0.4 + lunge * 0.18);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(zsheet, fr * 64 + 24, row * 64 + 20, 16, 26, -8 * S, -26 * S + 6, 16 * S, 26 * S);
      ctx.restore();
      if (flash) { ctx.globalAlpha = 0.4; ell(ctx, x + lgx, y + lgy - 24 * S, 13 * S, 16 * S, '#ff5240'); ctx.globalAlpha = 1; }
      if (!dead && o.hp != null && o.hp < 1) {
        const w = 22 * s, by = y - 26 * S;
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(x - w / 2, by, w, 4 * s);
        ctx.fillStyle = o.hpColor || '#d9534f';
        ctx.fillRect(x - w / 2 + 0.5, by + 0.5, Math.max(0, (w - 1) * o.hp), 3 * s);
      }
      return;
    }

    if (!dead) softShadow(ctx, x + 2 * s, y + 3 * s, 11 * s, 5 * s, 0.34);
    if (squash) {   // V: сплющивание вокруг ног + микросдвиг от направления удара
      // save строго внутри if: раньше save был безусловным, а restore — только при squash,
      // каждый кадр с живым зомби утекал state и ломал матрицу миникарты/HUD
      ctx.save();
      const mx = x + Math.cos(o.hitDir || 0) * 2, my = y + Math.sin(o.hitDir || 0) * 2;
      ctx.translate(mx, my); ctx.scale(1.08, 0.92); ctx.translate(-mx, -my);
    }
    // ноги
    rect(ctx, x - 6 * s + swing, y - 7 * s, 4.6 * s, 8 * s, P.pants);
    rect(ctx, x + 1.4 * s - swing, y - 7 * s, 4.6 * s, 8 * s, shade(P.pants, -0.12));
    // туловище — наклонено вперёд
    ctx.save();
    ctx.translate(x, y - 7 * s);
    ctx.rotate(lean);
    const g = ctx.createLinearGradient(-8 * s, -14 * s, 8 * s, 0);
    g.addColorStop(0, shade(P.jacket, 0.16));
    g.addColorStop(1, shade(P.jacket, -0.18));
    ctx.fillStyle = flash ? '#ff5240' : g;
    roundRect(ctx, -8 * s, -14 * s, 16 * s, 14 * s, 4 * s);
    ctx.fill();
    // рваная одежда
    if (!flash) {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      for (let i = 0; i < 3; i++) ctx.fillRect(-6 * s + i * 5 * s, -3 * s, 2.6 * s, 4 * s);
      /* р1.40: раны и гниль — заражённый выглядит больным */
      ell(ctx, -3 * s, -9 * s, 2.4 * s, 1.6 * s, 'rgba(120,30,30,0.55)');
      ell(ctx, 4.5 * s, -4 * s, 1.8 * s, 1.3 * s, 'rgba(90,20,20,0.5)');
      ell(ctx, -5 * s, 2 * s, 1.4 * s, 1.1 * s, 'rgba(60,60,30,0.5)');
      /* р1.40: рим-свет на горбе */
      ctx.strokeStyle = 'rgba(190,230,150,0.25)'; ctx.lineWidth = 1 * s;
      ctx.beginPath(); ctx.moveTo(-6 * s, -12.5 * s); ctx.quadraticCurveTo(0, -14.5 * s, 6 * s, -12.5 * s); ctx.stroke();
    }
    // вытянутые руки
    ctx.strokeStyle = flash ? '#ff5240' : P.skin;
    ctx.lineWidth = 3.4 * s;
    ctx.lineCap = 'round';
    const arm = Math.sin(t * 6 + 1) * 2.4 * s;
    ctx.beginPath();
    ctx.moveTo(-5 * s, -11 * s); ctx.lineTo(-12 * s, -6 * s + arm);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(5 * s, -11 * s); ctx.lineTo(13 * s, -7 * s - arm);
    ctx.stroke();
    ctx.restore();

    // голова
    const hx = x + Math.sin(lean) * 6 * s, hy = y - 22 * s + bob;
    ctx.fillStyle = flash ? '#ff5240' : P.skin;
    ctx.beginPath(); ctx.arc(hx, hy, 6.2 * s, 0, 6.2832); ctx.fill();
    ctx.fillStyle = flash ? '#ff5240' : P.hair;
    ctx.beginPath(); ctx.arc(hx, hy - 1.4 * s, 6 * s, Math.PI * 1.0, Math.PI * 2.05); ctx.fill();
    // глаза — смотрят в сторону взгляда
    const eyeCol = type === 'brute' || type === 'tank' ? '#ff6a6a' : type === 'raider' ? '#f0e0b0' : '#f4e07a';
    const efx = Math.cos(o.face || 0) * 1.3 * s, efy = Math.sin(o.face || 0) * 0.9 * s;
    ell(ctx, hx - 2.2 * s + efx, hy + efy, 1.5 * s, 1.5 * s, flash ? '#ff5240' : eyeCol);
    ell(ctx, hx + 2.2 * s + efx, hy + efy, 1.5 * s, 1.5 * s, flash ? '#ff5240' : eyeCol);
    // шлем у танка
    if (type === 'tank') {
      ctx.fillStyle = '#58626a';
      roundRect(ctx, hx - 7 * s, hy - 6 * s, 14 * s, 7 * s, 2 * s);
      ctx.fill();
      rect(ctx, hx - 7 * s, hy - 1 * s, 14 * s, 1.6 * s, '#39424a');
    }
    // бандана рейдера
    if (type === 'raider') {
      rect(ctx, hx - 6 * s, hy - 4.6 * s, 12 * s, 2.4 * s, '#a83c32');
    }
    // полоска здоровья
    if (!dead && o.hp != null && o.hp < 1) {
      const w = 22 * s, by = hy - 13 * s;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(x - w / 2, by, w, 4 * s);
      ctx.fillStyle = o.hpColor || '#d9534f';
      ctx.fillRect(x - w / 2 + 0.5, by + 0.5, Math.max(0, (w - 1) * o.hp), 3 * s);
    }
    if (squash) ctx.restore();   // V: конец сплющивания
  }

  function drawPet(ctx, type, x, y, o) {
    const t = o.time || 0;
    const hungry = o.hungry;
    const P = {
      dog: { col: '#c8a06a', dark: '#8f6b42' },
      wolf: { col: '#8d8d99', dark: '#5f5f6b' },
      eagle: { col: '#b08a52', dark: '#7a5f34' }
    }[type] || { col: '#c8a06a', dark: '#8f6b42' };
    const bob = Math.sin(t * 8) * 1.6;
    softShadow(ctx, x + 2, y + 3, 9, 4, 0.3);
    if (type === 'eagle') {
      // расправленные крылья
      const flap = Math.sin(t * 9) * 0.35;
      ctx.save();
      ctx.translate(x, y + bob);
      ctx.rotate(-0.2);
      ctx.fillStyle = hungry ? '#7a6a55' : P.dark;
      ctx.beginPath();
      ctx.moveTo(-3, 0); ctx.quadraticCurveTo(-14, -8 - flap * 10, -16, 2); ctx.quadraticCurveTo(-10, 4, -3, 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(3, 0); ctx.quadraticCurveTo(14, -8 - flap * 10, 16, 2); ctx.quadraticCurveTo(10, 4, 3, 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = hungry ? '#8a7a60' : P.col;
      ctx.beginPath(); ctx.arc(x, y + bob, 6, 0, 6.2832); ctx.fill();
      ctx.fillStyle = '#e8c05a';
      ctx.beginPath(); ctx.moveTo(x + 5, y - 1 + bob); ctx.lineTo(x + 11, y + 1 + bob); ctx.lineTo(x + 5, y + 3 + bob); ctx.fill();
      ell(ctx, x - 2, y - 2 + bob, 1.3, 1.3, '#20242a');
    } else {
      ctx.fillStyle = hungry ? '#7a6a55' : P.col;
      ctx.beginPath(); ctx.ellipse(x, y + bob, 9, 6.5, 0, 0, 6.2832); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 7, y - 4 + bob, 5, 0, 6.2832); ctx.fill();
      ctx.fillStyle = hungry ? '#7a6a55' : P.dark;
      ctx.beginPath(); ctx.moveTo(x + 4, y - 8 + bob); ctx.lineTo(x + 6, y - 13 + bob); ctx.lineTo(x + 8, y - 7 + bob); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x + 8, y - 8 + bob); ctx.lineTo(x + 11, y - 12 + bob); ctx.lineTo(x + 12, y - 7 + bob); ctx.fill();
      ctx.fillStyle = '#20242a';
      ell(ctx, x + 9, y - 5 + bob, 1.3, 1.3, '#20242a');
      // хвост
      ctx.strokeStyle = hungry ? '#7a6a55' : P.dark;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x - 8, y + bob);
      ctx.quadraticCurveTo(x - 14, y - 4 + bob, x - 11, y - 9 + bob);
      ctx.stroke();
    }
  }

  /* ==================== ИКОНКА ПРЕДМЕТА (для панели крафта) ==================== */
  function drawIcon(ctx, type, size) {
    const S = size;
    ctx.save();
    ctx.translate(S / 2, S / 2);
    ctx.scale(S / 40, S / 40);
    ctx.translate(-20, -20);
    const rnd = (() => { let s = 7; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; })();
    switch (type) {
      case 'medkit': {
        rect(ctx, 6, 13, 28, 19, '#e8ecef');
        rect(ctx, 6, 13, 28, 4.5, '#ffffff');
        rect(ctx, 18, 17, 4, 11, '#e4635a');
        rect(ctx, 14.5, 20.5, 11, 4, '#e4635a');
        ctx.strokeStyle = '#98a1a8'; ctx.lineWidth = 1.2;
        ctx.strokeRect(6, 13, 28, 19);
        rect(ctx, 16, 9, 8, 5, '#98a1a8');
        break;
      }
      /* р1.34: медикаменты — иконки вместо серого квадрата */
      case 'bandage': {   // рулон бинта: белая скатка с хвостиком
        softShadow(ctx, 20, 30, 13, 5, 0.3);
        ctx.fillStyle = '#e8e4d8';
        ctx.beginPath(); ctx.arc(19, 22, 9, 0, 6.2832); ctx.fill();
        ctx.fillStyle = '#f6f3ea';
        ctx.beginPath(); ctx.arc(19, 22, 6.2, 0, 6.2832); ctx.fill();
        ctx.fillStyle = '#cfc9b8';
        ctx.beginPath(); ctx.arc(19, 22, 2.6, 0, 6.2832); ctx.fill();
        // хвост бинта — лента вниз-вправо
        ctx.fillStyle = '#e8e4d8';
        ctx.beginPath();
        ctx.moveTo(25, 26); ctx.quadraticCurveTo(31, 30, 28, 34); ctx.lineTo(33, 34);
        ctx.quadraticCurveTo(34, 28, 27, 23); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#a89a80'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(19, 22, 9, 0, 6.2832); ctx.stroke();
        // красный крестик-метка
        rect(ctx, 17.4, 15.5, 3.2, 7, '#e4635a');
        rect(ctx, 15.5, 17.4, 7, 3.2, '#e4635a');
        break;
      }
      case 'painkiller': {   // пачка обезболивающего
        softShadow(ctx, 20, 31, 13, 4, 0.3);
        rect(ctx, 10, 14, 20, 18, '#d8dde2');
        rect(ctx, 10, 14, 20, 5, '#eef1f4');
        rect(ctx, 10, 26, 20, 6, '#b9c2c9');
        ctx.strokeStyle = '#8a949c'; ctx.lineWidth = 1.2; ctx.strokeRect(10, 14, 20, 18);
        rect(ctx, 13, 22, 14, 3.4, '#c96a5a');   // полоса-наклейка
        rect(ctx, 13, 27, 10, 2.6, '#8a949c');
        break;
      }
      case 'antibiotic': {   // флакон с крышкой
        softShadow(ctx, 20, 31, 13, 4, 0.3);
        rect(ctx, 14, 12, 12, 6, '#8a5540');
        rect(ctx, 12, 18, 16, 15, '#c9a86a');
        rect(ctx, 12, 18, 16, 5, '#d8b87c');
        ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 1.2; ctx.strokeRect(12, 18, 16, 15);
        rect(ctx, 15, 24, 10, 5, '#e8e4d8');   // этикетка
        rect(ctx, 18.4, 22, 3.2, 8, '#e4635a');
        rect(ctx, 16.4, 24.4, 7.2, 3.2, '#e4635a');
        break;
      }
      case 'ammo_box': {
        for (let i = 0; i < 4; i++) {
          rect(ctx, 10.5 + i * 6, 6, 4, 9, '#c8a04a');
          rect(ctx, 10 + i * 6, 4.4, 5, 3, '#b5bcc2');
        }
        rect(ctx, 6, 14, 28, 16, '#6b4a2b');
        rect(ctx, 6, 14, 28, 4, '#8a6134');
        ctx.strokeStyle = '#4a3220'; ctx.lineWidth = 1.2;
        ctx.strokeRect(6, 14, 28, 16);
        break;
      }
      case 'repair': {
        ctx.strokeStyle = '#b9c2c9'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(11, 31); ctx.lineTo(25, 15); ctx.stroke();
        ctx.fillStyle = '#8a6134';
        roundRect(ctx, 21, 7, 13, 9, 2); ctx.fill();
        ctx.fillStyle = '#6b4a2b';
        roundRect(ctx, 24, 11, 13, 9, 2); ctx.fill();
        break;
      }
      case 'cloth_armor':
      case 'iron_armor': {
        const iron = type === 'iron_armor';
        ctx.beginPath();
        ctx.moveTo(20, 7); ctx.lineTo(32, 13); ctx.lineTo(29, 29); ctx.lineTo(20, 35); ctx.lineTo(11, 29); ctx.lineTo(8, 13); ctx.closePath();
        ctx.fillStyle = iron ? '#7c8790' : '#a08a5c'; ctx.fill();
        ctx.strokeStyle = iron ? '#c2cad1' : '#c8a878'; ctx.lineWidth = 1.6; ctx.stroke();
        ctx.fillStyle = iron ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.14)';
        ctx.fillRect(12.5, 15, 15, 3);
        break;
      }
      case 'dog': case 'wolf': case 'eagle':
        drawPet(ctx, type, 20, 24, { time: 0, hungry: false });
        break;
      case 'bike':
        drawBike(ctx, 20, 22, { face: -0.4 });
        break;
      default:
        drawStruct(ctx, type, 2, 2, 36, { rnd, time: 0, powered: true, energy: 0.7, night: false, fuel: true, aim: -0.6 });
    }
    ctx.restore();
  }

  /* ==================== ЖИВОЙ МИР ==================== */
  /* Облачные тени: медленно плывут по земле и «дышат» — ощущение живого неба */
  let cloudSprite = null;
  function getCloudSprite() {
    if (cloudSprite) return cloudSprite;
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    const blobs = [[128, 132, 92], [82, 112, 60], [172, 116, 64], [126, 84, 52]];
    for (const b of blobs) {
      const grd = g.createRadialGradient(b[0], b[1], 0, b[0], b[1], b[2]);
      grd.addColorStop(0, 'rgba(0,0,0,0.5)');
      grd.addColorStop(0.55, 'rgba(0,0,0,0.24)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd;
      g.beginPath(); g.arc(b[0], b[1], b[2], 0, 6.2832); g.fill();
    }
    cloudSprite = c;
    return c;
  }
  function drawCloudShadows(ctx, camX, camY, W, H, time) {
    const spr = getCloudSprite();
    const span = Math.max(W, H) * 1.8 + 600;
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const size = Math.max(W, H) * (1.15 + i * 0.38);
      const drift = time * (4 + i * 1.6);
      let x = (i * 977 + drift - camX * 0.3) % (span + size);
      if (x < 0) x += span + size;
      x -= size;
      let y = (i * 641 + drift * 0.25 - camY * 0.3) % (H + size * 0.7);
      if (y < 0) y += H + size * 0.7;
      y -= size * 0.35;
      ctx.globalAlpha = 0.05 + i * 0.008;
      ctx.drawImage(spr, x, y, size, size * 0.8);
    }
    ctx.restore();
  }

  /* Птицы: стая пролетает над миром раз в полминуты */
  function drawBirds(ctx, W, H, time, night) {
    if (night) return;
    const period = 38, dur = 11;
    const idx = Math.floor(time / period);
    const local = time - idx * period;
    if (local > dur) return;
    const seed = idx * 137.5;
    const dir = (idx % 2) ? 1 : -1;
    const yBase = H * (0.14 + ((seed * 7.3) % 13) / 100);
    const n = 3 + (idx % 3);
    const prog = local / dur;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const offset = i * 30 + (i % 2) * 13;
      const x = dir > 0 ? -50 + prog * (W + 120) - offset : W + 50 - prog * (W + 120) + offset;
      const y = yBase + Math.sin(local * 1.4 + i * 0.9) * 10 + i * 8;
      const flap = Math.sin(time * 10 + i * 1.9);
      const sc = 1 + (i % 2) * 0.3;
      // лёгкий световой контур — силуэт читается и на тёмном асфальте
      ctx.strokeStyle = 'rgba(190,214,226,0.16)';
      ctx.lineWidth = 3.4 * sc;
      ctx.beginPath();
      ctx.moveTo(x - 9 * sc, y - flap * 5 * sc);
      ctx.quadraticCurveTo(x - 2.5 * sc, y - 1, x, y + 2.6 * sc);
      ctx.quadraticCurveTo(x + 2.5 * sc, y - 1, x + 9 * sc, y - flap * 5 * sc);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(12,16,20,' + (0.8 - i * 0.07) + ')';
      ctx.lineWidth = 2.1 * sc;
      ctx.beginPath();
      ctx.moveTo(x - 9 * sc, y - flap * 5 * sc);
      ctx.quadraticCurveTo(x - 2.5 * sc, y - 1, x, y + 2.6 * sc);
      ctx.quadraticCurveTo(x + 2.5 * sc, y - 1, x + 9 * sc, y - flap * 5 * sc);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* Листва: отдельные листья, сорванные ветром */
  function drawLeaf(ctx, x, y, rot, col, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(0, 0, 3.4, 1.7, 0, 0, 6.2832);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(-3, 0); ctx.lineTo(3, 0); ctx.stroke();
    ctx.restore();
  }

  /* Пыль из-под ног */
  let puffSprite = null;
  function getPuffSprite() {
    if (puffSprite) return puffSprite;
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(206,196,168,0.85)');
    grd.addColorStop(0.5, 'rgba(196,186,158,0.4)');
    grd.addColorStop(1, 'rgba(196,186,158,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    puffSprite = c;
    return c;
  }
  function drawDust(ctx, x, y, r, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(getPuffSprite(), x - r, y - r * 0.7, r * 2, r * 1.4);
    ctx.restore();
  }

  /* ==================== АТМОСФЕРА ==================== */
  let moteGlow = null;
  function getMoteGlow() {
    if (moteGlow) return moteGlow;
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(210,255,160,0.95)');
    grd.addColorStop(0.35, 'rgba(190,255,150,0.35)');
    grd.addColorStop(1, 'rgba(190,255,150,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    moteGlow = c;
    return c;
  }
  function drawMotes(ctx, W, H, time, night, rnd) {
    const n = night ? 30 : 22;
    const glow = night ? getMoteGlow() : null;
    ctx.save();
    for (let i = 0; i < n; i++) {
      const seed = i * 97.3;
      const x = ((seed * 13.7) % W + Math.sin(time * 0.25 + i) * 30 + W) % W;
      const y = ((seed * 29.1) % H + Math.cos(time * 0.2 + i * 1.7) * 22 + H) % H;
      const a = 0.18 + 0.22 * Math.abs(Math.sin(time * 1.4 + i));
      if (night) {
        const flick = 0.35 + 0.55 * Math.abs(Math.sin(time * 1.15 + i * 2.1));
        const r = 4.5 + (i % 3) * 1.6;
        ctx.globalAlpha = flick * 0.6;
        ctx.drawImage(glow, x - r, y - r, r * 2, r * 2);
        ctx.globalAlpha = flick;
        ctx.fillStyle = 'rgba(226,255,178,0.95)';
        ctx.beginPath(); ctx.arc(x, y, 1.25, 0, 6.2832); ctx.fill();
      } else {
        ctx.globalAlpha = a * 0.75;
        ctx.fillStyle = 'rgba(255,246,214,1)';
        ctx.fillRect(x, y, 1.6, 1.6);
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  /* ==================== ПОГОДА: дождь, туман, снег ==================== */
  const frac = v => v - Math.floor(v);
  function drawRain(ctx, W, H, amt, time) {
    ctx.save();
    const wind = windAt(0, 0, time) * 0.6;
    // струи: детерминированный поток частиц, угол от ветра
    const n = Math.floor(110 * amt);
    ctx.strokeStyle = 'rgba(180,205,225,0.34)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const sp = 1.6 + (i % 5) * 0.3;
      const x0 = frac(i * 0.618 + time * 0.09 * (1 + (i % 3))) * (W + 200) - 100;
      const y0 = frac(i * 0.317 + time * sp) * (H + 120) - 60;
      const len = 14 + (i % 4) * 5;
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + wind * len, y0 + len);
    }
    ctx.stroke();
    // рябь: расходящиеся кольца-брызги
    const rn = Math.floor(14 * amt);
    ctx.strokeStyle = 'rgba(210,230,245,0.5)';
    ctx.lineWidth = 1;
    for (let i = 0; i < rn; i++) {
      const per = 1.3 + (i % 4) * 0.35;
      const ph = frac(i * 0.77 + time / per);
      const x = frac(i * 0.913) * W;
      const y = frac(i * 0.577) * H;
      const r = 2 + ph * 13;
      ctx.globalAlpha = (1 - ph) * 0.35 * amt;
      ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.45, 0, 0, 6.2832); ctx.stroke();
    }
    // мокрый блеск земли: медленно ползущие световые полосы (лужи оживают в дождь)
    ctx.fillStyle = 'rgba(205,228,242,1)';
    for (let i = 0; i < 7; i++) {
      const x = frac(i * 0.733 + time * 0.021 * (1 + (i % 2))) * (W + 260) - 130;
      const y = frac(i * 0.421 - time * 0.008) * (H + 200) - 100;
      ctx.globalAlpha = (0.05 + 0.025 * Math.sin(time * 1.7 + i * 2.1)) * amt;
      ctx.beginPath(); ctx.ellipse(x, y, 46 + (i % 3) * 26, 7, 0, 0, 6.2832); ctx.fill();
    }
    ctx.restore();
  }
  function drawFog(ctx, W, H, amt, time) {
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const y = H * (0.25 + i * 0.22) + Math.sin(time * 0.13 + i * 2.4) * H * 0.06;
      const h = H * (0.34 + i * 0.08);
      const g = ctx.createLinearGradient(0, y - h / 2, 0, y + h / 2);
      const a = amt * (0.09 + i * 0.03);
      g.addColorStop(0, 'rgba(190,205,220,0)');
      g.addColorStop(0.5, 'rgba(190,205,220,' + a.toFixed(3) + ')');
      g.addColorStop(1, 'rgba(190,205,220,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, y - h / 2, W, h);
    }
    ctx.restore();
  }
  function drawSnow(ctx, W, H, amt, time) {
    ctx.save();
    ctx.fillStyle = 'rgba(240,246,252,1)';
    const n = Math.floor(70 * amt);
    const wind = windAt(0, 0, time) * 14;
    for (let i = 0; i < n; i++) {
      const sp = 0.05 + (i % 5) * 0.02;
      const x = frac(i * 0.641 + (Math.sin(time * 0.7 + i * 1.7) * 26 + wind) / W + time * 0.01) * W;
      const y = frac(i * 0.379 + time * sp) * H;
      ctx.globalAlpha = (0.5 + (i % 4) * 0.12) * amt;
      ctx.beginPath(); ctx.arc(x, y, 1.1 + (i % 3) * 0.7, 0, 6.2832); ctx.fill();
    }
    ctx.restore();
  }
  function drawWeather(ctx, W, H, weather, time) {
    const amtOf = t => t === weather.cur ? weather.fade : (t === weather.prev ? 1 - weather.fade : 0);
    const rain = amtOf('rain'), fog = amtOf('fog'), snow = amtOf('snow');
    if (rain > 0.01) drawRain(ctx, W, H, rain, time);
    if (fog > 0.01) drawFog(ctx, W, H, fog, time);
    if (snow > 0.01) drawSnow(ctx, W, H, snow, time);
  }

  function grade(ctx, W, H, nightAmt, sunsetAmt, wx) {
    if (sunsetAmt > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, 'rgba(255,150,60,' + (0.30 * sunsetAmt) + ')');
      g.addColorStop(1, 'rgba(255,90,30,' + (0.22 * sunsetAmt) + ')');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    if (nightAmt > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = 'rgba(120,140,190,' + (0.16 * nightAmt) + ')';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      /* V: ночной кино-грейд — насыщенность вниз, контраст вверх */
      ctx.save();
      ctx.globalCompositeOperation = 'saturation';
      ctx.fillStyle = 'rgba(128,128,128,' + (0.14 * nightAmt).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      ctx.fillStyle = 'rgba(10,14,26,' + (0.12 * nightAmt).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    // погодные тинты: дождь — темнее и холоднее, туман — белая пелена, снег — светлый холод
    if (wx && wx.rain > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = 'rgba(70,90,120,' + (0.12 * wx.rain).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    if (wx && wx.fog > 0.01) {
      ctx.save();
      ctx.fillStyle = 'rgba(200,212,226,' + (0.09 * wx.fog).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    if (wx && wx.snow > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      ctx.fillStyle = 'rgba(185,200,235,' + (0.10 * wx.snow).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    // виньетка
    ctx.save();
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.78);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  /* костёр выживших: пламя, брёвна, столб дыма (точка встречи) */
  function drawCampfire(ctx, x, y, time) {
    ctx.save();
    for (let i = 0; i < 4; i++) {          // дым
      const t = (time * 0.35 + i * 0.25) % 1;
      const sx = x + Math.sin(time * 1.3 + i * 2.1) * 9 * t;
      const sy = y - 12 - t * 95;
      ctx.globalAlpha = (1 - t) * 0.26;
      ell(ctx, sx, sy, 9 + t * 15, 7 + t * 11, '#aab4b8');
    }
    ctx.globalAlpha = 1;
    const fl = Math.sin(time * 9) * 2.2;   // пламя
    ctx.fillStyle = '#f08c3a';
    ctx.beginPath(); ctx.moveTo(x - 7, y); ctx.lineTo(x, y - 16 - fl); ctx.lineTo(x + 7, y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd268';
    ctx.beginPath(); ctx.moveTo(x - 4, y); ctx.lineTo(x, y - 10 - fl * 0.6); ctx.lineTo(x + 4, y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5b432c';             // брёвна крест-накрест
    ctx.fillRect(x - 10, y + 2, 20, 3.4);
    ctx.fillRect(x - 1.7, y - 5, 3.4, 13);
    ctx.restore();
  }

  /* ГФ8: пиксельное дерево удара — общий спрайт (пролог и остов), низ-центр = основание ствола */
  function drawHitTree(ctx, bx, by, im, TILE) {
    if (!pxOk(im)) return;
    const s = (TILE * 1.5) / im.height;              // высота ≈ 1.5 клетки (дерево из кювета)
    const w = Math.round(im.width * s), h = Math.round(im.height * s);
    softShadow(ctx, bx + 8, by + 5, w * 0.42, 8, 0.3);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(im, bx - w / 2, by - h, w, h);
    ctx.restore();
  }

  /* ==================== ПРОЛОГ: пропсы (тапаемые объекты) ==================== */
  const PRO_EMOJI = { radio: '📻', phone: '📱', pass: '🪪', case: '🧰', glove: '📦', door: '🚪', lazarus: '🧍', lazCase: '🧳', lazSaved: '🧍' };
  function drawProp(ctx, x, y, kind, o) {
    const t = (o && o.time) || 0;
    const bob = Math.sin(t * 2) * 2;
    ell(ctx, x, y + 7, 9, 4, 'rgba(0,0,0,.35)');
    if (o && o.glow) {
      ctx.globalAlpha = .5; ell(ctx, x, y - 4, 16, 16, 'rgba(126,224,129,.18)'); ctx.globalAlpha = 1;
    }
    if (kind === 'lazarus') { drawLazarusSit(ctx, x, y, t, o.px); return; }
    if (kind === 'lazSaved') {
      /* р1.8/ГФ8: спасённый Лазарев — пиксельный человечек у машины, фолбэк процедурный */
      const im = o.px && o.px.lazWalk;
      if (pxOk(im)) {
        const fr = Math.floor(t * 0.4) % 6;
        ctx.save(); ctx.imageSmoothingEnabled = false;
        ctx.drawImage(im, fr * 64 + 24, 20, 16, 26, x - 16, y - 46, 32, 52);   // кроп тела, как у героя
        ctx.restore();
        return;
      }
      drawHuman(ctx, x, y, { phase: t * 0.4, face: -1,
        colors: { skin: '#c99b72', jacket: '#dfe6df', pants: '#4a5568', hair: '#8a8378' }, scale: 1.25 });
      return;
    }
    ctx.font = '18px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(PRO_EMOJI[kind] || '❓', x, y - 4 + bob);
  }
  function drawLazarusSit(ctx, x, y, t, pxIn) {
    // сидящий человек после удара: лужа, тело в халате, голова, вытянутая нога — не «кокон»
    const bob = Math.sin(t * 2.2) * 0.8;                     // едва заметное дыхание
    ell(ctx, x + 3, y + 12, 15, 6, '#5a1e18');               // лужа крови
    ell(ctx, x + 8, y + 13, 7, 3, '#7a2c22');                // потёк крови от ноги
    /* ГФ8: пиксельный сидящий Лазарев (lazarus_sit.png), фолбэк — процедурная фигура ниже */
    const sit = pxIn && pxIn.lazSit;
    if (pxOk(sit)) {
      ctx.save(); ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sit, 23, 25, 20, 26, x - 20, y - 44 + bob, 40, 52);   // кроп тела, ботинки у якоря
      ctx.restore();
    } else {
    // вытянутая нога (раненая) — от таза в сторону
    ctx.fillStyle = '#4a5568';                               // штанина
    ctx.beginPath(); ctx.ellipse(x + 11, y + 7 + bob, 12, 3.6, -0.25, 0, 7); ctx.fill();
    ctx.fillStyle = '#3d4449';                               // ботинок
    ell(ctx, x + 22, y + 4 + bob, 4, 3, '#3d4449');
    // корпус в халате — наклонён вперёд
    ctx.fillStyle = '#dfe6df';
    ctx.beginPath(); ctx.moveTo(x - 8, y + 8 + bob);         // низ спины
    ctx.quadraticCurveTo(x - 10, y - 10 + bob, x + 2, y - 13 + bob);   // спина вверх к плечам
    ctx.quadraticCurveTo(x + 9, y - 11 + bob, x + 8, y + 6 + bob);     // грудь вниз
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c9d3cc';                               // тень на халате
    ctx.beginPath(); ctx.moveTo(x - 4, y + 6 + bob);
    ctx.quadraticCurveTo(x - 5, y - 8 + bob, x + 1, y - 10 + bob);
    ctx.quadraticCurveTo(x + 4, y - 4 + bob, x + 4, y + 6 + bob);
    ctx.closePath(); ctx.fill();
    // рука — держится за ногу
    ctx.fillStyle = '#c99b72';
    ctx.beginPath(); ctx.ellipse(x + 6, y + 1 + bob, 7, 2.6, -0.5, 0, 7); ctx.fill();
    // голова: лицо + волосы, смотрит на игрока (вверх-влево)
    ell(ctx, x - 4, y - 18 + bob, 5.2, 5.2, '#c99b72');
    ell(ctx, x - 6, y - 20 + bob, 3.4, 2.4, '#6d6158');      // волосы
    ell(ctx, x - 5.5, y - 17.5 + bob, 0.9, 0.9, '#3a3128');  // глаз
    }
    // стон-индикатор
    const g = .5 + .5 * Math.sin(t * 3);
    ctx.globalAlpha = .25 + .25 * g; ell(ctx, x - 4, y - 32 + bob, 4, 4, '#e4635a'); ctx.globalAlpha = 1;
  }

  /* ==================== ПРОЛОГ р1.2: едущая машина и бегущий учёный ==================== */
  function drawCarMoving(ctx, x, y, o) {
    const t = (o && o.time) || 0;
    const a = (o && o.angle) || 0;   // угол заноса (рад, по часовой)
    const px = o && o.px;
    const sheet = px && px.carRed;
    /* ГФ7: седан из TopDown Vehicles (CC BY 4.0 @MinZiin_) — 12 кадров EAST (4×3 по 100×100),
       кадр 83×40 ≈ 2.3×1.1 клетки; соседние кадры цикла, при провале — процедурный фолбэк ниже. */
    if (pxOk(sheet)) {
      const fr = Math.floor(t * 12) % 12;
      ctx.save();
      ctx.translate(x, y); ctx.rotate(a);
      ctx.translate(0, Math.sin(t * 13) * 0.8);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sheet, (fr % 4) * 100, Math.floor(fr / 4) * 100, 100, 100, -50, -52, 100, 100);
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.translate(x, y); ctx.rotate(a);
    const rock = Math.sin(t * 13) * 1.1;   // тряска дороги
    const bounce = Math.abs(Math.sin(t * 7)) * 0.6;
    ctx.translate(0, rock);
    /* р1.37: седан «Вектора» — объёмный: колёса, кузов с бортами, крыша-кабина со стойками,
       стёкла с бликми, бамперы, фары с конусами, задний габарит, мокрый отблеск от дождя */
    // тень под машиной (длинная, от фар подсвечена)
    softShadow(ctx, -2, 17, 38, 10, 0.4);
    // колёса: выступают из-под арок, крутятся
    ctx.fillStyle = '#171b1e';
    for (const wx of [-20, 13]) {
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(wx, 7, 11, 7, 2) : ctx.rect(wx, 7, 11, 7); ctx.fill();
      ctx.fillStyle = '#3a4046';
      for (let i = 0; i < 3; i++) {                     // «спицы» — эффект вращения
        const ph = ((t * 15 + i * 0.33) % 1);
        ctx.globalAlpha = .65; ctx.fillRect(wx + 1 + ph * 8, 8.5, 2, 4); ctx.globalAlpha = 1;
      }
      ctx.fillStyle = '#171b1e';
    }
    // кузов: основная плита + скруглённый борт (блик сверху, тень снизу)
    ctx.fillStyle = '#8a3a33';
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-32, -13, 62, 24, 7) : ctx.rect(-32, -13, 62, 24); ctx.fill();
    // блик по верхнему борту + тень по нижнему (объём кузова)
    ctx.fillStyle = 'rgba(255,235,190,0.16)';
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-30, -12, 58, 5, 3) : ctx.rect(-30, -12, 58, 5); ctx.fill();
    ctx.fillStyle = 'rgba(40,16,10,0.4)';
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-30, 6, 58, 5, 3) : ctx.rect(-30, 6, 58, 5); ctx.fill();
    // капот: линия стыка + решётка
    rect(ctx, 18, -12, 2.5, 22, '#6d2f28');
    ctx.fillStyle = '#5a2620';
    for (let i = 0; i < 4; i++) rect(ctx, 26 + i * 3, -8, 1.4, 14, '#5a2620');
    // крыша-кабина: приподнята, со стойками
    ctx.fillStyle = '#b8574c';
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-20, -22, 30, 15, 4) : ctx.rect(-20, -22, 30, 15); ctx.fill();
    ctx.fillStyle = 'rgba(255,235,190,0.22)';           // мокрый отблеск дождя на крыше
    ctx.fillRect(-16 + Math.sin(t * 2.3) * 1.5, -21, 8, 2.5);
    ctx.fillStyle = '#262c31';                          // лобовое стекло
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(8, -19, 8, 12, 2) : ctx.rect(8, -19, 8, 12); ctx.fill();
    ctx.fillStyle = 'rgba(190,220,230,0.35)';           // отсвет на стекле
    ctx.fillRect(9.5, -18, 2.5, 9);
    ctx.fillStyle = '#20262b';                          // заднее стекло
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-17, -18.5, 6, 11, 2) : ctx.rect(-17, -18.5, 6, 11); ctx.fill();
    // стойки кабины
    ctx.fillStyle = '#6d2f28';
    rect(ctx, -21.5, -21, 3, 14, '#6d2f28');
    rect(ctx, 14.5, -20, 3, 13, '#6d2f28');
    // фары (горят) + задний габарит
    rect(ctx, 27, -10, 5, 5, '#fff4cf');
    rect(ctx, 27, 3, 5, 5, '#fff4cf');
    ctx.fillStyle = 'rgba(255,236,170,0.5)';            // свечение фар
    ctx.beginPath(); ctx.arc(30, -7.5, 5, 0, 6.2832); ctx.fill();
    ctx.beginPath(); ctx.arc(30, 5.5, 5, 0, 6.2832); ctx.fill();
    rect(ctx, -33, -10, 3.4, 5, '#e4705f');
    rect(ctx, -33, 3, 3.4, 5, '#e4705f');
    ctx.fillStyle = 'rgba(228,99,90,0.35)';             // тормозной отсвет
    ctx.beginPath(); ctx.arc(-34, -7.5, 3.6, 0, 6.2832); ctx.fill();
    ctx.beginPath(); ctx.arc(-34, 5.5, 3.6, 0, 6.2832); ctx.fill();
    // бамперы
    ctx.fillStyle = '#5a2620';
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-36, -13, 4, 24, 2) : ctx.rect(-36, -13, 4, 24); ctx.fill();
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(31, -13, 4, 24, 2) : ctx.rect(31, -13, 4, 24); ctx.fill();
    // дворники на лобовом — мелочь, но живая
    ctx.strokeStyle = '#111517'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(10, -14); ctx.lineTo(15, -9); ctx.stroke();
    ctx.restore();
  }
  function drawScientistRun(ctx, x, y, o) {
    const t = (o && o.time) || 0;
    const down = o && o.down;   // сбит — падает/лежит
    const pxc = o && o.px;
    /* ГФ8: пиксельный Лазарев (бежит / замер / лежит), фолбэк — процедурный */
    if (pxc && (pxOk(pxc.lazWalk) || pxOk(pxc.lazDown))) {
      /* ГФ8.2: тот же кроп тела в масштабе героя (S=2) — одна модель Лазарева везде */
      if (down && pxOk(pxc.lazDown)) {
        ell(ctx, x, y + 10, 12, 4, 'rgba(0,0,0,.3)');
        ctx.save(); ctx.imageSmoothingEnabled = false;
        ctx.drawImage(pxc.lazDown, 21, 24, 26, 16, x - 26, y - 12, 52, 32);
        ctx.restore();
        return;
      }
      if (pxOk(pxc.lazWalk)) {
        const still = !!(o && o.still);
        const fr = still ? 0 : (Math.floor(t * 14) % 6);
        ell(ctx, x, y + 2, 10, 4, 'rgba(0,0,0,.3)');
        ctx.save(); ctx.imageSmoothingEnabled = false;
        ctx.drawImage(pxc.lazWalk, fr * 64 + 24, 20, 16, 26, x - 16, y - 46, 32, 52);
        ctx.restore();
        return;
      }
    }
    if (down) {
      // лежит на земле после удара
      ell(ctx, x, y + 8, 12, 4, 'rgba(0,0,0,.3)');
      ell(ctx, x, y + 4, 14, 4.5, '#e8e4da');        // халат распластан
      ell(ctx, x - 10, y + 2, 4.5, 4.5, '#c99b72');  // голова
      ell(ctx, x - 11, y, 3, 2, '#6d6158');
      return;
    }
    // бежит через дорогу: халат развевается, руки вперёд (р1.6: still — замер в свете фар)
    const still = !!(o && o.still);
    const ph = still ? 0 : Math.sin(t * 16), bob = still ? 0 : Math.abs(ph) * 2.5;
    ell(ctx, x, y + 9, 9, 3.5, 'rgba(0,0,0,.3)');
    ctx.fillStyle = '#e8e4da';                        // халат
    ctx.beginPath();
    ctx.moveTo(x - 5, y - 2 + bob);
    ctx.quadraticCurveTo(x - 8 - ph * 2, y - 12 + bob, x + 3, y - 15 + bob);
    ctx.quadraticCurveTo(x + 8, y - 8 + bob, x + 5, y + 4 + bob);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#4a5568';                        // ноги-шаг
    ell(ctx, x - 4 + ph * 3, y + 8, 3, 6, '#4a5568');
    ell(ctx, x + 4 - ph * 3, y + 8, 3, 6, '#4a5568');
    ctx.fillStyle = '#c99b72';                        // голова
    ell(ctx, x + 2, y - 19 + bob, 4.6, 4.6, '#c99b72');
    ell(ctx, x + 1, y - 22 + bob, 3, 1.8, '#8a8378'); // растрёпанные волосы
    ctx.fillStyle = '#b8895f';                        // вытянутые руки
    ell(ctx, x + 7, y - 12 + bob, 5, 2, '#c99b72');
  }

  /* р1.27: герой в хижине — вид сверху, ЧЕЛОВЕК: тело-капсула вдоль взгляда, лямки рюкзака,
     качающиеся руки с кистями, голова с макушкой и носом (в локальных координатах, поворот матрицей) */
  function drawHumanTop(ctx, x, y, o) {
    const s = o.scale || 1, face = o.face || 0;
    const step = Math.sin(o.phase || 0) * 4 * s;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(face + Math.PI / 2);   // локальная ось -Y = «вперёд» (куда смотрит)
    // тень
    ctx.fillStyle = 'rgba(16,10,6,0.42)';
    ctx.beginPath(); ctx.ellipse(2 * s, 3 * s, 15 * s, 9 * s, 0, 0, 6.2832); ctx.fill();
    // ботинки (шагают, за телом)
    ctx.fillStyle = '#2a2118';
    ctx.beginPath(); ctx.ellipse(-4.6 * s, 7 * s + step * 0.5 * s, 3.4 * s, 4.8 * s, 0, 0, 6.2832); ctx.fill();
    ctx.beginPath(); ctx.ellipse(4.6 * s, 7 * s - step * 0.5 * s, 3.4 * s, 4.8 * s, 0, 0, 6.2832); ctx.fill();
    // рюкзак (сзади, между плеч)
    ctx.fillStyle = '#6a4a28';
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-7 * s, 4 * s, 14 * s, 12 * s, 4 * s) : ctx.rect(-7 * s, 4 * s, 14 * s, 12 * s); ctx.fill();
    ctx.fillStyle = '#7d5a34'; ctx.fillRect(-5 * s, 8 * s, 10 * s, 3 * s);   // клапан
    // торс: капсула-плечи (куртка с градиентом поперёк)
    const grd = ctx.createLinearGradient(-11 * s, 0, 11 * s, 0);
    grd.addColorStop(0, '#5a7f9a'); grd.addColorStop(1, '#36536b');
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.moveTo(-8 * s, -9 * s);
    ctx.quadraticCurveTo(-11 * s, -9 * s, -11 * s, -4 * s);
    ctx.lineTo(-11 * s, 6 * s);
    ctx.quadraticCurveTo(-11 * s, 10 * s, -6 * s, 10 * s);
    ctx.lineTo(6 * s, 10 * s);
    ctx.quadraticCurveTo(11 * s, 10 * s, 11 * s, 6 * s);
    ctx.lineTo(11 * s, -4 * s);
    ctx.quadraticCurveTo(11 * s, -9 * s, 8 * s, -9 * s);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(16,26,36,.75)'; ctx.lineWidth = 1.6 * s; ctx.stroke();
    // лямки рюкзака через спину
    ctx.strokeStyle = '#4a3018'; ctx.lineWidth = 2.6 * s;
    ctx.beginPath(); ctx.moveTo(-5.5 * s, -8 * s); ctx.lineTo(-5.5 * s, 9 * s); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(5.5 * s, -8 * s); ctx.lineTo(5.5 * s, 9 * s); ctx.stroke();
    // руки: капсулы по бокам + кисти, качаются в противофазе
    ctx.fillStyle = '#4a6f8a';
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-13.5 * s, -2 * s + step * 0.4 * s, 5 * s, 11 * s, 2.5 * s) : ctx.rect(-13.5 * s, -2 * s + step * 0.4 * s, 5 * s, 11 * s); ctx.fill();
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(8.5 * s, -2 * s - step * 0.4 * s, 5 * s, 11 * s, 2.5 * s) : ctx.rect(8.5 * s, -2 * s - step * 0.4 * s, 5 * s, 11 * s); ctx.fill();
    ctx.fillStyle = '#c99b72';
    ctx.beginPath(); ctx.arc(-11 * s, 10.5 * s + step * 0.4 * s, 2.6 * s, 0, 6.2832); ctx.fill();
    ctx.beginPath(); ctx.arc(11 * s, 10.5 * s - step * 0.4 * s, 2.6 * s, 0, 6.2832); ctx.fill();
    // голова: волосы-ободок, лицо спереди, нос-ориентир
    ctx.fillStyle = '#6a5a48';
    ctx.beginPath(); ctx.arc(0, -10 * s, 7 * s, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#c99b72';
    ctx.beginPath(); ctx.arc(0, -12 * s, 5.4 * s, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#6a5a48';
    ctx.beginPath(); ctx.arc(0, -14 * s, 5 * s, Math.PI * 1.0, Math.PI * 2.0); ctx.fill();   // чёлка
    ctx.fillStyle = '#c99b72';
    ctx.beginPath(); ctx.arc(0, -17.5 * s, 2.2 * s, 0, 6.2832); ctx.fill();   // нос
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.arc(-2.4 * s, -12.5 * s, 2 * s, 0, 6.2832); ctx.fill();   // блик макушки
    ctx.restore();
  }

  window.ART = {
    shade, mix, roundRect, ell, rect, softShadow, box, woodPlanks, metalPlate,
    paintGround, drawStruct, drawHuman, drawHumanTop, drawZombie, drawPet, drawIcon, drawMotes, grade,
    drawPile, drawRock, drawBike, drawNote, drawCampfire, drawProp, drawCarMoving, drawScientistRun, drawHitTree,
    windAt, drawCloudShadows, drawBirds, drawLeaf, drawDust, drawWeather
  };
})();
