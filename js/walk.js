/* 横視点の地形と多脚歩行 */
(function (root) {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeTerrain(seed, len) {
    const rng = mulberry32(seed);
    const step = 12;
    const hs = [];
    let h = 0;
    for (let x = 0; x <= len + 80; x += step) {
      h += (rng() - 0.48) * 7;
      h = clamp(h, -36, 42);
      if (x < 180) h *= x / 180;
      hs.push(h);
    }
    return { seed, len, step, hs, base: 430 };
  }

  function groundAt(terrain, x) {
    const t = terrain;
    const i = clamp(x / t.step, 0, t.hs.length - 1.001);
    const i0 = i | 0;
    const f = i - i0;
    const h = lerp(t.hs[i0], t.hs[Math.min(i0 + 1, t.hs.length - 1)], f);
    return t.base + h;
  }

  function slopeAt(terrain, x) {
    return (groundAt(terrain, x + 8) - groundAt(terrain, x - 8)) / 16;
  }

  function legLayout(n) {
    const legs = [];
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1);
      legs.push({
        ox: lerp(-26, 26, t),
        depth: i % 2,
        group: i % 2,
      });
    }
    return legs;
  }

  function createWalker(opt) {
    const n = opt.n;
    const layout = legLayout(n);
    const ride = opt.ride || 34;
    const w = {
      x: opt.x,
      y: 0,
      vx: 0,
      vy: 0,
      facing: opt.facing || 1,
      n,
      ride,
      stride: opt.stride || 28,
      stepDur: opt.stepDur || 0.16,
      upper: opt.upper || 18,
      lower: opt.lower || 20,
      bodyW: opt.bodyW || 34,
      bodyH: opt.bodyH || 16,
      angle: 0,
      gait: 0,
      airborne: false,
      legs: [],
    };
    layout.forEach((L, i) => {
      w.legs.push({
        i,
        ox: L.ox,
        depth: L.depth,
        group: L.group,
        hp: opt.legHp ? opt.legHp[i] : 20,
        footX: opt.x + L.ox,
        footY: 0,
        stepping: false,
        t: 0,
        fromX: 0,
        fromY: 0,
        toX: 0,
        toY: 0,
      });
    });
    return w;
  }

  function plantAll(w, terrain) {
    w.legs.forEach((leg) => {
      leg.footX = w.x + leg.ox * w.facing;
      leg.footY = groundAt(terrain, leg.footX);
      leg.stepping = false;
    });
    const gy = groundAt(terrain, w.x);
    w.y = gy - w.ride;
    w.vy = 0;
  }

  function solveIK(hx, hy, fx, fy, l1, l2, bend) {
    let dx = fx - hx;
    let dy = fy - hy;
    let d = Math.hypot(dx, dy) || 0.001;
    const max = l1 + l2 - 0.4;
    if (d > max) {
      dx *= max / d;
      dy *= max / d;
      d = max;
      fx = hx + dx;
      fy = hy + dy;
    }
    const a = Math.atan2(dy, dx);
    const cos = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
    const knee = a + bend * Math.acos(cos);
    return {
      kx: hx + Math.cos(knee) * l1,
      ky: hy + Math.sin(knee) * l1,
      fx,
      fy,
    };
  }

  function hipOf(w, leg) {
    const c = Math.cos(w.angle);
    const s = Math.sin(w.angle);
    const lx = leg.ox * w.facing;
    const ly = 4;
    return { x: w.x + lx * c - ly * s, y: w.y + lx * s + ly * c };
  }

  function stepWalker(w, terrain, dt, wishVx, dust) {
    const alive = w.legs.filter((l) => l.hp > 0);
    w.vx = wishVx;
    w.x += w.vx * dt;
    w.gait += Math.abs(w.vx) * dt * 0.045;

    const stepping = w.legs.filter((l) => l.stepping && l.hp > 0).length;
    const maxSwing = Math.max(1, Math.ceil(alive.length / 2));

    w.legs.forEach((leg) => {
      if (leg.hp <= 0) {
        leg.footX = w.x + leg.ox * w.facing * 0.4;
        leg.footY = w.y + w.ride * 0.35;
        leg.stepping = false;
        return;
      }
      if (leg.stepping) {
        leg.t += dt / w.stepDur;
        const t = clamp(leg.t, 0, 1);
        const ease = t * t * (3 - 2 * t);
        leg.footX = lerp(leg.fromX, leg.toX, ease);
        const lift = Math.sin(t * Math.PI) * 16;
        leg.footY = lerp(leg.fromY, leg.toY, ease) - lift;
        if (t >= 1) {
          leg.stepping = false;
          leg.footX = leg.toX;
          leg.footY = groundAt(terrain, leg.footX);
          if (dust) dust.push({ x: leg.footX, y: leg.footY, life: 0.28 });
        }
        return;
      }
      const restX = w.x + leg.ox * w.facing + w.facing * 6;
      const dist = (leg.footX - restX) * w.facing;
      const tooFar = dist < -w.stride * 0.42 || Math.abs(leg.footX - restX) > w.stride * 0.85;
      if (tooFar && stepping < maxSwing) {
        const dir = w.vx === 0 ? w.facing : Math.sign(w.vx) || w.facing;
        leg.stepping = true;
        leg.t = 0;
        leg.fromX = leg.footX;
        leg.fromY = leg.footY;
        leg.toX = w.x + leg.ox * w.facing + dir * w.stride * 0.55;
        leg.toY = groundAt(terrain, leg.toX);
      } else {
        leg.footY = groundAt(terrain, leg.footX);
      }
    });

    const planted = w.legs.filter((l) => l.hp > 0 && !l.stepping);
    if (planted.length >= Math.max(2, Math.ceil(alive.length * 0.34))) {
      let sum = 0;
      planted.forEach((l) => { sum += l.footY; });
      const targetY = sum / planted.length - w.ride;
      w.y = lerp(w.y, targetY, clamp(dt * 10, 0, 1));
      w.vy = 0;
      w.airborne = false;
      const front = planted.filter((l) => l.ox * w.facing > 0);
      const back = planted.filter((l) => l.ox * w.facing <= 0);
      if (front.length && back.length) {
        const fy = front.reduce((s, l) => s + l.footY, 0) / front.length;
        const by = back.reduce((s, l) => s + l.footY, 0) / back.length;
        const fx = front.reduce((s, l) => s + l.footX, 0) / front.length;
        const bx = back.reduce((s, l) => s + l.footX, 0) / back.length;
        const want = Math.atan2(fy - by, fx - bx);
        w.angle = lerp(w.angle, want, clamp(dt * 8, 0, 1));
      }
    } else {
      w.airborne = true;
      w.vy += 980 * dt;
      w.y += w.vy * dt;
      const floor = groundAt(terrain, w.x) - w.ride * 0.55;
      if (w.y > floor) {
        w.y = floor;
        w.vy = 0;
      }
    }
  }

  function drawWalker(ctx, w, load, color) {
    const D = root.WF;
    const drawLeg = (leg) => {
      const hip = hipOf(w, leg);
      const bend = (leg.depth ? 1 : -1) * (w.facing >= 0 ? 1 : -1);
      const ik = solveIK(hip.x, hip.y, leg.footX, leg.footY, w.upper, w.lower, bend);
      const alive = leg.hp > 0;
      ctx.strokeStyle = alive ? (leg.depth ? "#9aa090" : "#d8d0bc") : "#5a4038";
      ctx.lineWidth = alive ? (leg.depth ? 3 : 4) : 2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(hip.x, hip.y);
      ctx.lineTo(ik.kx, ik.ky);
      ctx.lineTo(ik.fx, ik.fy);
      ctx.stroke();
      ctx.fillStyle = alive ? "#efe6d2" : "#5a4038";
      ctx.beginPath();
      ctx.arc(ik.fx, ik.fy, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#2a3328";
      ctx.beginPath();
      ctx.arc(ik.kx, ik.ky, 2.4, 0, Math.PI * 2);
      ctx.fill();
    };

    w.legs.filter((l) => l.depth).forEach(drawLeg);

    ctx.save();
    ctx.translate(w.x, w.y);
    ctx.rotate(w.angle);
    ctx.scale(w.facing, 1);
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath();
    ctx.ellipse(2, w.ride - 2, w.bodyW * 0.7, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.strokeStyle = "#1a211c";
    ctx.lineWidth = 2;
    roundRect(ctx, -w.bodyW / 2, -w.bodyH / 2, w.bodyW, w.bodyH, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#2f3a2c";
    ctx.fillRect(-w.bodyW / 2 + 4, -w.bodyH / 2 + 3, w.bodyW - 8, 4);
    if (load && load.armor === "spike") {
      ctx.strokeStyle = "#d8d0c0";
      for (let i = 0; i < 5; i++) {
        const x = -w.bodyW / 2 + 6 + i * 6;
        ctx.beginPath();
        ctx.moveTo(x, -w.bodyH / 2);
        ctx.lineTo(x + 2, -w.bodyH / 2 - 6);
        ctx.stroke();
      }
    }
    ctx.restore();

    w.legs.filter((l) => !l.depth).forEach(drawLeg);

    if (load) {
      drawGun(ctx, w, w.turret || 0, load.main, 16, "#d4a017");
      if (load.sub && load.sub !== "none") drawGun(ctx, w, w.subTurret || w.turret || 0, load.sub, 11, "#cfc6b0");
    }
  }

  function drawGun(ctx, w, ang, id, len, col) {
    ctx.save();
    ctx.translate(w.x, w.y - 4);
    ctx.rotate(ang);
    ctx.fillStyle = "#243028";
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col;
    const h = id === "cannon" || id === "rail" ? 5 : id === "flame" ? 6 : 3;
    ctx.fillRect(3, -h / 2, len + (id === "rail" ? 10 : 0), h);
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawTerrain(ctx, terrain, camX, viewW, viewH, act) {
    ctx.fillStyle = act.sky || "#1a2420";
    ctx.fillRect(camX, 0, viewW, viewH);
    ctx.fillStyle = act.hill || "#243028";
    ctx.beginPath();
    ctx.moveTo(camX, viewH);
    for (let x = camX; x <= camX + viewW; x += 10) {
      const y = 250 + Math.sin(x * 0.01) * 28 + Math.sin(x * 0.023) * 12;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(camX + viewW, viewH);
    ctx.fill();

    ctx.fillStyle = act.ground;
    ctx.beginPath();
    ctx.moveTo(camX, viewH);
    for (let x = camX; x <= camX + viewW + 12; x += 8) {
      ctx.lineTo(x, groundAt(terrain, x));
    }
    ctx.lineTo(camX + viewW, viewH);
    ctx.fill();
    ctx.strokeStyle = act.grid;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = camX; x <= camX + viewW + 12; x += 8) {
      const y = groundAt(terrain, x);
      if (x === camX) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  root.WF = root.WF || {};
  Object.assign(root.WF, {
    makeTerrain, groundAt, slopeAt, createWalker, plantAll, stepWalker, drawWalker, drawTerrain, hipOf,
  });
})(window);
