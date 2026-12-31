(() => {
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const scoreEl = document.getElementById("scoreVal");
  const gateEl = document.getElementById("gateVal");
  const machEl = document.getElementById("machVal");
  const bestEl = document.getElementById("bestVal");
  const muteBtn = document.getElementById("muteBtn");
  const overlay = document.getElementById("overlay");
  const ovTitle = document.getElementById("ovTitle");
  const ovSub = document.getElementById("ovSub");
  const playBtn = document.getElementById("playBtn");
  const adBtn = document.getElementById("adBtn");

  const THUMB_MODE = new URLSearchParams(location.search).get("thumb") === "1";
  let W = 1280, H = 720, dpr = 1;
  let state = "menu", score = 0, gates = 0, speed = 1.0, best = 0, muted = false, audioCtx = null, usedAd = false;

  const ship = { x: 0, y: 0.25 }; // normalized [-0.8..0.8]
  const keys = { left: false, right: false, up: false, down: false };
  let stars = [], objs = [], spawnTimer = 0;

  try { best = parseInt(localStorage.getItem("star_racer_best") || "0", 10) || 0; } catch (_) {}
  bestEl.textContent = String(best);

  function saveBest() {
    const s = Math.floor(score);
    if (s > best) {
      best = s;
      bestEl.textContent = String(best);
      try { localStorage.setItem("star_racer_best", String(best)); } catch (_) {}
    }
  }

  function initAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  }

  function sfx(type) {
    if (muted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.connect(g); g.connect(audioCtx.destination);
    if (type === "ring") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(1040, now + 0.12);
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.start(now); osc.stop(now + 0.15);
    } else if (type === "crash") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.25);
      g.gain.setValueAtTime(0.15, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.start(now); osc.stop(now + 0.27);
    }
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth || window.innerWidth || 1280;
    H = canvas.clientHeight || window.innerHeight || 720;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function initStars() {
    stars = [];
    for (let i = 0; i < 90; i++) {
      stars.push({ x: (Math.random() - 0.5) * 2.2, y: (Math.random() - 0.5) * 2.2, z: 0.1 + Math.random() * 2.4 });
    }
  }

  function spawnObj() {
    const isRing = Math.random() < 0.45;
    objs.push({
      x: (Math.random() - 0.5) * 1.15,
      y: (Math.random() - 0.5) * 0.85,
      z: 2.8,
      kind: isRing ? "ring" : "mine",
      r: isRing ? 0.24 : 0.16,
      hit: false
    });
  }

  function resetGame() {
    score = 0; gates = 0; speed = 1.0; usedAd = false;
    ship.x = 0; ship.y = 0.2;
    objs = []; spawnTimer = 0.4;
    syncHud();
  }

  function syncHud() {
    scoreEl.textContent = String(Math.floor(score));
    gateEl.textContent = String(gates);
    machEl.textContent = speed.toFixed(1);
  }

  function update(dt) {
    for (const s of stars) {
      s.z -= dt * (0.9 + speed * 0.55);
      if (s.z <= 0.05) { s.z = 2.5; s.x = (Math.random() - 0.5) * 2.2; s.y = (Math.random() - 0.5) * 2.2; }
    }
    if (state !== "playing") return;

    speed = Math.min(3.5, speed + dt * 0.045);
    score += dt * 45 * speed;

    const mv = 1.45 * dt;
    if (keys.left) ship.x -= mv;
    if (keys.right) ship.x += mv;
    if (keys.up) ship.y -= mv;
    if (keys.down) ship.y += mv;
    ship.x = Math.max(-0.78, Math.min(0.78, ship.x));
    ship.y = Math.max(-0.62, Math.min(0.62, ship.y));

    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnObj();
      spawnTimer = Math.max(0.24, 0.65 - speed * 0.11);
    }

    for (let i = objs.length - 1; i >= 0; i--) {
      const o = objs[i];
      o.z -= dt * (1.1 + speed * 0.55);
      if (!o.hit && o.z <= 0.34 && o.z >= 0.14) {
        const d = Math.hypot(ship.x - o.x, ship.y - o.y);
        if (o.kind === "ring" && d < o.r + 0.12) {
          o.hit = true;
          gates++;
          score += 200;
          sfx("ring");
        } else if (o.kind === "mine" && d < o.r + 0.08) {
          sfx("crash");
          state = "gameover";
          saveBest();
          ovTitle.textContent = "HULL BREACH!";
          ovSub.textContent = "Score: " + Math.floor(score) + "  |  Gates: " + gates + "  |  Best: " + best;
          playBtn.textContent = "RACE AGAIN";
          adBtn.classList.toggle("hidden", usedAd);
          overlay.classList.remove("hidden");
          if (window.PlayDeskAds) window.PlayDeskAds.onNaturalTransition();
          syncHud();
          return;
        }
      }
      if (o.z <= 0.06) objs.splice(i, 1);
    }
    syncHud();
  }

  function render() {
    ctx.fillStyle = "#050714";
    ctx.fillRect(0, 0, W, H);

    const cx = W * 0.5, cy = H * 0.5, fov = Math.min(W, H) * 0.55;

    for (const s of stars) {
      const sx = cx + (s.x / s.z) * fov;
      const sy = cy + (s.y / s.z) * fov;
      const sz = Math.max(1, 3.2 / s.z);
      ctx.fillStyle = "rgba(186, 230, 253, " + Math.min(1, 1.4 / s.z) + ")";
      ctx.fillRect(sx, sy, sz, sz);
    }

    const sorted = objs.slice().sort((a, b) => b.z - a.z);
    for (const o of sorted) {
      const sx = cx + (o.x / o.z) * fov;
      const sy = cy + (o.y / o.z) * fov;
      const sr = (o.r / o.z) * fov;
      if (o.kind === "ring") {
        ctx.strokeStyle = o.hit ? "#fde047" : "#34d399";
        ctx.lineWidth = Math.max(2, 7 / o.z);
        ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.fillStyle = "#f43f5e";
        ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#fda4af"; ctx.lineWidth = Math.max(1.5, 4 / o.z); ctx.stroke();
      }
    }

    const px = cx + ship.x * W * 0.42;
    const py = cy + ship.y * H * 0.42;
    ctx.save();
    ctx.translate(px, py);
    ctx.fillStyle = "#22d3ee";
    ctx.beginPath();
    ctx.moveTo(0, -18); ctx.lineTo(28, 16); ctx.lineTo(0, 8); ctx.lineTo(-28, 16); ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#ecfeff"; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = "#f472b6";
    ctx.beginPath(); ctx.arc(-10, 14, 5, 0, Math.PI * 2); ctx.arc(10, 14, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  window.addEventListener("keydown", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") keys.left = true;
    if (e.code === "ArrowRight" || e.code === "KeyD") keys.right = true;
    if (e.code === "ArrowUp" || e.code === "KeyW") keys.up = true;
    if (e.code === "ArrowDown" || e.code === "KeyS") keys.down = true;
  });
  window.addEventListener("keyup", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") keys.left = false;
    if (e.code === "ArrowRight" || e.code === "KeyD") keys.right = false;
    if (e.code === "ArrowUp" || e.code === "KeyW") keys.up = false;
    if (e.code === "ArrowDown" || e.code === "KeyS") keys.down = false;
  });
  canvas.addEventListener("pointermove", (e) => {
    if (state !== "playing") return;
    const r = canvas.getBoundingClientRect();
    ship.x = Math.max(-0.78, Math.min(0.78, ((e.clientX - r.left) / W - 0.5) * 1.9));
    ship.y = Math.max(-0.62, Math.min(0.62, ((e.clientY - r.top) / H - 0.5) * 1.6));
  });
  canvas.addEventListener("pointerdown", () => { initAudio(); });

  muteBtn.addEventListener("click", () => { muted = !muted; muteBtn.textContent = muted ? "MUTE" : "SFX"; });
  playBtn.addEventListener("click", () => { initAudio(); resetGame(); state = "playing"; overlay.classList.add("hidden"); });
  adBtn.addEventListener("click", () => {
    if (usedAd) return;
    const go = () => { usedAd = true; objs = []; state = "playing"; overlay.classList.add("hidden"); };
    if (window.PlayDeskAds) window.PlayDeskAds.requestRewarded(go, go); else go();
  });

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!THUMB_MODE) update(dt);
    render();
    requestAnimationFrame(loop);
  }

  window.addEventListener("resize", resize);
  resize();
  initStars();

  if (THUMB_MODE) {
    state = "playing";
    overlay.classList.add("hidden");
    score = 5420; gates = 16; speed = 2.4; ship.x = 0.05; ship.y = 0.28;
    objs = [
      { x: 0.0, y: -0.05, z: 0.75, kind: "ring", r: 0.26, hit: false },
      { x: -0.35, y: 0.12, z: 1.05, kind: "mine", r: 0.16, hit: false },
      { x: 0.40, y: -0.18, z: 1.25, kind: "mine", r: 0.16, hit: false },
      { x: 0.12, y: -0.08, z: 1.65, kind: "ring", r: 0.26, hit: false }
    ];
    syncHud();
  }

  requestAnimationFrame(loop);
})();
