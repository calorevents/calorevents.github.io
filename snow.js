// Winter snow for the front page.
// Flakes fall over the page, slowly pile up on top of the poster, and get
// shaken off when the poster wiggles (index.js fires a 'poster-wiggle' event).
(function () {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const poster = document.getElementById('ticketPoster');
  const canvas = document.createElement('canvas');
  canvas.className = 'snow-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  // Tuning
  const COL = 2;          // width of one pile column (px)
  const MAX_PILE = 34;    // highest the snow gets on the poster (px)
  const SLOPE = 1.3;      // max height step between neighbour columns: gives the rounded cap
  const EDGE = 2;         // snow height kept at the poster's side edges; the rest slides off
  const DEPOSIT = 2.0;    // how much one landed flake adds to the pile

  // Physics. Every flake feels gravity and air drag towards the wind speed.
  // Drag per mass goes up as flakes get smaller (more surface for their weight),
  // so small flakes fall slowly and get blown sideways, big ones drop straight-ish.
  const G = 140;          // gravity for flakes (px/s²)
  const DRAG = 5;         // drag factor; a flake's terminal speed is G * r / DRAG (r=0.7: ~20px/s, r=3.3: ~90px/s)
  const CLUMP_G = 900;    // gravity for clumps of snow knocked off the poster
  const CLUMP_DRAG = 1.8; // clumps are heavy: little drag

  let W = 0, H = 0;
  const flakes = [];
  const debris = [];      // snow falling off the poster
  let pile = new Float32Array(0);
  const spill = [0, 0];   // snow waiting to slide off the left / right edge

  function makeFlake(anywhere) {
    const r = 0.7 + 2.6 * Math.pow(Math.random(), 1.6);    // more small flakes than big ones
    const k = (DRAG / r) * (0.75 + Math.random() * 0.6);    // fluffy flakes catch more air
    return {
      x: Math.random() * W,
      y: anywhere ? Math.random() * H : -5 - Math.random() * 60,
      r,
      k,
      vx: 0,
      vy: G / k,                                             // start at terminal speed
      freq: 0.6 + Math.random() * 1.4,                       // flutter
      phase: Math.random() * Math.PI * 2,
      a: 0.35 + 0.55 * ((r - 0.7) / 2.6) + Math.random() * 0.1, // small = far away = fainter
    };
  }

  // Wind in px/s at a flake's spot: slow gusts for the whole sky, plus local
  // swirls and flutter that differ per flake.
  const windOut = [0, 0]; // reused every call, so there is no garbage per flake per frame
  function windAt(f, t, gust) {
    const wx = gust
      + 22 * Math.sin(0.012 * f.y + 0.9 * t + f.phase)
      + 10 * Math.sin(0.02 * f.x - 0.6 * t)
      + 6 * Math.sin(t * f.freq * 3 + f.phase);
    const wy = 10 * Math.sin(0.015 * f.x + 0.7 * t + f.phase * 0.5);
    windOut[0] = wx;
    windOut[1] = wy;
    return windOut;
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const n = Math.max(50, Math.min(340, Math.round((W * H) / 5500)));
    while (flakes.length < n) flakes.push(makeFlake(true));
    flakes.length = n;
  }

  function posterRect() {
    if (!poster) return null;
    const r = poster.getBoundingClientRect();
    if (r.width < 10) return null;
    const cols = Math.ceil(r.width / COL);
    if (cols !== pile.length) {
      // Poster changed width (resize/rotate): keep the pile shape, stretched
      const old = pile;
      pile = new Float32Array(cols);
      for (let i = 0; i < cols && old.length; i++) pile[i] = old[Math.floor((i * old.length) / cols)];
    }
    return r;
  }

  function deposit(c, r) {
    const spread = 2 + Math.round(r * 1.6);
    const amount = DEPOSIT * r * (0.7 + Math.random() * 0.6);
    for (let k = -spread; k <= spread; k++) {
      const i = c + k;
      if (i < 0 || i >= pile.length) continue;
      const w = 1 - (k * k) / ((spread + 1) * (spread + 1));
      pile[i] = Math.min(MAX_PILE, pile[i] + amount * w);
    }
  }

  // Let the snow settle like real snow: too-steep steps slide sideways,
  // and what reaches the poster's side edges drips off.
  function settle(rect) {
    const n = pile.length;
    if (!n) return;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n - 1; i++) {
        const d = pile[i] - pile[i + 1];
        if (d > SLOPE) { const m = (d - SLOPE) / 2; pile[i] -= m; pile[i + 1] += m; }
        else if (d < -SLOPE) { const m = (-d - SLOPE) / 2; pile[i + 1] -= m; pile[i] += m; }
      }
      for (let i = n - 1; i > 0; i--) {
        const d = pile[i] - pile[i - 1];
        if (d > SLOPE) { const m = (d - SLOPE) / 2; pile[i] -= m; pile[i - 1] += m; }
      }
    }
    for (let side = 0; side < 2; side++) {
      const i = side === 0 ? 0 : n - 1;
      if (pile[i] > EDGE) { spill[side] += pile[i] - EDGE; pile[i] = EDGE; }
      if (spill[side] > 2.5) {
        spill[side] -= 2.5;
        debris.push({
          x: side === 0 ? rect.left - 1 : rect.right + 1,
          y: rect.top - EDGE,
          vx: (side === 0 ? -1 : 1) * (10 + Math.random() * 20),
          vy: 0,
          r: 1 + Math.random() * 1.2,
        });
      }
    }
  }

  function shakeOff() {
    const rect = posterRect();
    if (!rect) return;
    for (let i = 0; i < pile.length; i += 3) {
      const h = Math.max(pile[i], pile[i + 1] || 0, pile[i + 2] || 0);
      for (let y = 0; y < h; y += 3.5) {
        debris.push({
          x: rect.left + i * COL + Math.random() * COL * 3,
          y: rect.top - y - Math.random() * 2,
          vx: (Math.random() - 0.5) * 140,
          vy: -30 - Math.random() * 120,
          r: 1.2 + Math.random() * 2,
        });
      }
    }
    pile.fill(0);
    spill[0] = spill[1] = 0;
  }

  document.addEventListener('poster-wiggle', () => setTimeout(shakeOff, 120));

  function drawPile(rect) {
    let top = 0;
    for (let i = 0; i < pile.length; i++) if (pile[i] > top) top = pile[i];
    if (top < 0.3) return;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(rect.left, rect.top + 2);
    for (let i = 0; i < pile.length; i++) {
      ctx.lineTo(Math.min(rect.left + i * COL + COL / 2, rect.right), rect.top - pile[i]);
    }
    ctx.lineTo(rect.right, rect.top + 2);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, rect.top - top, 0, rect.top + 2);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#d6e4f5');
    ctx.shadowColor = 'rgba(0, 15, 50, 0.45)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    const t = now / 1000;
    const gust = 14 * Math.sin(t * 0.11) + 7 * Math.sin(t * 0.37 + 1.3) + 4 * Math.sin(t * 0.9 + 0.4);

    const rect = posterRect();
    const canLand = rect && !poster.classList.contains('wiggle');

    ctx.clearRect(0, 0, W, H);

    // Falling flakes (drawn in a few alpha groups for speed)
    const groups = [[], [], []];
    for (let k = 0; k < flakes.length; k++) {
      const f = flakes[k];
      const prevBottom = f.y + f.r;
      // Drag pulls the flake's speed towards (wind + its terminal fall speed);
      // solved exactly so it stays stable at any frame rate.
      const [wx, wy] = windAt(f, t, gust);
      const e = Math.exp(-f.k * dt);
      const tx = wx, ty = wy + G / f.k;
      f.vx = tx + (f.vx - tx) * e;
      f.vy = ty + (f.vy - ty) * e;
      f.x += f.vx * dt;
      f.y += f.vy * dt;

      if (canLand && f.x >= rect.left && f.x < rect.right) {
        const c = Math.min(pile.length - 1, ((f.x - rect.left) / COL) | 0);
        const surface = rect.top - pile[c];
        if (prevBottom <= surface + 1 && f.y + f.r >= surface) {
          deposit(c, f.r);
          flakes[k] = makeFlake(false);
          continue;
        }
      }
      if (f.y - f.r > H) { flakes[k] = makeFlake(false); continue; }
      if (f.x < -20) f.x += W + 40; else if (f.x > W + 20) f.x -= W + 40;
      groups[f.a < 0.65 ? 0 : f.a < 0.85 ? 1 : 2].push(f);
    }
    ctx.fillStyle = '#fff';
    const alphas = [0.55, 0.75, 0.95];
    for (let gi = 0; gi < 3; gi++) {
      ctx.globalAlpha = alphas[gi];
      ctx.beginPath();
      for (const f of groups[gi]) { ctx.moveTo(f.x + f.r, f.y); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); }
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Snow pile on the poster
    if (rect) {
      settle(rect);
      drawPile(rect);
    }

    // Snow falling off the poster
    if (debris.length) {
      ctx.beginPath();
      for (let k = debris.length - 1; k >= 0; k--) {
        const d = debris[k];
        const e = Math.exp(-CLUMP_DRAG * dt);
        const vt = CLUMP_G / CLUMP_DRAG;
        d.vy = vt + (d.vy - vt) * e;
        d.vx = gust * 0.3 + (d.vx - gust * 0.3) * e;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        if (d.y - d.r > H) { debris[k] = debris[debris.length - 1]; debris.pop(); continue; }
        ctx.moveTo(d.x + d.r, d.y);
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      }
      ctx.globalAlpha = 0.95;
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', resize);
  resize();
  requestAnimationFrame(frame);
})();
