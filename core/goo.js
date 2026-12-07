/* Gloo: soft-body jelly character — physics, expressions, accessories, props and particles.
   Coordinates are CSS pixels; the host sets the canvas transform. */
(function (SW) {
  const { TAU, clamp, lerp, rand } = SW;
  const N = 24,
    G = 1900;
  // expressions whose eyes or mouth animate on their own (spinning, sparkling, wobbling, chewing)
  const FAST_EXPR = { dizzy: 1, excited: 1, oops: 1, eat: 1 };

  const TINTS = {
    classic: {
      name: 'Classic',
      c: ['#f7efff', '#dcbcff', '#a873f7', '#7a3fe6'],
      deep: '#5420c2',
      glow: '170,110,255',
      sub: '255,130,240',
      line: '#3b1c86',
      blush: '255,110,180',
    },
    ocean: {
      name: 'Ocean',
      c: ['#f2fbff', '#bfe4ff', '#6fb0f7', '#3b70dc'],
      deep: '#2045b0',
      glow: '110,170,255',
      sub: '130,230,255',
      line: '#1c3c86',
      blush: '255,120,170',
    },
    berry: {
      name: 'Berry',
      c: ['#fff4fa', '#ffc6e6', '#f784c4', '#d6459a'],
      deep: '#a01e6c',
      glow: '255,120,200',
      sub: '255,180,220',
      line: '#861c5a',
      blush: '255,80,130',
    },
    mint: {
      name: 'Mint',
      c: ['#f4fffa', '#c4ffe6', '#6fe0b4', '#2fa880'],
      deep: '#16765a',
      glow: '90,230,180',
      sub: '210,255,150',
      line: '#145a46',
      blush: '255,120,150',
    },
    sunset: {
      name: 'Sunset',
      c: ['#fff9f0', '#ffdcb0', '#ffa66b', '#e8683a'],
      deep: '#b23d18',
      glow: '255,160,90',
      sub: '255,225,120',
      line: '#86361c',
      blush: '255,80,110',
    },
    midnight: {
      name: 'Midnight',
      c: ['#ecebff', '#9a97f4', '#5753cc', '#2c2994'],
      deep: '#16136a',
      glow: '120,110,255',
      sub: '190,150,255',
      line: '#0f0d40',
      blush: '255,120,200',
    },
  };

  /* ---------- painted art (core/art/*.png). Falls back to the drawn-in-code body until loaded. ---------- */
  const ART = { ready: false, img: {}, cache: {}, base: 'core/art/' };
  (function () {
    const cs = document.currentScript;
    if (cs && cs.src) ART.base = cs.src.replace(/goo\.js(\?.*)?$/, 'art/');
    const names = ['body', 'lounge', 'arm', 'puddle'];
    let n = 0;
    names.forEach((k) => {
      const im = new Image();
      im.onload = () => {
        if (++n === names.length) ART.ready = true;
      };
      im.src = ART.base + 'goo_' + k + '.png';
      ART.img[k] = im;
    });
  })();
  const TINTFX = {
    classic: null,
    ocean: { h: -45, s: 1, b: 1.02 },
    berry: { h: 55, s: 1.05, b: 1.06 },
    mint: { h: -112, s: 0.85, b: 1.12 },
    sunset: { h: 122, s: 1.15, b: 1.06 },
    midnight: { h: -18, s: 1.1, b: 0.55 },
  };
  function hueMat(deg) {
    const a = (deg * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a);
    return [
      0.213 + c * 0.787 - s * 0.213,
      0.715 - c * 0.715 - s * 0.715,
      0.072 - c * 0.072 + s * 0.928,
      0.213 - c * 0.213 + s * 0.143,
      0.715 + c * 0.285 + s * 0.14,
      0.072 - c * 0.072 - s * 0.283,
      0.213 - c * 0.213 - s * 0.787,
      0.715 - c * 0.715 + s * 0.715,
      0.072 + c * 0.928 + s * 0.072,
    ];
  }
  ART.get = function (name, tint) {
    const im = ART.img[name],
      fx = TINTFX[tint];
    if (!fx) return { src: im };
    const key = name + ':' + tint;
    if (ART.cache[key]) return ART.cache[key];
    let out;
    try {
      const cv = document.createElement('canvas');
      cv.width = im.naturalWidth;
      cv.height = im.naturalHeight;
      const g = cv.getContext('2d');
      g.drawImage(im, 0, 0);
      const d = g.getImageData(0, 0, cv.width, cv.height),
        p = d.data,
        M = hueMat(fx.h);
      for (let i = 0; i < p.length; i += 4) {
        if (!p[i + 3]) continue;
        let r = p[i],
          gg = p[i + 1],
          b = p[i + 2];
        let R = M[0] * r + M[1] * gg + M[2] * b,
          G = M[3] * r + M[4] * gg + M[5] * b,
          B = M[6] * r + M[7] * gg + M[8] * b;
        const L = 0.2126 * R + 0.7152 * G + 0.0722 * B;
        R = L + (R - L) * fx.s;
        G = L + (G - L) * fx.s;
        B = L + (B - L) * fx.s;
        p[i] = R * fx.b;
        p[i + 1] = G * fx.b;
        p[i + 2] = B * fx.b;
      }
      g.putImageData(d, 0, 0);
      out = { src: cv };
    } catch (e) {
      out = { src: im, filter: `hue-rotate(${fx.h}deg) saturate(${fx.s}) brightness(${fx.b})` };
    }
    return (ART.cache[key] = out);
  };
  SW.GooArt = ART;
  function restOutline(r) {
    const o = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU,
        s = Math.sin(a),
        co = Math.cos(a),
        bot = s > 0;
      o.push({ x: co * r * (bot ? 1.12 + 0.22 * s : 1.12), y: bot ? r * Math.pow(s, 0.8) : s * r * 0.9 });
    }
    return o;
  }
  function extentAt(P, yq) {
    let l = 1e9,
      rr = -1e9;
    for (let i = 0; i < P.length; i++) {
      const A = P[i],
        B = P[(i + 1) % P.length];
      if ((A.y - yq) * (B.y - yq) <= 0 && A.y !== B.y) {
        const x = A.x + ((B.x - A.x) * (yq - A.y)) / (B.y - A.y);
        if (x < l) l = x;
        if (x > rr) rr = x;
      }
    }
    return l < rr ? { l, r: rr } : null;
  }

  class Gloo {
    constructor(o = {}) {
      this.x = o.x || 200;
      this.y = o.y || 200;
      this.vx = 0;
      this.vy = 0;
      this.scale = o.scale || 1;
      this.r = 38 * this.scale;
      this.ground = o.ground || 400;
      this.minX = 0;
      this.maxX = 800;
      this.ceil = -1e9;
      this.onGround = false;
      this.held = null;
      this.hold = { x: 0, y: 0 };
      this.face = 1;
      this.sq = 0;
      this.sqV = 0;
      this.sqBase = 0;
      this.lean = 0;
      this.leanV = 0;
      this.t = 0;
      this.blinkT = 2;
      this.blink = 0;
      this.expr = 'neutral';
      this.exprT = 0;
      this.baseExpr = 'neutral';
      this.look = null;
      this.lookX = 0;
      this.lookY = 0;
      this.tint = 'classic';
      this.wear = { hat: null, face: null, neck: null };
      this.prop = null;
      this.propT = 0;
      this.desk = false;
      this.walkTarget = null;
      this.walkSpeed = 120;
      this.parts = [];
      this.onLand = null;
      this.spin = 0;
      this.flip = 0;
      this.pts = [];
      for (let i = 0; i < N; i++) this.pts.push({ x: 0, y: 0, vx: 0, vy: 0 });
      this.pvx = 0;
      this.pvy = 0;
      this.armPose = 'rest';
      this.armT = 0;
      this.armDir = -1;
      this.arms = [
        { x: -this.r, y: this.r * 0.6, vx: 0, vy: 0 },
        { x: this.r, y: this.r * 0.6, vx: 0, vy: 0 },
      ];
      this.ripples = [];
      this.rippleT = 0;
      this.lounge = 0;
      this.loungeT = 0;
      // idle life (breathing, glancing about, puddle ripples): 1 = full. The host eases it to 0 while nobody's around
      // (or with reduced motion), so a resting Gloo needs no frames at all; it eases back the moment you return.
      this.ambient = 1;
      this.ambientTarget = 1;
      this.resetShape();
    }
    setScale(s) {
      this.scale = s;
      this.r = 38 * s;
      this.resetShape();
    }
    resetShape() {
      this._rest = restOutline(this.r);
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU;
        this.pts[i].x = Math.cos(a) * this.r;
        this.pts[i].y = Math.sin(a) * this.r;
        this.pts[i].vx = this.pts[i].vy = 0;
      }
    }
    setExpr(e, dur = 0) {
      this.expr = e;
      this.exprT = dur;
    }
    pose(p, dur = 1.5, dir) {
      this.armPose = p;
      this.armT = dur;
      if (dir) this.armDir = dir;
    }
    impulse(sq) {
      this.sqV += sq;
    }
    hop(vx, vy) {
      if (!this.onGround && !this.held) return false;
      this.vy = vy;
      this.vx = vx;
      this.onGround = false;
      this.sqV -= 2.2;
      return true;
    }
    walkTo(x, speed = 120) {
      this.walkTarget = clamp(x, this.minX + this.r, this.maxX - this.r);
      this.walkSpeed = speed;
    }
    get bottom() {
      return this.y + this.r;
    }
    get top() {
      let m = 0;
      for (const p of this.pts) if (p.y < m) m = p.y;
      return this.y + m;
    }
    contains(px, py, pad = 1.15) {
      const dx = px - this.x,
        dy = (py - this.y) / (1 - this.sq * 0.6);
      return dx * dx + dy * dy < this.r * pad * (this.r * pad);
    }

    /* True while anything about Gloo moves fast enough to need every display frame. False when Gloo only breathes,
       blinks, glances about and ripples its puddle: those are slow enough for the host to draw at a calmer rate. */
    restless() {
      if (this.held || !this.onGround || this.walkTarget != null || this.spin || this.parts.length || this.prop) return true;
      if (FAST_EXPR[this.expr] || this.armPose === 'up' || this.armPose === 'wave' || this.armPose === 'type') return true;
      const v = 8 * this.scale; // px/s: breathing moves the outline at up to ~4.5 px/s
      if (Math.abs(this.vx) > v || Math.abs(this.vy) > v || Math.abs(this.sqV) > 0.03 || Math.abs(this.leanV) > 0.03) return true;
      for (const p of this.pts) if (Math.abs(p.vx) > v || Math.abs(p.vy) > v) return true;
      for (const A of this.arms) if (Math.abs(A.vx) > v || Math.abs(A.vy) > v) return true;
      if (Math.abs(this._lookV || 0) > 0.15) return true; // eyes still turning toward something
      const lt = this.loungeT && !this.held && this.onGround && !this.desk ? 1 : 0;
      return Math.abs(lt - this.lounge) > 0.002;
    }
    /* True when nothing about Gloo is changing on screen: idle life eased out, no ripples, eyes open and settled. */
    still() {
      if (this.restless() || this.ripples.length || this.blink > 0 || Math.abs(this.ambient - this.ambientTarget) > 1e-3) return false;
      if (this.ambient > 0.001 || Math.abs(this._lookV || 0) > 0.01) return false;
      const v = 0.5 * this.scale;
      for (const p of this.pts) if (Math.abs(p.vx) > v || Math.abs(p.vy) > v) return false;
      return true;
    }
    // a cheap fingerprint of what draw() would show, to tell whether a resting Gloo needs redrawing
    fingerprint() {
      let h = 0;
      for (const p of this.pts) h = (h * 31 + Math.round(p.x * 4) * 7 + Math.round(p.y * 4)) | 0;
      for (const A of this.arms) h = (h * 31 + Math.round(A.x * 4) * 7 + Math.round(A.y * 4)) | 0;
      return [
        h,
        Math.round(this.x * 4),
        Math.round(this.y * 4),
        this.expr,
        this.blink > 0,
        Math.round(this.lookX * 40),
        Math.round(this.lookY * 40),
        this.armPose,
        this.parts.length,
        Math.round(this.lounge * 100),
        this.tint,
        JSON.stringify(this.wear),
        !!this.prop,
        this.desk,
        this.r,
      ].join('|');
    }

    update(dt) {
      this.t += dt;
      const r = this.r;
      if (this.held) {
        const k = 90,
          d = 12;
        this.vx += ((this.hold.x - this.x) * k - this.vx * d) * dt;
        this.vy += ((this.hold.y + r * 0.6 - this.y) * k - this.vy * d) * dt;
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.onGround = false;
        this.sqBase = -0.16;
      } else {
        this.vy += G * dt;
        if (this.walkTarget != null && this.onGround) {
          const dx = this.walkTarget - this.x;
          if (Math.abs(dx) < 9) {
            this.walkTarget = null;
            this.vx = 0;
          } else {
            this.face = Math.sign(dx);
            this.hop(this.face * Math.min(this.walkSpeed, Math.abs(dx) * 3.3), -260);
          }
        }
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        if (this.y + r > this.ground) {
          const hit = this.vy;
          this.y = this.ground - r;
          if (hit > 260) {
            this.sqV += Math.min(hit * 0.0024, 3.2);
            this.ripples.push({ t: 0, life: 1.4, s: Math.min(1.6, hit / 700) });
            if (this.onLand) this.onLand(hit);
          }
          this.vy = hit > 900 ? -hit * 0.32 : 0;
          this.onGround = this.vy === 0;
          if (this.onGround && this.walkTarget == null) this.vx *= Math.exp(-10 * dt);
          else if (this.onGround) this.vx *= Math.exp(-4 * dt);
        } else this.onGround = false;
        if (this.y - r < this.ceil) {
          this.y = this.ceil + r;
          this.vy = Math.abs(this.vy) * 0.3;
        }
        if (this.x - r < this.minX) {
          this.x = this.minX + r;
          this.vx = Math.abs(this.vx) * 0.5;
          this.sqV += 0.6;
        }
        if (this.x + r > this.maxX) {
          this.x = this.maxX - r;
          this.vx = -Math.abs(this.vx) * 0.5;
          this.sqV += 0.6;
        }
      }
      // squash spring + lean
      this.sqV += ((this.sqBase - this.sq) * 160 - this.sqV * 9) * dt;
      this.sq = clamp(this.sq + this.sqV * dt, -0.35, 0.45);
      const leanT = clamp(-this.vx / 900, -0.35, 0.35) + (this.held ? clamp(this.vx / 600, -0.4, 0.4) : 0);
      this.leanV += ((leanT - this.lean) * 120 - this.leanV * 10) * dt;
      this.lean += this.leanV * dt;
      // body points chase their rest shape; centre acceleration makes them lag (jiggle)
      const ax = (this.vx - this.pvx) / Math.max(dt, 1e-3),
        ay = (this.vy - this.pvy) / Math.max(dt, 1e-3);
      this.pvx = this.vx;
      this.pvy = this.vy;
      this.ambient += clamp(this.ambientTarget - this.ambient, -dt / 1.5, dt / 0.8);
      const br = 1 + 0.025 * this.ambient * Math.sin(this.t * (this.expr === 'sleep' ? 1.6 : 2.4));
      const rx = r * (1 + this.sq),
        ry = r * (1 - this.sq) * br;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU,
          p = this.pts[i],
          s = Math.sin(a),
          co = Math.cos(a),
          bot = s > 0;
        const tx = co * rx * (bot ? 1.12 + 0.22 * s : 1.12) + this.lean * r * Math.max(0, -s) * 0.8;
        const ty = (bot ? r * Math.pow(s, 0.8) * (1 - this.sq) : s * ry * 0.9) + this.sq * r + (1 - br) * r;
        p.vx += ((tx - p.x) * 260 - p.vx * 13 - clamp(ax, -6000, 6000) * 0.012) * dt;
        p.vy += ((ty - p.y) * 260 - p.vy * 13 - clamp(ay, -6000, 6000) * 0.012) * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (!this.held && this.y + p.y > this.ground) {
          p.y = this.ground - this.y;
          p.vy = 0;
        }
      }
      // arms: spring toward the current pose
      if (this.armT > 0) {
        this.armT -= dt;
        if (this.armT <= 0) this.armPose = 'rest';
      }
      const P = this.armPose,
        wv = Math.sin(this.t * 14),
        hr = this.held;
      for (let k = 0; k < 2; k++) {
        const sd = k ? 1 : -1,
          A = this.arms[k];
        let tx = sd * r * 1.02,
          ty = r * 0.62;
        if (hr) {
          tx = sd * r * 0.95;
          ty = r * 0.85;
        } else if (P === 'up') {
          tx = sd * r * 1.05;
          ty = -r * 0.35 + Math.sin(this.t * 12 + k) * r * 0.08;
        } else if (P === 'wave' && sd === this.armDir) {
          tx = sd * r * 1.12;
          ty = -r * 0.25 + wv * r * 0.18;
        } else if (P === 'point' && sd === this.armDir) {
          tx = sd * r * 1.22;
          ty = r * 0.05;
        } else if (P === 'hug') {
          tx = sd * r * 0.62;
          ty = r * 0.5;
        } else if (P === 'hold') {
          tx = sd * r * 0.5;
          ty = r * 0.55;
        } else if (P === 'type') {
          tx = sd * r * 0.62;
          ty = r * 0.62 + Math.sin(this.t * 18 + k * 2) * r * 0.05;
        }
        tx += this.lean * r * 0.3;
        const sqf = 1 + this.sq * 0.8;
        tx *= sqf;
        ty = ty * (1 - this.sq * 0.4) + this.sq * r * 0.3;
        A.vx += ((tx - A.x) * 220 - A.vx * 16) * dt;
        A.vy += ((ty - A.y) * 220 - A.vy * 16) * dt;
        A.x += A.vx * dt;
        A.y += A.vy * dt;
        if (!hr && this.y + A.y + r * 0.22 > this.ground) A.y = this.ground - this.y - r * 0.22;
      }
      // puddle ripples
      for (const q of this.ripples) q.t += dt;
      this.ripples = this.ripples.filter((q) => q.t < q.life);
      if (this.onGround && !this.held && this.ambient > 0.5) {
        this.rippleT -= dt * (1 + Math.min(3, Math.abs(this.vx) / 80));
        if (this.rippleT <= 0) {
          this.rippleT = rand(2.2, 4);
          this.ripples.push({ t: 0, life: 2.2, s: 0.5 });
        }
      }
      // blink
      this.blinkT -= dt;
      if (this.blinkT < 0) {
        this.blink = 0.13;
        this.blinkT = rand(1.8, 5);
        if (Math.random() < 0.2) this.blinkT = 0.25;
      }
      this.blink = Math.max(0, this.blink - dt);
      if (this.exprT > 0) {
        this.exprT -= dt;
        if (this.exprT <= 0) this.expr = this.baseExpr;
      }
      // eyes look toward target
      let lx = 0,
        ly = 0;
      if (this.look) {
        const dx = this.look.x - this.x,
          dy = this.look.y - this.y,
          d = Math.hypot(dx, dy) || 1;
        lx = (dx / d) * Math.min(1, d / 120);
        ly = (dy / d) * Math.min(1, d / 120);
      } else {
        lx = this.face * 0.25 + Math.sin(this.t * 0.7) * 0.15 * this.ambient;
        ly = 0.05;
      }
      const lx0 = this.lookX,
        ly0 = this.lookY;
      this.lookX = lerp(this.lookX, lx, Math.min(1, dt * 8));
      this.lookY = lerp(this.lookY, ly, Math.min(1, dt * 8));
      this._lookV = Math.max(Math.abs(this.lookX - lx0), Math.abs(this.lookY - ly0)) / Math.max(dt, 1e-3);
      if (this.spin) {
        this.flip += dt * 9;
        if (this.flip >= TAU) {
          this.flip = 0;
          this.spin = 0;
        }
      }
      this.propT += dt;
      {
        const lt = this.loungeT && !this.held && this.onGround && !this.desk ? 1 : 0;
        this.lounge += (lt - this.lounge) * Math.min(1, dt * (lt ? 5 : 16));
      }
      this.updParts(dt);
    }

    /* ---------------- particles ---------------- */
    emit(k, n = 1, o = {}) {
      for (let i = 0; i < n; i++) {
        this.parts.push(
          Object.assign(
            {
              k,
              x: this.x + rand(-this.r * 0.6, this.r * 0.6),
              y: this.top + rand(-6, 6),
              vx: rand(-40, 40),
              vy: rand(-90, -40),
              life: rand(1, 1.6),
              t: 0,
              s: rand(0.8, 1.2),
              rot: rand(-0.4, 0.4),
              c: SW.pick(['#ff6fb5', '#ffd23f', '#7dff9a', '#6fd0ff', '#b98cff']),
            },
            typeof o === 'function' ? o(i) : o,
          ),
        );
      }
    }
    zing() {
      this.parts.push({ k: 'zing', x: this.x + this.r * 0.35, y: this.top - 4, vx: 0, vy: -10, life: 0.7, t: 0, s: 1, rot: 0.35 });
    }
    sparkleRing(n = 18) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU,
          rr = this.r * 1.35;
        this.parts.push({
          k: 'dot',
          x: this.x + Math.cos(a) * rr,
          y: this.y + Math.sin(a) * rr * 0.85,
          vx: Math.cos(a) * 40,
          vy: Math.sin(a) * 40 - 10,
          life: 1.4 + Math.random() * 0.4,
          t: 0,
          s: 1,
          rot: Math.random(),
          c: SW.pick(['#fff2a8', '#ffd23f', '#ffffff', '#d9c2ff']),
        });
      }
    }
    updParts(dt) {
      for (const p of this.parts) {
        p.t += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.k === 'confetti' || p.k === 'drop') {
          p.vy += 900 * dt;
          p.rot += dt * 8;
        } else if (p.k === 'zzz') {
          p.vx = Math.sin(p.t * 3) * 14 + 10;
        } else p.vy *= Math.pow(0.4, dt);
      }
      this.parts = this.parts.filter((p) => p.t < p.life);
    }
    drawParts(c) {
      for (const p of this.parts) {
        const a = clamp(1 - p.t / p.life, 0, 1) * Math.min(1, p.t * 8),
          s = p.s * this.scale;
        c.save();
        c.globalAlpha = a;
        c.translate(p.x, p.y);
        c.rotate(p.rot);
        if (p.k === 'heart') {
          c.fillStyle = '#ff5fa8';
          c.beginPath();
          c.moveTo(0, 5 * s);
          c.bezierCurveTo(-10 * s, -2 * s, -6 * s, -10 * s, 0, -5 * s);
          c.bezierCurveTo(6 * s, -10 * s, 10 * s, -2 * s, 0, 5 * s);
          c.fill();
          c.fillStyle = 'rgba(255,255,255,.6)';
          c.beginPath();
          c.arc(-3.5 * s, -4 * s, 1.6 * s, 0, TAU);
          c.fill();
        } else if (p.k === 'note') {
          c.fillStyle = '#7c5cff';
          c.beginPath();
          c.ellipse(0, 0, 4 * s, 3 * s, -0.4, 0, TAU);
          c.fill();
          c.fillRect(3 * s, -14 * s, 1.8 * s, 14 * s);
          c.fillRect(3 * s, -14 * s, 7 * s, 2.4 * s);
        } else if (p.k === 'zzz') {
          c.fillStyle = '#8a7cf0';
          c.font = `800 ${(12 + p.t * 6) * s}px -apple-system, "Segoe UI", system-ui, sans-serif`;
          c.fillText('z', 0, 0);
        } else if (p.k === 'spark') {
          c.fillStyle = '#fff2a8';
          c.beginPath();
          for (let i = 0; i < 8; i++) {
            const rr = i % 2 ? 2 * s : 7 * s,
              an = (i / 8) * TAU;
            c.lineTo(Math.cos(an) * rr, Math.sin(an) * rr);
          }
          c.fill();
        } else if (p.k === 'confetti') {
          c.fillStyle = p.c;
          c.fillRect(-4 * s, -2 * s, 8 * s, 4 * s);
        } else if (p.k === 'drop') {
          c.fillStyle = TINTS[this.tint].c[2];
          c.beginPath();
          c.arc(0, 0, 3.5 * s, 0, TAU);
          c.fill();
        } else if (p.k === 'sweat') {
          c.fillStyle = '#8fd4ff';
          c.beginPath();
          c.moveTo(0, -6 * s);
          c.quadraticCurveTo(5 * s, 2 * s, 0, 4 * s);
          c.quadraticCurveTo(-5 * s, 2 * s, 0, -6 * s);
          c.fill();
        } else if (p.k === 'mark') {
          c.fillStyle = '#ffd23f';
          c.strokeStyle = '#3b1c86';
          c.lineWidth = 3;
          c.font = `900 ${22 * s}px -apple-system, "Segoe UI", system-ui, sans-serif`;
          c.textAlign = 'center';
          c.strokeText(p.txt, 0, 0);
          c.fillText(p.txt, 0, 0);
        } else if (p.k === 'zing') {
          c.strokeStyle = '#ffd23f';
          c.lineCap = 'round';
          c.lineWidth = 3.2 * s;
          const g2 = Math.min(1, p.t * 6);
          for (const an of [-0.55, 0, 0.55]) {
            const ca = Math.cos(an - Math.PI / 2),
              sa = Math.sin(an - Math.PI / 2);
            c.beginPath();
            c.moveTo(ca * 8 * s, sa * 8 * s);
            c.lineTo(ca * (8 + 12 * g2) * s, sa * (8 + 12 * g2) * s);
            c.stroke();
          }
        } else if (p.k === 'dot') {
          c.fillStyle = p.c;
          c.shadowColor = p.c;
          c.shadowBlur = 8;
          c.beginPath();
          c.arc(0, 0, 2.6 * s * (0.6 + 0.4 * Math.sin(p.t * 20 + p.rot * 9)), 0, TAU);
          c.fill();
          c.shadowBlur = 0;
        } else if (p.k === 'crumb') {
          c.fillStyle = '#c98a4a';
          c.fillRect(-1.5 * s, -1.5 * s, 3 * s, 3 * s);
        }
        c.restore();
      }
    }

    /* ---------------- drawing ---------------- */
    path(c) {
      const P = this.pts,
        n = P.length;
      c.beginPath();
      const mx = (i) => this.x + (P[i % n].x + P[(i + 1) % n].x) / 2,
        my = (i) => this.y + (P[i % n].y + P[(i + 1) % n].y) / 2;
      c.moveTo(mx(n - 1), my(n - 1));
      for (let i = 0; i < n; i++) c.quadraticCurveTo(this.x + P[i].x, this.y + P[i].y, mx(i), my(i));
      c.closePath();
    }
    draw(c) {
      const r = this.r,
        T = TINTS[this.tint] || TINTS.classic,
        x = this.x,
        y = this.y,
        s = this.scale;
      c.save();
      if (this.spin) {
        c.translate(x, y);
        c.scale(Math.cos(this.flip), 1);
        c.translate(-x, -y);
      }
      this.drawPuddle(c, T);
      c.save();
      c.globalCompositeOperation = 'lighter';
      const hg = c.createRadialGradient(x, y, r * 0.5, x, y, r * 2);
      hg.addColorStop(0, `rgba(${T.glow},.26)`);
      hg.addColorStop(1, `rgba(${T.glow},0)`);
      c.fillStyle = hg;
      c.fillRect(x - r * 2.1, y - r * 2.1, r * 4.2, r * 4.2);
      c.restore();
      const deskOn = this.desk && this.walkTarget == null && this.onGround;
      if (deskOn) this.drawDeskBack(c);
      if (ART.ready) {
        this.drawArt(c, T);
        c.restore();
        return;
      }
      // gummy body
      this.path(c);
      const g = c.createRadialGradient(x - r * 0.3, y - r * 0.45, r * 0.05, x, y + r * 0.1, r * 1.4);
      g.addColorStop(0, T.c[0]);
      g.addColorStop(0.2, T.c[1]);
      g.addColorStop(0.5, T.c[2]);
      g.addColorStop(0.8, T.c[3]);
      g.addColorStop(1, T.deep);
      c.fillStyle = g;
      c.fill();
      c.save();
      this.path(c);
      c.clip();
      c.globalCompositeOperation = 'screen';
      const sg = c.createRadialGradient(x, y + r * 0.8, r * 0.05, x, y + r * 0.55, r * 1.05);
      sg.addColorStop(0, `rgba(${T.sub},.6)`);
      sg.addColorStop(1, `rgba(${T.sub},0)`);
      c.fillStyle = sg;
      c.fillRect(x - r * 1.6, y - r * 0.6, r * 3.2, r * 2);
      c.globalCompositeOperation = 'source-over';
      const dg = c.createRadialGradient(x + r * 0.6, y + r * 0.5, r * 0.1, x + r * 0.55, y + r * 0.45, r * 1.15);
      dg.addColorStop(0, 'rgba(25,5,80,.3)');
      dg.addColorStop(1, 'rgba(25,5,80,0)');
      c.fillStyle = dg;
      c.fillRect(x - r * 1.6, y - r * 1.6, r * 3.2, r * 3.2);
      this.path(c);
      c.strokeStyle = 'rgba(255,240,255,.32)';
      c.lineWidth = r * 0.18;
      c.stroke();
      this.path(c);
      c.strokeStyle = 'rgba(255,255,255,.4)';
      c.lineWidth = r * 0.05;
      c.stroke();
      c.fillStyle = 'rgba(255,255,255,.22)';
      for (let k = 0; k < 3; k++) {
        const bx = x + Math.sin(this.t * 0.4 + k * 2.1) * r * 0.45,
          by = y + r * (0.35 - k * 0.18) + Math.cos(this.t * 0.5 + k) * r * 0.08;
        c.beginPath();
        c.arc(bx, by, r * (0.035 + k * 0.012), 0, TAU);
        c.fill();
      }
      c.restore();
      this.path(c);
      c.strokeStyle = 'rgba(60,20,140,.22)';
      c.lineWidth = 1.2 * s;
      c.stroke();
      // specular highlights
      c.save();
      c.translate(x - r * 0.38, y - r * 0.5 + this.sq * r * 0.5);
      c.rotate(-0.55);
      c.scale(1, 0.52);
      const hl = c.createRadialGradient(0, 0, 0, 0, 0, r * 0.36);
      hl.addColorStop(0, 'rgba(255,255,255,.95)');
      hl.addColorStop(0.55, 'rgba(255,255,255,.55)');
      hl.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = hl;
      c.beginPath();
      c.arc(0, 0, r * 0.36, 0, TAU);
      c.fill();
      c.restore();
      c.fillStyle = 'rgba(255,255,255,.95)';
      c.beginPath();
      c.arc(x - r * 0.12, y - r * 0.74 + this.sq * r * 0.6, r * 0.045, 0, TAU);
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,.45)';
      c.lineWidth = r * 0.05;
      c.lineCap = 'round';
      c.beginPath();
      c.arc(x, y + this.sq * r * 0.3, r * 0.86, -0.55, -0.15);
      c.stroke();
      this.drawNeck(c, T);
      this.drawFace(c, T);
      this.drawFaceWear(c);
      this.drawHat(c);
      this.drawArms(c, T);
      this.drawProp(c);
      if (deskOn) this.drawDeskFront(c);
      c.restore();
    }
    drawArt(c, T) {
      const r = this.r,
        x = this.x,
        y = this.y,
        s = this.scale,
        k = (2.5 * r) / 600,
        L = this.lounge;
      // puddle
      if (!this.held) {
        const h = clamp((this.ground - this.bottom) / 160, 0, 1);
        if (h < 1) {
          const P = ART.get('puddle', this.tint),
            w = 700 * k * 1.0 * (1 + this.sq * 0.4) * (1 - h * 0.35),
            hh = 314 * k * 0.95 * (1 - h * 0.35);
          c.save();
          c.globalAlpha = 0.85 * (1 - h);
          if (P.filter) c.filter = P.filter;
          c.drawImage(P.src, x - w / 2, this.ground - hh * 0.56, w, hh);
          c.restore();
        }
        c.lineWidth = 1.4 * s;
        for (const q of this.ripples) {
          const kk = q.t / q.life,
            rr = r * 1.7 * (0.8 + kk * (0.6 + q.s));
          c.strokeStyle = `rgba(${T.glow},${(1 - kk) * 0.45})`;
          c.beginPath();
          c.ellipse(x, this.ground, rr, rr * 0.2, 0, 0, TAU);
          c.stroke();
        }
      }
      const deskOn = this.desk && this.walkTarget == null && this.onGround;
      if (deskOn) this.drawDeskBack(c);
      // arms sit behind the body so their inner ends tuck in
      if (L < 0.98) this.drawArtArms(c, 1 - L);
      if (L < 0.995) this.drawBodyStrips(c, ART.get('body', this.tint), 1 - L, k);
      if (L > 0.005) {
        const I = ART.get('lounge', this.tint),
          w = 640 * k * (1 + this.sq * 0.3),
          h = 340 * k * (1 - this.sq * 0.3);
        c.save();
        c.globalAlpha = L;
        if (I.filter) c.filter = I.filter;
        c.drawImage(I.src, x - w * (375 / 640), y + r - h * (333 / 340), w, h);
        c.restore();
      }
      this.drawNeck(c, T);
      this.drawFace(c, T);
      this.drawFaceWear(c);
      this.drawHat(c);
      this.drawProp(c);
      if (deskOn) this.drawDeskFront(c);
    }
    drawBodyStrips(c, I, alpha, k) {
      const P = this.pts,
        R = this._rest;
      let topC = 1e9,
        botC = -1e9;
      for (const p of P) {
        if (p.y < topC) topC = p.y;
        if (p.y > botC) botC = p.y;
      }
      let topR = 1e9,
        botR = -1e9;
      for (const p of R) {
        if (p.y < topR) topR = p.y;
        if (p.y > botR) botR = p.y;
      }
      const IW = 600,
        ROW0 = 9,
        ROW1 = 455,
        n = 30,
        w0 = IW * k,
        x = this.x,
        y = this.y;
      c.save();
      c.globalAlpha = alpha;
      if (I.filter) c.filter = I.filter;
      const bottom = y + botC,
        hs = (botC - topC) / (botR - topR);
      for (let i = 0; i < n; i++) {
        const sy0 = (i / n) * 464,
          sy1 = ((i + 1) / n) * 464,
          mid = (sy0 + sy1) / 2;
        const v = clamp((mid - ROW0) / (ROW1 - ROW0), 0.02, 0.98);
        const er = extentAt(R, topR + v * (botR - topR)),
          ec = extentAt(P, topC + v * (botC - topC));
        let f = 1,
          cx = 0;
        if (er && ec) {
          f = clamp((ec.r - ec.l) / (er.r - er.l), 0.6, 1.6);
          cx = (ec.r + ec.l) / 2 - (er.r + er.l) / 2;
        }
        const dy0 = bottom - (ROW1 - sy0) * k * hs,
          dy1 = bottom - (ROW1 - sy1) * k * hs,
          dw = w0 * f;
        const pad = i ? 1 : 0,
          pd = ((dy1 - dy0) / (sy1 - sy0)) * pad;
        c.drawImage(I.src, 0, sy0 - pad, IW, sy1 - sy0 + pad, x + cx - dw / 2, dy0 - pd, dw, dy1 - dy0 + pd + 0.6);
      }
      c.restore();
    }
    drawArtArms(c, alpha) {
      const r = this.r,
        A = ART.get('arm', this.tint),
        w = r * 0.78,
        h = (w * 196) / 256;
      c.save();
      c.globalAlpha = alpha;
      if (A.filter) c.filter = A.filter;
      for (let k = 0; k < 2; k++) {
        const sd = k ? 1 : -1,
          P = this.arms[k],
          ax = this.x + P.x + sd * r * 0.1,
          ay = this.y + P.y,
          sx = this.x + sd * r * 0.55,
          sy = this.y + r * 0.35;
        const ang = Math.atan2(ay - sy, ax - sx);
        c.save();
        c.translate(ax, ay);
        if (sd < 0) {
          c.rotate(ang - Math.PI);
        } else {
          c.rotate(ang);
          c.scale(-1, 1);
        }
        c.drawImage(A.src, -w * 0.3, -h / 2, w, h);
        c.restore();
      }
      c.restore();
    }
    drawPuddle(c, T) {
      if (this.held) return;
      const h = clamp((this.ground - this.bottom) / 160, 0, 1);
      if (h >= 1) return;
      const x = this.x,
        gy = this.ground,
        w = this.r * (1.6 + this.sq * 0.6) * (1 - h * 0.4),
        a = 1 - h,
        s = this.scale;
      c.save();
      c.fillStyle = `rgba(20,8,60,${0.16 * a})`;
      c.beginPath();
      c.ellipse(x, gy + 1, w * 0.75, w * 0.12, 0, 0, TAU);
      c.fill();
      const g = c.createRadialGradient(x, gy, 0, x, gy, w);
      g.addColorStop(0, `rgba(${T.glow},${0.6 * a})`);
      g.addColorStop(0.5, `rgba(${T.glow},${0.22 * a})`);
      g.addColorStop(1, `rgba(${T.glow},0)`);
      c.translate(x, gy);
      c.scale(1, 0.2);
      c.fillStyle = g;
      c.beginPath();
      c.arc(0, 0, w, 0, TAU);
      c.fill();
      c.restore();
      c.lineWidth = 1.6 * s;
      for (const q of this.ripples) {
        const k = q.t / q.life,
          rr = w * (0.75 + k * (0.6 + q.s));
        c.strokeStyle = `rgba(${T.glow},${(1 - k) * 0.55 * a})`;
        c.beginPath();
        c.ellipse(x, gy, rr, rr * 0.2, 0, 0, TAU);
        c.stroke();
      }
    }
    drawArms(c, T) {
      const r = this.r,
        s = this.scale;
      for (const A of this.arms) {
        const ax = this.x + A.x,
          ay = this.y + A.y,
          w = r * 0.27,
          h = r * 0.22;
        const g = c.createRadialGradient(ax - w * 0.35, ay - h * 0.4, w * 0.05, ax, ay, w * 1.2);
        g.addColorStop(0, T.c[0]);
        g.addColorStop(0.35, T.c[1]);
        g.addColorStop(0.8, T.c[2]);
        g.addColorStop(1, T.c[3]);
        c.fillStyle = g;
        c.beginPath();
        c.ellipse(ax, ay, w, h, A.x < 0 ? 0.35 : -0.35, 0, TAU);
        c.fill();
        c.strokeStyle = 'rgba(60,20,140,.3)';
        c.lineWidth = 1.1 * s;
        c.stroke();
        c.fillStyle = 'rgba(255,255,255,.75)';
        c.beginPath();
        c.ellipse(ax - w * 0.3, ay - h * 0.35, w * 0.28, h * 0.18, -0.4, 0, TAU);
        c.fill();
      }
    }
    faceFrame() {
      const r = this.r,
        fx = 1 + this.sq * 0.55,
        fy = 1 - this.sq * 0.55,
        L = ART.ready ? this.lounge : 0;
      const cy = this.y - r * (ART.ready ? 0.02 : 0.06) + this.sq * r * 0.35 + this.lookY * r * 0.05;
      return {
        cx: this.x + this.lean * r * 0.35 * (1 - L) + this.lookX * r * 0.08,
        cy: cy + (this.ground - r * 0.62 - cy) * L,
        fx: fx * (1 - L * 0.1),
        fy: fy * (1 - L * 0.15),
        r: ART.ready ? r * 1.14 : r,
      };
    }
    drawFace(c, T) {
      const { cx, cy, fx, fy, r } = this.faceFrame(),
        s = this.scale,
        ink = '#1a1238';
      const ex = r * 0.32 * fx,
        ey = -r * 0.08 * fy,
        lx = this.lookX * r * 0.07,
        ly = this.lookY * r * 0.06;
      let e = this.expr;
      const blink = this.blink > 0 && !['happy', 'sleep', 'love', 'dizzy'].includes(e);
      c.save();
      c.translate(cx, cy);
      const blush = ['happy', 'love', 'excited', 'wink', 'petted', 'eat', 'proud'].includes(e);
      if (blush || e === 'neutral') {
        for (const sx of [-1, 1]) {
          const bx = sx * r * 0.5 * fx,
            by = r * 0.14;
          const bg = c.createRadialGradient(bx, by, 0, bx, by, r * 0.17);
          bg.addColorStop(0, `rgba(${T.blush},${blush ? 0.65 : 0.35})`);
          bg.addColorStop(1, `rgba(${T.blush},0)`);
          c.fillStyle = bg;
          c.beginPath();
          c.ellipse(bx, by, r * 0.17, r * 0.11, 0, 0, TAU);
          c.fill();
        }
      }
      c.lineCap = 'round';
      c.lineJoin = 'round';
      const oval = (x, y, w, h) => {
        c.fillStyle = ink;
        c.beginPath();
        c.ellipse(x, y, w, h, 0, 0, TAU);
        c.fill();
        c.fillStyle = '#fff';
        c.beginPath();
        c.ellipse(x - w * 0.3, y - h * 0.38, w * 0.38, h * 0.3, 0, 0, TAU);
        c.fill();
        c.beginPath();
        c.arc(x + w * 0.3, y + h * 0.35, w * 0.16, 0, TAU);
        c.fill();
      };
      const arc = (x, y, w, up) => {
        c.strokeStyle = ink;
        c.lineWidth = 3.2 * s;
        c.beginPath();
        if (up) c.arc(x, y + w * 0.4, w, Math.PI * 1.15, Math.PI * 1.85);
        else c.arc(x, y - w * 0.5, w, Math.PI * 0.15, Math.PI * 0.85);
        c.stroke();
      };
      for (const sd of [-1, 1]) {
        const x = sd * ex + lx,
          y = ey + ly,
          w = r * 0.12,
          h = r * 0.17;
        if (blink) {
          c.strokeStyle = ink;
          c.lineWidth = 3 * s;
          c.beginPath();
          c.moveTo(x - w, y);
          c.lineTo(x + w, y);
          c.stroke();
          continue;
        }
        switch (e) {
          case 'happy':
          case 'petted':
          case 'proud':
            arc(x, y, w * 1.1, true);
            break;
          case 'sleep':
            arc(x, y + h * 0.3, w * 1.05, false);
            break;
          case 'sleepy':
            c.save();
            c.beginPath();
            c.rect(x - w * 1.5, y - h * 0.05, w * 3, h * 2);
            c.clip();
            oval(x, y, w, h);
            c.restore();
            c.strokeStyle = ink;
            c.lineWidth = 2.6 * s;
            c.beginPath();
            c.moveTo(x - w * 1.1, y - h * 0.05);
            c.lineTo(x + w * 1.1, y - h * 0.05);
            c.stroke();
            break;
          case 'love': {
            const k = w * 1.25;
            c.fillStyle = '#ff4f9a';
            c.beginPath();
            c.moveTo(x, y + k * 0.8);
            c.bezierCurveTo(x - k * 1.6, y - k * 0.2, x - k * 0.8, y - k * 1.4, x, y - k * 0.5);
            c.bezierCurveTo(x + k * 0.8, y - k * 1.4, x + k * 1.6, y - k * 0.2, x, y + k * 0.8);
            c.fill();
            c.fillStyle = 'rgba(255,255,255,.7)';
            c.beginPath();
            c.arc(x - k * 0.5, y - k * 0.45, k * 0.2, 0, TAU);
            c.fill();
            break;
          }
          case 'surprised':
            oval(x, y, w * 1.25, h * 1.25);
            break;
          case 'focus':
            oval(x, y + h * 0.1, w, h * 0.72);
            c.strokeStyle = ink;
            c.lineWidth = 2.4 * s;
            c.beginPath();
            c.moveTo(x - w * 1.1, y - h * 0.95 + (sd > 0 ? -2 : 0));
            c.lineTo(x + w * 1.1, y - h * 0.95 + (sd > 0 ? 0 : -2));
            c.stroke();
            break;
          case 'dizzy':
            c.strokeStyle = ink;
            c.lineWidth = 2.2 * s;
            c.beginPath();
            for (let k = 0; k < 26; k++) {
              const an = k * 0.55 + this.t * 8 * sd,
                rr = k * 0.42 * s;
              c.lineTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr);
            }
            c.stroke();
            break;
          case 'wink':
            if (sd < 0) oval(x, y, w, h);
            else arc(x, y, w * 1.05, true);
            break;
          case 'excited':
            oval(x, y, w * 1.15, h * 1.15);
            c.fillStyle = '#fff';
            c.beginPath();
            for (let k = 0; k < 8; k++) {
              const rr = k % 2 ? w * 0.18 : w * 0.55,
                an = (k / 8) * TAU + this.t * 2;
              c.lineTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr);
            }
            c.fill();
            break;
          case 'oops':
            oval(x, y, w, h);
            c.strokeStyle = ink;
            c.lineWidth = 2.2 * s;
            c.beginPath();
            c.moveTo(x - w * 1.0 * sd, y - h * 1.42);
            c.lineTo(x + w * 0.9 * sd, y - h * 1.12);
            c.stroke();
            break;
          default:
            oval(x, y, w, h);
        }
      }
      // mouth
      const my = r * 0.2 * fy + ly * 0.5,
        mx = lx * 0.6;
      c.strokeStyle = ink;
      c.fillStyle = ink;
      c.lineWidth = 2.8 * s;
      const open = (w, h) => {
        c.save();
        c.beginPath();
        c.moveTo(mx - w, my - h * 0.2);
        c.quadraticCurveTo(mx, my + h * 1.7, mx + w, my - h * 0.2);
        c.closePath();
        c.fillStyle = '#3d1252';
        c.fill();
        c.clip();
        c.fillStyle = '#ff6f9f';
        c.beginPath();
        c.ellipse(mx, my + h * 1.05, w * 0.62, h * 0.55, 0, 0, TAU);
        c.fill();
        c.restore();
        c.fillStyle = ink;
      };
      switch (e) {
        case 'happy':
        case 'excited':
        case 'love':
        case 'proud':
          open(r * 0.2, r * 0.15);
          break;
        case 'surprised':
          c.beginPath();
          c.ellipse(mx, my + r * 0.04, r * 0.07, r * 0.09, 0, 0, TAU);
          c.fill();
          break;
        case 'sleep':
          c.beginPath();
          c.ellipse(mx, my + r * 0.02, r * 0.045, r * 0.04 * (1 + 0.4 * Math.sin(this.t * 1.6)), 0, 0, TAU);
          c.fill();
          break;
        case 'eat': {
          const ch = Math.abs(Math.sin(this.t * 14));
          c.beginPath();
          c.ellipse(mx, my + r * 0.03, r * 0.11, r * 0.02 + r * 0.08 * ch, 0, 0, TAU);
          c.fill();
          break;
        }
        case 'focus':
          c.beginPath();
          c.moveTo(mx - r * 0.07, my + r * 0.02);
          c.lineTo(mx + r * 0.07, my + r * 0.02);
          c.stroke();
          break;
        case 'dizzy':
        case 'oops':
          c.beginPath();
          for (let k = 0; k <= 8; k++) {
            const xx = mx - r * 0.14 + k * r * 0.035;
            const yy = my + Math.sin(k * 1.6 + this.t * 6) * r * 0.025;
            k ? c.lineTo(xx, yy) : c.moveTo(xx, yy);
          }
          c.stroke();
          break;
        case 'sleepy':
          c.beginPath();
          c.arc(mx, my - r * 0.02, r * 0.07, 0.3, Math.PI - 0.3);
          c.stroke();
          break;
        case 'petted':
        case 'wink':
          c.beginPath();
          c.arc(mx - r * 0.06, my - r * 0.02, r * 0.06, 0.2, Math.PI - 0.2);
          c.arc(mx + r * 0.06, my - r * 0.02, r * 0.06, 0.2, Math.PI - 0.2);
          c.stroke();
          break;
        default:
          c.beginPath();
          c.arc(mx, my - r * 0.06, r * 0.11, 0.35, Math.PI - 0.35);
          c.stroke();
      }
      c.restore();
    }
    drawFaceWear(c) {
      const w = this.wear.face || (this.desk ? 'glasses' : null);
      if (!w) return;
      const { cx, cy, fx, fy, r } = this.faceFrame(),
        s = this.scale;
      const ex = r * 0.32 * fx,
        ey = -r * 0.08 * fy + this.lookY * r * 0.06,
        lx = this.lookX * r * 0.07;
      c.save();
      c.translate(cx + lx, cy + ey);
      if (w === 'glasses') {
        c.strokeStyle = '#3a2a1a';
        c.lineWidth = 2.6 * s;
        for (const sd of [-1, 1]) {
          c.fillStyle = 'rgba(220,240,255,.25)';
          c.beginPath();
          c.arc(sd * ex, 0, r * 0.2, 0, TAU);
          c.fill();
          c.stroke();
        }
        c.beginPath();
        c.moveTo(-ex + r * 0.2, -r * 0.03);
        c.quadraticCurveTo(0, -r * 0.09, ex - r * 0.2, -r * 0.03);
        c.stroke();
        c.beginPath();
        c.moveTo(-ex - r * 0.2, -r * 0.02);
        c.lineTo(-ex - r * 0.36, -r * 0.08);
        c.moveTo(ex + r * 0.2, -r * 0.02);
        c.lineTo(ex + r * 0.36, -r * 0.08);
        c.stroke();
      }
      if (w === 'shades') {
        c.fillStyle = '#1b1530';
        for (const sd of [-1, 1]) {
          c.beginPath();
          c.ellipse(sd * ex, r * 0.01, r * 0.21, r * 0.15, 0, 0, TAU);
          c.fill();
        }
        c.fillRect(-ex, -r * 0.06, ex * 2, r * 0.05);
        c.fillStyle = 'rgba(255,255,255,.5)';
        for (const sd of [-1, 1]) {
          c.beginPath();
          c.ellipse(sd * ex - r * 0.07, -r * 0.04, r * 0.06, r * 0.03, -0.4, 0, TAU);
          c.fill();
        }
      }
      c.restore();
    }
    topAnchor() {
      let m = 0,
        mi = 0;
      for (let i = 0; i < N; i++)
        if (this.pts[i].y < m) {
          m = this.pts[i].y;
          mi = i;
        }
      const L = ART.ready ? this.lounge : 0,
        ty = this.y + m;
      return {
        x: this.x + this.pts[mi].x * 0.5 + this.lean * this.r * 0.4 * (1 - L),
        y: ty + (this.ground - this.r * 1.36 - ty) * L,
        rot: this.lean * 0.5 * (1 - L),
      };
    }
    drawHat(c) {
      const h = this.wear.hat;
      if (!h) return;
      const a = this.topAnchor(),
        r = this.r,
        s = this.scale;
      c.save();
      c.translate(a.x, a.y + 3 * s);
      c.rotate(a.rot);
      c.lineJoin = 'round';
      if (h === 'bow') {
        c.translate(r * 0.42, 2 * s);
        c.rotate(0.3);
        c.fillStyle = '#ff6fb5';
        c.strokeStyle = '#a3245f';
        c.lineWidth = 2 * s;
        for (const sd of [-1, 1]) {
          c.beginPath();
          c.moveTo(0, 0);
          c.quadraticCurveTo(sd * 18 * s, -14 * s, sd * 20 * s, 0);
          c.quadraticCurveTo(sd * 18 * s, 12 * s, 0, 0);
          c.fill();
          c.stroke();
        }
        c.beginPath();
        c.arc(0, 0, 5 * s, 0, TAU);
        c.fillStyle = '#ff9fd0';
        c.fill();
        c.stroke();
      }
      if (h === 'leaf') {
        c.strokeStyle = '#2f7a2a';
        c.lineWidth = 3 * s;
        c.beginPath();
        c.moveTo(0, 2 * s);
        c.quadraticCurveTo(2 * s, -10 * s, 0, -16 * s);
        c.stroke();
        for (const sd of [-1, 1]) {
          c.fillStyle = sd < 0 ? '#6fcf4a' : '#8fe05a';
          c.beginPath();
          c.moveTo(0, -14 * s);
          c.quadraticCurveTo(sd * 16 * s, -30 * s, sd * 22 * s, -14 * s);
          c.quadraticCurveTo(sd * 10 * s, -8 * s, 0, -14 * s);
          c.fill();
          c.strokeStyle = '#2f7a2a';
          c.lineWidth = 1.6 * s;
          c.stroke();
        }
      }
      if (h === 'party') {
        c.fillStyle = '#ffd23f';
        c.strokeStyle = '#a3245f';
        c.lineWidth = 2 * s;
        c.beginPath();
        c.moveTo(-14 * s, 2 * s);
        c.lineTo(0, -38 * s);
        c.lineTo(14 * s, 2 * s);
        c.closePath();
        c.fill();
        c.stroke();
        c.save();
        c.clip();
        c.fillStyle = '#ff6fb5';
        for (let k = 0; k < 4; k++) c.fillRect(-20 * s, -32 * s + k * 10 * s, 40 * s, 4 * s);
        c.restore();
        c.beginPath();
        c.moveTo(-14 * s, 2 * s);
        c.lineTo(0, -38 * s);
        c.lineTo(14 * s, 2 * s);
        c.stroke();
        c.fillStyle = '#7dd3ff';
        c.beginPath();
        c.arc(0, -40 * s, 5 * s, 0, TAU);
        c.fill();
        c.stroke();
      }
      if (h === 'crown') {
        c.fillStyle = '#ffcc33';
        c.strokeStyle = '#9a6a10';
        c.lineWidth = 2 * s;
        c.beginPath();
        c.moveTo(-18 * s, 3 * s);
        c.lineTo(-20 * s, -16 * s);
        c.lineTo(-9 * s, -7 * s);
        c.lineTo(0, -22 * s);
        c.lineTo(9 * s, -7 * s);
        c.lineTo(20 * s, -16 * s);
        c.lineTo(18 * s, 3 * s);
        c.closePath();
        c.fill();
        c.stroke();
        for (const [x, y, col] of [
          [-10, -3, '#ff5d8a'],
          [0, -5, '#6fd0ff'],
          [10, -3, '#7dff9a'],
        ]) {
          c.fillStyle = col;
          c.beginPath();
          c.arc(x * s, y * s, 2.6 * s, 0, TAU);
          c.fill();
        }
      }
      if (h === 'beanie') {
        c.fillStyle = '#ff7a59';
        c.strokeStyle = '#8a2e1a';
        c.lineWidth = 2 * s;
        c.beginPath();
        c.ellipse(0, 4 * s, r * 0.62, r * 0.42, 0, Math.PI, 0);
        c.closePath();
        c.fill();
        c.stroke();
        c.fillStyle = '#ffd1c2';
        c.fillRect(-r * 0.66, 0, r * 1.32, 8 * s);
        c.strokeRect(-r * 0.66, 0, r * 1.32, 8 * s);
        c.fillStyle = '#fff';
        c.beginPath();
        c.arc(0, -r * 0.42, 7 * s, 0, TAU);
        c.fill();
        c.stroke();
      }
      if (h === 'headphones') {
        c.strokeStyle = '#2b2b45';
        c.lineWidth = 5 * s;
        c.beginPath();
        c.arc(0, r * 0.62, r * 0.78, Math.PI * 1.08, Math.PI * 1.92);
        c.stroke();
        for (const sd of [-1, 1]) {
          c.fillStyle = '#ff6fb5';
          c.beginPath();
          c.ellipse(sd * r * 0.82, r * 0.62, 7 * s, 12 * s, 0, 0, TAU);
          c.fill();
          c.strokeStyle = '#2b2b45';
          c.lineWidth = 2 * s;
          c.stroke();
        }
      }
      if (h === 'chef') {
        c.fillStyle = '#fff';
        c.strokeStyle = '#8888aa';
        c.lineWidth = 2 * s;
        c.beginPath();
        c.arc(-9 * s, -14 * s, 10 * s, 0, TAU);
        c.arc(9 * s, -14 * s, 10 * s, 0, TAU);
        c.arc(0, -20 * s, 11 * s, 0, TAU);
        c.fill();
        c.fillRect(-13 * s, -10 * s, 26 * s, 12 * s);
        c.strokeRect(-13 * s, -10 * s, 26 * s, 12 * s);
      }
      c.restore();
    }
    drawNeck(c) {
      const n = this.wear.neck;
      if (!n) return;
      const art = ART.ready,
        r = art ? this.r * 1.3 : this.r,
        s = this.scale,
        y = this.y + this.r * (art ? 0.6 : 0.5) * (1 - this.sq) + this.sq * this.r * 0.4;
      c.save();
      if (n === 'scarf') {
        c.fillStyle = '#ff5d6a';
        c.strokeStyle = '#8a1e2a';
        c.lineWidth = 2 * s;
        c.beginPath();
        c.ellipse(this.x, y, r * 0.86 * (1 + this.sq), 7 * s, 0, 0, TAU);
        c.fill();
        c.stroke();
        c.save();
        c.translate(this.x + r * 0.35, y + 4 * s);
        c.rotate(0.25 + Math.sin(this.t * 3) * 0.08 - this.lean);
        c.fillRect(-5 * s, 0, 10 * s, 20 * s);
        c.strokeRect(-5 * s, 0, 10 * s, 20 * s);
        c.restore();
        c.fillStyle = '#fff';
        for (let k = -2; k <= 2; k++) c.fillRect(this.x + k * 12 * s - 2 * s, y - 2 * s, 4 * s, 4 * s);
      }
      if (n === 'bowtie') {
        c.fillStyle = '#ff4f6a';
        c.strokeStyle = '#7a1424';
        c.lineWidth = 2 * s;
        c.translate(this.x, y + 2 * s);
        for (const sd of [-1, 1]) {
          c.beginPath();
          c.moveTo(0, 0);
          c.lineTo(sd * 13 * s, -8 * s);
          c.lineTo(sd * 13 * s, 8 * s);
          c.closePath();
          c.fill();
          c.stroke();
        }
        c.beginPath();
        c.arc(0, 0, 4 * s, 0, TAU);
        c.fill();
        c.stroke();
      }
      c.restore();
    }
    drawProp(c) {
      const p = this.prop;
      if (!p) return;
      const r = this.r,
        s = this.scale;
      if (p.k === 'food') {
        const left = clamp(1 - this.propT / (p.dur || 1.6), 0, 1);
        if (left <= 0) return;
        const x = this.x + this.face * r * 0.15,
          y = this.y + r * 0.32;
        c.save();
        c.translate(x, y);
        c.scale(0.4 + left * 0.6, 0.4 + left * 0.6);
        SW.drawFood(c, p.item, 0, 0, 11 * s);
        c.restore();
      }
      if (p.k === 'book' && !this.desk) {
        this.drawBook(c, this.x, this.y + r * 0.5, s);
      }
    }
    drawBook(c, x, y, s) {
      c.save();
      c.translate(x, y);
      c.fillStyle = '#5b3fb8';
      c.beginPath();
      c.moveTo(-26 * s, -4 * s);
      c.lineTo(0, 0);
      c.lineTo(26 * s, -4 * s);
      c.lineTo(26 * s, 12 * s);
      c.lineTo(0, 16 * s);
      c.lineTo(-26 * s, 12 * s);
      c.closePath();
      c.fill();
      c.fillStyle = '#fffaf0';
      c.beginPath();
      c.moveTo(-23 * s, -6 * s);
      c.quadraticCurveTo(-11 * s, -9 * s, 0, -3 * s);
      c.lineTo(0, 13 * s);
      c.quadraticCurveTo(-11 * s, 8 * s, -23 * s, 9 * s);
      c.closePath();
      c.fill();
      c.beginPath();
      c.moveTo(23 * s, -6 * s);
      c.quadraticCurveTo(11 * s, -9 * s, 0, -3 * s);
      c.lineTo(0, 13 * s);
      c.quadraticCurveTo(11 * s, 8 * s, 23 * s, 9 * s);
      c.closePath();
      c.fill();
      c.strokeStyle = 'rgba(80,70,140,.35)';
      c.lineWidth = 1.2 * s;
      for (let k = 0; k < 4; k++) {
        c.beginPath();
        c.moveTo(-19 * s, (-2 + k * 3.2) * s);
        c.lineTo(-4 * s, k * 3.2 * s);
        c.moveTo(4 * s, k * 3.2 * s);
        c.lineTo(19 * s, (-2 + k * 3.2) * s);
        c.stroke();
      }
      const ft = this.propT % 6;
      if (ft < 0.5) {
        const k = ft / 0.5;
        c.fillStyle = '#f3ecdf';
        c.beginPath();
        c.moveTo(0, -3 * s);
        c.quadraticCurveTo(lerp(18, -18, k) * s, (-14 + Math.sin(k * Math.PI) * -8) * s, lerp(23, -23, k) * s, -6 * s);
        c.lineTo(lerp(23, -23, k) * s, 9 * s);
        c.lineTo(0, 13 * s);
        c.closePath();
        c.fill();
      }
      c.restore();
    }
    drawDeskBack(c) {
      const s = this.scale,
        x = this.x,
        gy = this.ground;
      c.save();
      // lamp
      c.strokeStyle = '#4a3f8a';
      c.lineWidth = 3 * s;
      c.beginPath();
      c.moveTo(x + 66 * s, gy - 24 * s);
      c.lineTo(x + 74 * s, gy - 70 * s);
      c.lineTo(x + 56 * s, gy - 88 * s);
      c.stroke();
      c.fillStyle = '#ffcc4d';
      c.beginPath();
      c.moveTo(x + 44 * s, gy - 94 * s);
      c.lineTo(x + 62 * s, gy - 96 * s);
      c.lineTo(x + 56 * s, gy - 80 * s);
      c.closePath();
      c.fill();
      const lg = c.createRadialGradient(x + 44 * s, gy - 80 * s, 2, x + 30 * s, gy - 40 * s, 80 * s);
      lg.addColorStop(0, 'rgba(255,220,140,.45)');
      lg.addColorStop(1, 'rgba(255,220,140,0)');
      c.fillStyle = lg;
      c.fillRect(x - 60 * s, gy - 120 * s, 160 * s, 110 * s);
      c.restore();
    }
    drawDeskFront(c) {
      const s = this.scale,
        x = this.x,
        gy = this.ground;
      c.save();
      c.fillStyle = '#b07a4a';
      c.fillRect(x - 72 * s, gy - 24 * s, 148 * s, 8 * s);
      c.fillStyle = '#8a5a32';
      c.fillRect(x - 72 * s, gy - 16 * s, 148 * s, 3 * s);
      c.fillStyle = '#7a4e2a';
      c.fillRect(x - 66 * s, gy - 13 * s, 6 * s, 13 * s);
      c.fillRect(x + 64 * s, gy - 13 * s, 6 * s, 13 * s);
      this.drawBook(c, x - 46 * s, gy - 31 * s, s * 0.75);
      c.fillStyle = '#ff8fb8';
      c.fillRect(x + 46 * s, gy - 38 * s, 13 * s, 14 * s);
      c.fillStyle = '#ffd23f';
      c.fillRect(x + 48 * s, gy - 48 * s, 3 * s, 12 * s);
      c.fillStyle = '#6fd0ff';
      c.fillRect(x + 54 * s, gy - 46 * s, 3 * s, 10 * s);
      c.restore();
    }
  }

  // food items, shared by Gloo and the hosts' treat trays
  SW.FOODS = { cookie: 'Star cookie', berry: 'Glow berry', jelly: 'Jelly cube', cake: 'Tiny cake' };
  SW.drawFood = function (c, item, x, y, r) {
    c.save();
    c.translate(x, y);
    if (item === 'cookie') {
      c.fillStyle = '#e0a35c';
      c.beginPath();
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 ? r * 0.55 : r,
          a = (i / 10) * SW.TAU - Math.PI / 2;
        c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      c.closePath();
      c.fill();
      c.strokeStyle = '#8a5a2a';
      c.lineWidth = r * 0.12;
      c.stroke();
      c.fillStyle = '#5a3418';
      for (const [a, b] of [
        [-0.2, -0.2],
        [0.25, 0.1],
        [-0.1, 0.3],
      ]) {
        c.beginPath();
        c.arc(a * r, b * r, r * 0.1, 0, SW.TAU);
        c.fill();
      }
    }
    if (item === 'berry') {
      const g = c.createRadialGradient(-r * 0.3, -r * 0.3, 1, 0, 0, r);
      g.addColorStop(0, '#ffd0f0');
      g.addColorStop(0.4, '#ff5fb0');
      g.addColorStop(1, '#a3246a');
      c.fillStyle = g;
      c.beginPath();
      c.arc(0, r * 0.1, r * 0.85, 0, SW.TAU);
      c.fill();
      c.fillStyle = '#4caf50';
      c.beginPath();
      c.ellipse(-r * 0.2, -r * 0.75, r * 0.4, r * 0.18, -0.5, 0, SW.TAU);
      c.ellipse(r * 0.2, -r * 0.75, r * 0.4, r * 0.18, 0.5, 0, SW.TAU);
      c.fill();
    }
    if (item === 'jelly') {
      c.fillStyle = 'rgba(120,230,200,.9)';
      c.beginPath();
      c.roundRect ? c.roundRect(-r * 0.8, -r * 0.7, r * 1.6, r * 1.5, r * 0.3) : c.rect(-r * 0.8, -r * 0.7, r * 1.6, r * 1.5);
      c.fill();
      c.strokeStyle = '#1f8a6a';
      c.lineWidth = r * 0.1;
      c.stroke();
      c.fillStyle = 'rgba(255,255,255,.7)';
      c.fillRect(-r * 0.55, -r * 0.5, r * 0.25, r * 0.6);
    }
    if (item === 'cake') {
      c.fillStyle = '#ffe2b8';
      c.fillRect(-r * 0.8, -r * 0.2, r * 1.6, r * 0.9);
      c.fillStyle = '#ff8fc0';
      c.beginPath();
      c.ellipse(0, -r * 0.2, r * 0.85, r * 0.3, 0, 0, SW.TAU);
      c.fill();
      c.fillStyle = '#ff3b5c';
      c.beginPath();
      c.arc(0, -r * 0.55, r * 0.22, 0, SW.TAU);
      c.fill();
      c.strokeStyle = '#a3546a';
      c.lineWidth = r * 0.08;
      c.strokeRect(-r * 0.8, -r * 0.2, r * 1.6, r * 0.9);
    }
    c.restore();
  };
  SW.TINTS = TINTS;
  SW.Gloo = Gloo;
})(window.SW);
