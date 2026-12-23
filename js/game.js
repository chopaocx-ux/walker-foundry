(function () {
  const D = window.WF;
  const SAVE_META = "walker-foundry-meta";
  const SAVE_RUN = "walker-foundry-run";
  const SLOTS = ["chassis", "legs", "main", "sub", "armor", "engine", "module"];

  const $ = (id) => document.getElementById(id);
  const screens = ["sc-title", "sc-hangar", "sc-map", "sc-battle"];

  let meta = loadMeta();
  let run = null;
  let hangarFrom = "title";
  let slotPick = "chassis";
  let battle = null;
  let raf = 0;
  let lastT = 0;
  let titleWalkerT = 0;

  function loadMeta() {
    try {
      const m = JSON.parse(localStorage.getItem(SAVE_META) || "null");
      if (m && Array.isArray(m.unlocked)) return m;
    } catch (e) {}
    return { scrap: 0, unlocked: D.START_UNLOCK.slice(), wins: 0, runs: 0, best: 0 };
  }
  function saveMeta() {
    localStorage.setItem(SAVE_META, JSON.stringify(meta));
  }
  function saveRun() {
    if (run) localStorage.setItem(SAVE_RUN, JSON.stringify(run));
    else localStorage.removeItem(SAVE_RUN);
  }
  function loadRun() {
    try {
      return JSON.parse(localStorage.getItem(SAVE_RUN) || "null");
    } catch (e) {
      return null;
    }
  }

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const angTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
  function angDiff(a, b) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }
  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function pick(rng, arr) {
    return arr[(rng() * arr.length) | 0];
  }
  function hasRelic(id) {
    return run && run.relics.includes(id);
  }

  function defaultLoadout() {
    return { chassis: "standard", legs: "hex", main: "mg", sub: "twinmg", armor: "composite", engine: "stock", module: "drone" };
  }

  function computeStats(load, relics, legHp, hpNow) {
    relics = relics || [];
    const ch = D.partById("chassis", load.chassis);
    const lg = D.partById("legs", load.legs);
    const mn = D.partById("main", load.main);
    const sb = D.partById("sub", load.sub);
    const ar = D.partById("armor", load.armor);
    const en = D.partById("engine", load.engine);
    const md = D.partById("module", load.module);
    const has = (id) => relics.includes(id);

    const weight = ch.weight + ar.weight + en.weight + md.weight + 4 + (sb.id === "none" ? 0 : 2);
    const power = ch.power + en.power + (has("overcharge") ? 3 : 0);
    const used = md.power;
    let maxHp = ch.hp + (has("scrapheart") ? 18 : 0);
    const legs = [];
    const legMax = has("grease") ? 28 : 20;
    for (let i = 0; i < lg.n; i++) legs.push(legHp && legHp[i] != null ? legHp[i] : legMax);

    const alive = legs.filter((h) => h > 0).length;
    const overload = Math.max(0, weight - lg.carry);
    let speed = 78 * lg.speed * en.speed;
    speed *= 1 / (1 + overload * 0.09);
    if (used > power) speed *= 0.72;
    speed *= 0.42 + 0.58 * (alive / lg.n);
    if (has("manypod")) speed *= 1 + Math.max(0, lg.n - 4) * 0.07;
    if (has("heavy")) speed *= 0.9;

    let fire = 1;
    if (has("hotbarrel")) fire *= 1.28;
    if (used > power) fire *= 0.8;
    let dmg = has("ammo") ? 1.15 : 1;
    if (has("heavy")) dmg *= 1.22;
    let range = (md.radar ? 1.18 : 1) * (has("scope") ? 1.18 : 1);
    let stab = lg.stab + (has("gyro") ? 0.35 : 0);
    const hp = hpNow == null ? maxHp : clamp(hpNow, 0, maxHp);

    return {
      ch, lg, mn, sb, ar, en, md,
      weight, power, used, overload, maxHp, hp, legs, legMax, alive,
      speed, fire, dmg, range, stab,
      armor: ar.armor, size: ch.size,
      turn: 3.2 + stab,
      powerShort: used > power,
    };
  }

  function show(id) {
    screens.forEach((s) => $(s).classList.toggle("hidden", s !== id));
  }
  function overlay(html) {
    $("dialog").innerHTML = html;
    $("overlay").classList.remove("hidden");
  }
  function closeOverlay() {
    $("overlay").classList.add("hidden");
    $("dialog").innerHTML = "";
  }

  /* ---------- title ---------- */
  function drawTitleArt(t) {
    const c = $("titleArt");
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = "#141a16";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = "#2a342c";
    for (let x = 0; x < c.width; x += 20) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, c.height); ctx.stroke();
    }
    const fake = {
      x: 210, y: 100, r: 18, angle: Math.sin(t * 0.4) * 0.3, turret: t * 0.7,
      gait: t * 6, team: 0, legs: [20, 20, 20, 20, 20, 20],
    };
    drawWalker(ctx, fake, defaultLoadout(), "#7a9a52");
  }

  /* ---------- hangar ---------- */
  function openHangar(from) {
    hangarFrom = from;
    if (!run) {
      run = {
        load: defaultLoadout(),
        inv: [...new Set(D.START_UNLOCK.concat(meta.unlocked))],
        relics: [],
        scrap: 12,
        hp: null,
        legHp: null,
        act: 0,
        floor: 0,
        map: null,
        at: null,
        seed: (Math.random() * 1e9) | 0,
        overcharge: 0,
        kills: 0,
      };
    }
    show("sc-hangar");
    renderHangar();
  }

  function renderHangar() {
    const st = computeStats(run.load, run.relics, run.legHp, run.hp);
    $("hangarScrap").textContent = "屑鉄 " + run.scrap;
    $("slotCol").innerHTML = SLOTS.map((s) => {
      const p = D.partById(s, run.load[s]);
      return `<button class="btn slot ${s === slotPick ? "active" : ""}" data-slot="${s}"><span>${D.SLOT_LABEL[s]}</span><span class="muted">${p.name}</span></button>`;
    }).join("");
    $("slotTitle").textContent = D.SLOT_LABEL[slotPick];
    const owned = new Set(run.inv);
    $("partList").innerHTML = D.PARTS[slotPick].map((p) => {
      const unlocked = meta.unlocked.includes(p.id) || owned.has(p.id);
      const have = owned.has(p.id) || p.id === "none" || p.id === "bare" || p.id === "stock";
      const picked = run.load[slotPick] === p.id;
      const lock = !unlocked;
      return `<button class="btn part ${picked ? "picked" : ""} ${lock ? "locked" : ""}" data-part="${p.id}" ${!have && !lock ? "disabled" : ""}>
        ${p.name}${picked ? " ●" : ""}${lock ? " 未解放" : have ? "" : " 未所持"}
        <span class="desc">${p.desc}${lock ? " 工廠で解放: " + p.unlock : ""}</span>
      </button>`;
    }).join("");

    $("statBox").innerHTML = [
      ["耐久", Math.ceil(st.hp) + " / " + st.maxHp, st.hp / st.maxHp],
      ["機動", Math.round(st.speed), st.speed / 120],
      ["火力", Math.round((st.mn.dmg / st.mn.rate) * st.dmg), 0.5],
      ["安定", st.stab.toFixed(2), st.stab / 1.8],
      ["重量", st.weight + " / " + st.lg.carry, st.weight / (st.lg.carry + 8)],
      ["出力", st.used + " / " + st.power, st.power ? st.used / st.power : 1],
    ].map(([k, v, r]) => `<div class="statline"><span>${k}</span><span>${v}</span></div><div class="statbar"><i style="width:${clamp(r, 0, 1) * 100}%"></i></div>`).join("");

    const warns = [];
    if (st.overload > 0) warns.push("重量超過。機動が落ちる。");
    if (st.powerShort) warns.push("出力不足。射撃と機動が落ちる。");
    if (st.alive < st.lg.n) warns.push("脚が欠けている。");
    $("loadWarn").textContent = warns.join(" ");

    $("invBox").innerHTML = run.inv.map((id) => {
      const slot = SLOTS.find((s) => D.PARTS[s].some((p) => p.id === id));
      const p = slot ? D.partById(slot, id) : { name: id };
      return `<span class="chip">${p.name}</span>`;
    }).join("") || "<span class='muted'>なし</span>";
    $("relicBox").innerHTML = run.relics.map((id) => `<span class="chip">${D.relicById(id).name}</span>`).join("") || "<span class='muted'>なし</span>";

    const pv = $("preview");
    const ctx = pv.getContext("2d");
    ctx.fillStyle = "#101410";
    ctx.fillRect(0, 0, pv.width, pv.height);
    drawWalker(ctx, {
      x: 120, y: 120, r: st.size, angle: -0.4, turret: -0.2, gait: titleWalkerT * 5,
      team: 0, legs: st.legs,
    }, run.load, "#7a9a52");

    $("btnDeploy").textContent = run.map ? "マップへ" : "作戦開始";
  }

  function unlockPart(id) {
    const slot = SLOTS.find((s) => D.PARTS[s].some((p) => p.id === id));
    const p = D.partById(slot, id);
    if (meta.scrap < p.unlock) {
      overlay(`<h3>工廠等級が足りない</h3><p class="muted">撃破や撤退で工廠に屑鉄が残る。現在 ${meta.scrap}。</p><button class="btn wide" id="ovClose">閉じる</button>`);
      $("ovClose").onclick = closeOverlay;
      return;
    }
    meta.scrap -= p.unlock;
    meta.unlocked.push(p.id);
    if (!run.inv.includes(p.id)) run.inv.push(p.id);
    saveMeta();
    saveRun();
    D.sfx.ok();
    renderHangar();
  }

  /* ---------- map ---------- */
  function genMap(act, seed) {
    const rng = mulberry32(seed + act * 997);
    const floors = 7;
    const cols = 3;
    const nodes = [];
    for (let f = 0; f < floors; f++) {
      const row = [];
      for (let c = 0; c < cols; c++) {
        let type = "combat";
        if (f === floors - 1) type = "boss";
        else if (f === 0) type = "combat";
        else if (f === floors - 2) type = rng() < 0.5 ? "rest" : "shop";
        else {
          const r = rng();
          type = r < 0.48 ? "combat" : r < 0.62 ? "event" : r < 0.74 ? "elite" : r < 0.86 ? "shop" : "rest";
        }
        row.push({ f, c, type, next: [], id: f + "-" + c });
      }
      nodes.push(row);
    }
    for (let f = 0; f < floors - 1; f++) {
      for (let c = 0; c < cols; c++) {
        const opts = [c];
        if (c > 0 && rng() < 0.7) opts.push(c - 1);
        if (c < cols - 1 && rng() < 0.7) opts.push(c + 1);
        const uniq = [...new Set(opts)];
        uniq.forEach((nc) => nodes[f][c].next.push(nc));
      }
      for (let c = 0; c < cols; c++) {
        const incoming = nodes[f].some((n) => n.next.includes(c));
        if (!incoming) nodes[f][(rng() * cols) | 0].next.push(c);
      }
    }
    return { floors, cols, nodes, act };
  }

  const NODE_NAME = { combat: "戦闘", elite: "精鋭", shop: "補給", rest: "修理", event: "遭遇", boss: "ボス", start: "出撃" };

  function openMap() {
    if (!run.map) {
      run.map = genMap(run.act, run.seed);
      run.at = null;
      run.floor = -1;
    }
    show("sc-map");
    $("actBrand").textContent = "ACT " + (run.act + 1);
    $("actName").textContent = D.ACTS[run.act].name;
    const st = computeStats(run.load, run.relics, run.legHp, run.hp);
    if (run.hp == null) run.hp = st.maxHp;
    $("mapHp").textContent = "耐久 " + Math.ceil(run.hp) + " / " + st.maxHp;
    $("mapScrap").textContent = "屑鉄 " + run.scrap;
    drawMap();
    saveRun();
  }

  function nodePos(n, map) {
    const x = 140 + n.c * 220;
    const y = 470 - n.f * 64;
    return { x, y };
  }

  function reachable() {
    const map = run.map;
    if (run.floor < 0) return map.nodes[0].map((n) => n.id);
    const cur = map.nodes[run.floor].find((n) => n.c === run.at);
    if (!cur) return [];
    return cur.next.map((c) => run.floor + 1 + "-" + c);
  }

  function drawMap() {
    const cv = $("mapCanvas");
    const ctx = cv.getContext("2d");
    const map = run.map;
    ctx.fillStyle = D.ACTS[run.act].fog;
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.strokeStyle = "#3a463c";
    ctx.lineWidth = 2;
    for (let f = 0; f < map.floors - 1; f++) {
      for (const n of map.nodes[f]) {
        const a = nodePos(n);
        n.next.forEach((c) => {
          const b = nodePos(map.nodes[f + 1][c]);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        });
      }
    }
    const reach = new Set(reachable());
    for (let f = 0; f < map.floors; f++) {
      for (const n of map.nodes[f]) {
        const p = nodePos(n);
        const here = run.floor === f && run.at === n.c;
        const can = reach.has(n.id);
        ctx.beginPath();
        ctx.arc(p.x, p.y, here ? 18 : 15, 0, Math.PI * 2);
        ctx.fillStyle = here ? "#d4a017" : can ? "#3a4a32" : "#1a211c";
        ctx.fill();
        ctx.strokeStyle = can ? "#d4a017" : "#3a463c";
        ctx.stroke();
        ctx.fillStyle = can || here ? "#e6e0d2" : "#8d887c";
        ctx.font = "12px IBM Plex Sans JP";
        ctx.textAlign = "center";
        ctx.fillText(NODE_NAME[n.type], p.x, p.y + 32);
      }
    }
  }

  function clickMap(ev) {
    const cv = $("mapCanvas");
    const r = cv.getBoundingClientRect();
    const x = ((ev.clientX - r.left) / r.width) * cv.width;
    const y = ((ev.clientY - r.top) / r.height) * cv.height;
    const reach = new Set(reachable());
    for (let f = 0; f < run.map.floors; f++) {
      for (const n of run.map.nodes[f]) {
        const p = nodePos(n);
        if (Math.hypot(x - p.x, y - p.y) < 20 && reach.has(n.id)) {
          enterNode(n);
          return;
        }
      }
    }
  }

  function enterNode(n) {
    D.sfx.ui();
    run.pending = { f: n.f, c: n.c, type: n.type };
    saveRun();
    if (n.type === "combat" || n.type === "elite" || n.type === "boss") startBattle(n.type);
    else if (n.type === "shop") openShop();
    else if (n.type === "rest") openRest();
    else openEvent();
  }

  function afterNode() {
    closeOverlay();
    if (run.pending) {
      run.floor = run.pending.f;
      run.at = run.pending.c;
      run.pending = null;
    }
    if (run.hp <= 0) return endRun(false);
    saveRun();
    openMap();
  }

  /* ---------- shop / rest / event ---------- */
  function openShop() {
    const rng = mulberry32(run.seed + run.act * 50 + run.floor * 9);
    const offers = [];
    for (let i = 0; i < 3; i++) {
      const slot = pick(rng, SLOTS);
      const pool = D.PARTS[slot].filter((p) => p.id !== "none" && p.id !== "bare");
      offers.push({ kind: "part", slot, part: pick(rng, pool), cost: 14 + ((rng() * 10) | 0) });
    }
    const relicPool = D.RELICS.filter((r) => !run.relics.includes(r.id));
    if (relicPool.length) offers.push({ kind: "relic", relic: pick(rng, relicPool), cost: 28 });
    offers.push({ kind: "repair", cost: 16 });

    const render = () => {
      overlay(`<h3>補給所</h3><p class="muted">屑鉄 ${run.scrap}</p><div class="choices">${offers.map((o, i) => {
        if (o.kind === "repair") return `<button class="btn choice" data-i="${i}">応急修理<span class="desc">耐久と脚を回復  ${o.cost}</span></button>`;
        if (o.kind === "relic") return `<button class="btn choice" data-i="${i}">${o.relic.name}<span class="desc">${o.relic.desc}  ${o.cost}</span></button>`;
        return `<button class="btn choice" data-i="${i}">${o.part.name}<span class="desc">${D.SLOT_LABEL[o.slot]} / ${o.part.desc}  ${o.cost}</span></button>`;
      }).join("")}<button class="btn" id="shopLeave">出発</button></div>`);
      $("dialog").querySelectorAll("[data-i]").forEach((btn) => {
        btn.onclick = () => {
          const o = offers[+btn.dataset.i];
          if (run.scrap < o.cost) { D.sfx.bad(); return; }
          run.scrap -= o.cost;
          if (o.kind === "repair") {
            const st = computeStats(run.load, run.relics, run.legHp, run.hp);
            run.hp = Math.min(st.maxHp, run.hp + st.maxHp * 0.4);
            run.legHp = st.legs.map(() => st.legMax);
          } else if (o.kind === "relic") run.relics.push(o.relic.id);
          else if (!run.inv.includes(o.part.id)) run.inv.push(o.part.id);
          D.sfx.ok();
          saveRun();
          render();
        };
      });
      $("shopLeave").onclick = afterNode;
    };
    render();
  }

  function openRest() {
    overlay(`<h3>野戦修理</h3><p>脚を休められる。</p><div class="choices">
      <button class="btn choice" id="restHp">装甲を直す<span class="desc">耐久を40%回復</span></button>
      <button class="btn choice" id="restLeg">脚を直す<span class="desc">欠けた脚を戻す</span></button>
      <button class="btn" id="restLeave">出発</button></div>`);
    $("restHp").onclick = () => {
      const st = computeStats(run.load, run.relics, run.legHp, run.hp);
      run.hp = Math.min(st.maxHp, (run.hp || st.maxHp) + st.maxHp * 0.4);
      D.sfx.ok(); afterNode();
    };
    $("restLeg").onclick = () => {
      const st = computeStats(run.load, run.relics, null, run.hp);
      run.legHp = st.legs.map(() => st.legMax);
      D.sfx.ok(); afterNode();
    };
    $("restLeave").onclick = afterNode;
  }

  function openEvent() {
    const rng = mulberry32(run.seed + 333 + run.floor * 17 + run.act * 91);
    const ev = pick(rng, D.EVENTS);
    overlay(`<h3>${ev.name}</h3><p>${ev.text}</p><div class="choices">
      <button class="btn choice" id="evA">${ev.a}</button>
      <button class="btn choice" id="evB">${ev.b}</button></div>`);
    $("evA").onclick = () => resolveEvent(ev.id, true, rng);
    $("evB").onclick = () => resolveEvent(ev.id, false, rng);
  }

  function resolveEvent(id, a, rng) {
    const st = computeStats(run.load, run.relics, run.legHp, run.hp);
    if (id === "scrapheap") {
      if (a) {
        run.hp -= 12;
        const slot = pick(rng, SLOTS);
        const part = pick(rng, D.PARTS[slot].filter((p) => p.unlock >= 0));
        if (!run.inv.includes(part.id)) run.inv.push(part.id);
        overlay(`<h3>漁った</h3><p>${part.name}を回収。耐久が少し削れた。</p><button class="btn wide" id="ovOk">進む</button>`);
      } else afterNode();
    } else if (id === "blackmarket") {
      if (a && run.scrap >= 18) {
        run.scrap -= 18;
        const pool = D.RELICS.filter((r) => !run.relics.includes(r.id));
        const rel = pool.length ? pick(rng, pool) : null;
        if (rel) run.relics.push(rel.id);
        overlay(`<h3>取引成立</h3><p>${rel ? rel.name : "屑鉄だけ減った"}</p><button class="btn wide" id="ovOk">進む</button>`);
      } else if (a) {
        overlay(`<h3>屑鉄が足りない</h3><button class="btn wide" id="ovOk">進む</button>`);
      } else afterNode();
    } else if (id === "fieldrepair") {
      if (a) {
        run.hp = Math.min(st.maxHp, run.hp + st.maxHp * 0.35);
        overlay(`<h3>修理した</h3><p>耐久が戻った。</p><button class="btn wide" id="ovOk">進む</button>`);
      } else {
        run.scrap += 14;
        overlay(`<h3>剥いだ</h3><p>屑鉄を14得た。</p><button class="btn wide" id="ovOk">進む</button>`);
      }
    } else if (id === "overload") {
      if (a) {
        run.overcharge = (run.overcharge || 0) + 1;
        run.hp -= 10;
        overlay(`<h3>過装填</h3><p>この作戦のあいだ主砲が重い。耐久が減った。</p><button class="btn wide" id="ovOk">進む</button>`);
      } else afterNode();
    } else if (id === "signal") {
      if (a) {
        run.scrap += 10;
        run.hp = Math.min(st.maxHp, run.hp + 16);
        overlay(`<h3>応答した</h3><p>補給物資が届いた。</p><button class="btn wide" id="ovOk">進む</button>`);
      } else {
        overlay(`<h3>無視した</h3><p>何も起きなかった。</p><button class="btn wide" id="ovOk">進む</button>`);
      }
    }
    if ($("ovOk")) $("ovOk").onclick = () => { if (run.hp <= 0) endRun(false); else afterNode(); };
    saveRun();
  }

  /* ---------- battle ---------- */
  function startBattle(kind) {
    const st = computeStats(run.load, run.relics, run.legHp, run.hp);
    if (run.hp == null) run.hp = st.maxHp;
    if (hasRelic("panic") && run.hp < st.maxHp * 0.4) run.hp = Math.min(st.maxHp, run.hp + st.maxHp * 0.3);

    const cv = $("battle");
    resizeBattle();
    battle = {
      kind,
      st,
      t: 0,
      speed: 1,
      paused: false,
      shake: 0,
      wave: 0,
      waves: kind === "boss" ? 1 : kind === "elite" ? 3 : 2,
      units: [],
      shots: [],
      props: [],
      mines: [],
      fx: [],
      scrapGain: 0,
      focus: null,
      over: 0,
      overCd: 0,
      mineCd: 0,
      ended: false,
      silent: st.en.silent ? 1.4 : 0,
    };
    spawnPlayer();
    spawnProps();
    nextWave();
    show("sc-battle");
    $("hudRelics").innerHTML = run.relics.map((id) => `<span class="relic-chip">${D.relicById(id).name}</span>`).join("");
    $("banner").classList.remove("hidden");
    $("banner").textContent = kind === "boss" ? "ボス" : kind === "elite" ? "精鋭" : "交戦";
    setTimeout(() => $("banner").classList.add("hidden"), 900);
    lastT = performance.now();
    cancelAnimationFrame(raf);
    loop(lastT);
  }

  function resizeBattle() {
    const cv = $("battle");
    cv.width = Math.floor(window.innerWidth * devicePixelRatio);
    cv.height = Math.floor(window.innerHeight * devicePixelRatio);
  }

  function arena() {
    return { w: 960, h: 600 };
  }

  function spawnPlayer() {
    const st = battle.st;
    const u = {
      id: "p", team: 0, kind: "player",
      x: 140, y: 300, vx: 0, vy: 0, r: st.size,
      hp: run.hp, maxHp: st.maxHp, angle: 0, turret: 0, subTurret: 0,
      gait: 0, legs: st.legs.slice(),
      cdM: 0, cdS: 0, mass: 8 + st.weight * 0.15,
      shield: st.md.shield || 0, slow: 0,
    };
    battle.units.push(u);
  }

  function spawnProps() {
    const A = arena();
    const rng = mulberry32(run.seed + run.floor * 13 + run.act * 7);
    for (let i = 0; i < 10; i++) {
      const kind = rng() < 0.35 ? "barrel" : rng() < 0.6 ? "crate" : "rock";
      battle.props.push({
        kind, x: 220 + rng() * (A.w - 300), y: 50 + rng() * (A.h - 100),
        vx: 0, vy: 0, r: kind === "rock" ? 16 : 12,
        hp: kind === "rock" ? 999 : kind === "barrel" ? 12 : 18,
        mass: kind === "rock" ? 99 : 3, static: kind === "rock",
      });
    }
  }

  function nextWave() {
    battle.wave++;
    const A = arena();
    const rng = mulberry32(run.seed + run.act * 100 + run.floor * 20 + battle.wave * 3);
    const act = run.act;
    const list = [];
    if (battle.kind === "boss") {
      list.push(act === 0 ? "boss1" : act === 1 ? "boss2" : "boss3");
      for (let i = 0; i < 3 + act; i++) list.push(rng() < 0.5 ? "mite" : "walker");
    } else {
      const n = 3 + battle.wave + act + (battle.kind === "elite" ? 2 : 0);
      for (let i = 0; i < n; i++) {
        const r = rng();
        if (r < 0.28) list.push("mite");
        else if (r < 0.46) list.push("gunner");
        else if (r < 0.64) list.push("walker");
        else if (r < 0.78) list.push("bomber");
        else if (r < 0.9) list.push(act > 0 ? "tank" : "walker");
        else list.push(act > 0 ? "mortar" : "gunner");
      }
    }
    list.forEach((kind, i) => {
      const e = D.ENEMIES[kind];
      const hpMul = 1 + act * 0.28 + (battle.kind === "elite" ? 0.25 : 0);
      battle.units.push({
        id: "e" + battle.wave + "-" + i, team: 1, kind,
        x: A.w - 80 - rng() * 160, y: 60 + rng() * (A.h - 120),
        vx: 0, vy: 0, r: e.r, hp: e.hp * hpMul, maxHp: e.hp * hpMul,
        angle: Math.PI, turret: Math.PI, gait: rng() * 10,
        legs: e.legs ? Array(e.legs).fill(18) : null,
        cdM: rng() * 0.4, mass: e.boss ? 16 : 5, slow: 0,
        spec: e, aiWait: battle.silent,
      });
    });
  }

  function player() {
    return battle.units.find((u) => u.team === 0);
  }

  function enemies() {
    return battle.units.filter((u) => u.team === 1 && u.hp > 0);
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    const raw = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    titleWalkerT += raw;
    if (!$("sc-title").classList.contains("hidden")) drawTitleArt(titleWalkerT);
    if (!$("sc-hangar").classList.contains("hidden") && run) {
      titleWalkerT += 0;
      const st = computeStats(run.load, run.relics, run.legHp, run.hp);
      const pv = $("preview");
      const ctx = pv.getContext("2d");
      ctx.fillStyle = "#101410";
      ctx.fillRect(0, 0, pv.width, pv.height);
      drawWalker(ctx, { x: 120, y: 120, r: st.size, angle: -0.4, turret: titleWalkerT, subTurret: -titleWalkerT, gait: titleWalkerT * 5, team: 0, legs: st.legs }, run.load, "#7a9a52");
    }
    if (!battle || $("sc-battle").classList.contains("hidden")) return;
    if (!battle.paused && !battle.ended) {
      const steps = battle.speed;
      for (let i = 0; i < steps; i++) updateBattle(raw);
    }
    drawBattle();
    hudBattle();
  }

  function updateBattle(dt) {
    const A = arena();
    const p = player();
    const st = battle.st;
    battle.t += dt;
    battle.shake = Math.max(0, battle.shake - dt * 8);
    battle.over = Math.max(0, battle.over - dt);
    battle.overCd = Math.max(0, battle.overCd - dt);
    if (st.md.repair && p.hp > 0) {
      const rate = hasRelic("scrapheart") ? st.md.repair * 0.6 : st.md.repair;
      p.hp = Math.min(p.maxHp, p.hp + rate * dt);
    }
    if (st.md.mines) {
      battle.mineCd -= dt;
      if (battle.mineCd <= 0 && Math.hypot(p.vx, p.vy) > 20) {
        battle.mines.push({ x: p.x, y: p.y, r: 8, team: 0, life: 12 });
        battle.mineCd = 1.1;
      }
    }

    // player AI
    if (p.hp > 0) {
      const tgt = pickTarget(p);
      if (tgt) {
        const want = Math.min(st.mn.range * st.range * 0.72, 200);
        const d = dist(p, tgt);
        const dir = angTo(p, tgt);
        let mx = Math.cos(dir);
        let my = Math.sin(dir);
        if (d < want * 0.7) { mx *= -1; my *= -1; }
        const strafe = (st.lg.strafe || 1) * 0.85;
        mx += Math.cos(dir + Math.PI / 2) * Math.sin(battle.t * 1.3) * strafe;
        my += Math.sin(dir + Math.PI / 2) * Math.sin(battle.t * 1.3) * strafe;
        const spd = st.speed * (battle.over > 0 ? 1.35 : 1) * (p.slow > 0 ? 0.5 : 1);
        p.vx += mx * spd * dt * 3.2;
        p.vy += my * spd * dt * 3.2;
        p.angle += angDiff(p.angle, Math.atan2(p.vy, p.vx)) * clamp(dt * 4, 0, 1);
        const aim = angTo(p, tgt);
        const turn = st.turn * (hasRelic("hunter") ? 1.4 : 1) * dt;
        p.turret += clamp(angDiff(p.turret, aim), -turn, turn);
        p.subTurret += clamp(angDiff(p.subTurret, aim), -turn * 1.2, turn * 1.2);
        tryFire(p, st.mn, p.turret, "cdM", dt, true);
        if (st.sb.pellets) tryFire(p, st.sb, p.subTurret, "cdS", dt, true);
      }
      p.gait += Math.hypot(p.vx, p.vy) * dt * 0.08;
      if (st.lg.dash && battle.over > 0) {
        p.vx += Math.cos(p.angle) * 40 * dt;
        p.vy += Math.sin(p.angle) * 40 * dt;
      }
    }

    for (const u of battle.units) {
      if (u.team !== 1 || u.hp <= 0) continue;
      u.slow = Math.max(0, u.slow - dt);
      u.aiWait = Math.max(0, (u.aiWait || 0) - dt);
      if (u.aiWait > 0) continue;
      const e = u.spec;
      if (e.spd > 0 && p.hp > 0) {
        const d = dist(u, p);
        const dir = angTo(u, p);
        let mx = Math.cos(dir), my = Math.sin(dir);
        if (!e.boom && d < e.range * 0.55) { mx *= -0.4; my *= -0.4; }
        const spd = e.spd * (u.slow > 0 ? 0.45 : 1);
        u.vx += mx * spd * dt * 2.6;
        u.vy += my * spd * dt * 2.6;
        u.angle = Math.atan2(u.vy, u.vx);
        u.gait += Math.hypot(u.vx, u.vy) * dt * 0.08;
      }
      u.turret += angDiff(u.turret, p.hp > 0 ? angTo(u, p) : u.turret) * clamp(dt * 3, 0, 1);
      u.cdM -= dt;
      if (p.hp > 0 && dist(u, p) < e.range && u.cdM <= 0) {
        u.cdM = e.rate;
        if (e.boom) {
          explode(u.x, u.y, 42, e.dmg, 1);
          u.hp = 0;
        } else if (e.mortar) {
          battle.shots.push({ x: p.x + (Math.random() - 0.5) * 40, y: p.y + (Math.random() - 0.5) * 40, vx: 0, vy: 0, r: 6, dmg: e.dmg, splash: e.splash, team: 1, life: 0.85, mortar: 1, tx: p.x, ty: p.y });
        } else {
          const a = u.turret + (Math.random() - 0.5) * 0.1;
          battle.shots.push({
            x: u.x, y: u.y, vx: Math.cos(a) * 280, vy: Math.sin(a) * 280,
            r: 3, dmg: e.dmg, splash: e.splash || 0, team: 1, life: 1.6,
          });
        }
      }
      if (e.spike) {}
    }

    // integrate units
    for (const u of battle.units) {
      if (u.hp <= 0) continue;
      u.x += u.vx * dt;
      u.y += u.vy * dt;
      u.vx *= Math.pow(0.08, dt);
      u.vy *= Math.pow(0.08, dt);
      bounceWall(u, A);
      pSlowContact(u);
    }
    for (const pr of battle.props) {
      if (pr.hp <= 0) continue;
      if (!pr.static) {
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;
        pr.vx *= Math.pow(0.05, dt);
        pr.vy *= Math.pow(0.05, dt);
        bounceWall(pr, A);
      }
    }

    collideAll();

    // shots
    for (const s of battle.shots) {
      s.life -= dt;
      if (s.mortar) {
        if (s.life <= 0) {
          explode(s.tx, s.ty, s.splash, s.dmg, 1);
          s.life = 0;
        }
        continue;
      }
      if (s.home) {
        const t = s.team === 0 ? pickTarget(p) : p;
        if (t && t.hp > 0) {
          const a = angTo(s, t);
          const sp = Math.hypot(s.vx, s.vy);
          s.vx = lerp(s.vx, Math.cos(a) * sp, 0.08);
          s.vy = lerp(s.vy, Math.sin(a) * sp, 0.08);
        }
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.x < 0 || s.y < 0 || s.x > A.w || s.y > A.h) s.life = 0;
      hitWorld(s);
    }
    battle.shots = battle.shots.filter((s) => s.life > 0);

    for (const m of battle.mines) {
      m.life -= dt;
      for (const u of enemies()) {
        if (dist(m, u) < m.r + u.r) {
          explode(m.x, m.y, 36, 22, 0);
          m.life = 0;
        }
      }
    }
    battle.mines = battle.mines.filter((m) => m.life > 0);

    for (const f of battle.fx) {
      f.life -= dt;
      f.x += (f.vx || 0) * dt;
      f.y += (f.vy || 0) * dt;
    }
    battle.fx = battle.fx.filter((f) => f.life > 0);

    // deaths
    for (const u of battle.units) {
      if (u.hp <= 0 && !u.dead) {
        u.dead = true;
        if (u.team === 1) {
          const gain = Math.round(u.spec.scrap * (hasRelic("salvage") ? 1.4 : 1));
          battle.scrapGain += gain;
          run.kills++;
          if (hasRelic("chain")) explode(u.x, u.y, 40, 16, 0);
          burst(u.x, u.y, u.spec.color, 10);
          D.sfx.boom();
        }
      }
    }

    if (p.hp <= 0 && !battle.ended) {
      battle.ended = true;
      run.hp = 0;
      D.sfx.bad();
      setTimeout(() => endRun(false), 700);
      return;
    }
    if (enemies().length === 0 && !battle.ended) {
      if (battle.wave < battle.waves) nextWave();
      else finishBattle();
    }
  }

  function pSlowContact(u) {
    const p = player();
    if (u.team === 1 && battle.st.ar.spike && dist(u, p) < u.r + p.r + 2) {
      hurt(u, battle.st.ar.spike * 0.02, 0);
    }
  }

  function pickTarget(p) {
    const list = enemies();
    if (!list.length) return null;
    if (battle.focus) {
      const f = list.find((e) => e.id === battle.focus);
      if (f) return f;
      battle.focus = null;
    }
    list.sort((a, b) => dist(p, a) - dist(p, b));
    return list[0];
  }

  function tryFire(p, wpn, aim, cdKey, dt, isPlayer) {
    p[cdKey] -= dt;
    const tgt = pickTarget(p);
    if (!tgt || p[cdKey] > 0) return;
    const range = wpn.range * battle.st.range;
    if (dist(p, tgt) > range) return;
    if (Math.abs(angDiff(aim, angTo(p, tgt))) > 0.18) return;
    const rate = wpn.rate / (battle.st.fire * (battle.over > 0 ? 1.25 : 1));
    p[cdKey] = rate;
    const pellets = wpn.pellets || 1;
    for (let i = 0; i < pellets; i++) {
      const a = aim + (Math.random() - 0.5) * wpn.spread * 2;
      const spd = wpn.spd * (hasRelic("ammo") ? 1.15 : 1);
      let dmg = wpn.dmg * battle.st.dmg * (1 + (run.overcharge || 0) * 0.18);
      if (hasRelic("swarm") && tgt.r < 12) dmg *= 1.35;
      battle.shots.push({
        x: p.x + Math.cos(a) * (p.r + 6),
        y: p.y + Math.sin(a) * (p.r + 6),
        vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
        r: wpn.flame ? 5 : 3, dmg, splash: wpn.splash, team: 0, life: wpn.flame ? 0.28 : 1.4,
        pierce: wpn.pierce || 0, home: wpn.home, emp: wpn.emp, flame: wpn.flame,
      });
    }
    const rec = wpn.recoil / (6 + battle.st.stab * 8);
    p.vx -= Math.cos(aim) * rec;
    p.vy -= Math.sin(aim) * rec;
    if (hasRelic("hotbarrel") && Math.random() < 0.04) hurt(p, 3, 0);
    D.sfx.shot();
    battle.fx.push({ x: p.x + Math.cos(aim) * p.r, y: p.y + Math.sin(aim) * p.r, life: 0.08, kind: "flash" });
  }

  function hitWorld(s) {
    const targets = s.team === 0 ? enemies() : [player()].filter((u) => u.hp > 0);
    for (const u of targets) {
      if (dist(s, u) < s.r + u.r) {
        if (s.splash) explode(s.x, s.y, s.splash, s.dmg, s.team);
        else hurt(u, s.dmg, s.team, s);
        if (s.emp) u.slow = 2.2;
        if (s.pierce > 0) s.pierce--;
        else s.life = 0;
        D.sfx.hit();
        return;
      }
    }
    for (const pr of battle.props) {
      if (pr.hp <= 0) continue;
      if (dist(s, pr) < s.r + pr.r) {
        pr.hp -= s.dmg;
        if (pr.kind === "barrel" && pr.hp <= 0) explode(pr.x, pr.y, 54, 26, s.team);
        if (s.splash) explode(s.x, s.y, s.splash, s.dmg, s.team);
        s.life = 0;
        return;
      }
    }
  }

  function hurt(u, dmg, fromTeam, shot) {
    if (u.hp <= 0) return;
    if (u.team === 0) {
      if (hasRelic("ricochet") && Math.random() < 0.15) return;
      if (u.shield > 0) {
        const take = Math.min(u.shield, dmg);
        u.shield -= take;
        dmg -= take;
      }
      dmg *= 1 - battle.st.armor;
      if (shot && shot.splash && battle.st.ar.boom) dmg *= 1 - battle.st.ar.boom;
      if (u.legs && Math.random() < 0.28) {
        const i = (Math.random() * u.legs.length) | 0;
        if (u.legs[i] > 0) {
          u.legs[i] -= dmg * 0.7;
          if (u.legs[i] < 0) u.legs[i] = 0;
        }
      }
      if (hasRelic("overcharge")) burst(u.x, u.y, "#f0c14a", 3);
    }
    u.hp -= dmg;
    battle.fx.push({ x: u.x, y: u.y - 10, life: 0.5, kind: "dmg", text: Math.round(dmg) });
    const kb = 30;
    if (shot) {
      const a = Math.atan2(shot.vy, shot.vx);
      u.vx += Math.cos(a) * kb / (u.mass || 6);
      u.vy += Math.sin(a) * kb / (u.mass || 6);
    }
  }

  function explode(x, y, rad, dmg, team) {
    battle.shake = Math.min(10, battle.shake + 4);
    burst(x, y, "#e0a060", 14);
    D.sfx.boom();
    const hit = (u) => {
      const d = Math.hypot(u.x - x, u.y - y);
      if (d < rad + u.r) {
        hurt(u, dmg * (1 - d / (rad + u.r)), team, { splash: 1, vx: u.x - x, vy: u.y - y });
        const a = Math.atan2(u.y - y, u.x - x);
        u.vx += Math.cos(a) * 80;
        u.vy += Math.sin(a) * 80;
      }
    };
    battle.units.forEach((u) => { if (u.hp > 0) hit(u); });
    battle.props.forEach((pr) => {
      if (pr.hp <= 0) return;
      const d = Math.hypot(pr.x - x, pr.y - y);
      if (d < rad + pr.r) {
        pr.hp -= dmg;
        pr.vx += ((pr.x - x) / (d || 1)) * 90;
        pr.vy += ((pr.y - y) / (d || 1)) * 90;
        if (pr.kind === "barrel" && pr.hp <= 0) explode(pr.x, pr.y, 54, 26, team);
      }
    });
  }

  function burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 40 + Math.random() * 80;
      battle.fx.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.35 + Math.random() * 0.2, kind: "p", color });
    }
  }

  function bounceWall(u, A) {
    if (u.x < u.r) { u.x = u.r; u.vx = Math.abs(u.vx) * 0.4; }
    if (u.y < u.r) { u.y = u.r; u.vy = Math.abs(u.vy) * 0.4; }
    if (u.x > A.w - u.r) { u.x = A.w - u.r; u.vx = -Math.abs(u.vx) * 0.4; }
    if (u.y > A.h - u.r) { u.y = A.h - u.r; u.vy = -Math.abs(u.vy) * 0.4; }
  }

  function collideAll() {
    const bodies = battle.units.filter((u) => u.hp > 0).concat(battle.props.filter((p) => p.hp > 0));
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i], b = bodies[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.001;
        const min = a.r + b.r;
        if (d < min) {
          const nx = dx / d, ny = dy / d;
          const overlap = min - d;
          const ma = a.static ? 0 : 1 / (a.mass || 5);
          const mb = b.static ? 0 : 1 / (b.mass || 5);
          const s = ma + mb || 1;
          a.x -= nx * overlap * (ma / s);
          a.y -= ny * overlap * (ma / s);
          b.x += nx * overlap * (mb / s);
          b.y += ny * overlap * (mb / s);
          const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rv < 0) {
            const imp = -rv * 0.6;
            a.vx -= nx * imp * ma;
            a.vy -= ny * imp * ma;
            b.vx += nx * imp * mb;
            b.vy += ny * imp * mb;
          }
        }
      }
    }
  }

  function finishBattle() {
    battle.ended = true;
    const p = player();
    run.hp = Math.max(1, p.hp);
    run.legHp = p.legs.slice();
    run.scrap += battle.scrapGain + (battle.kind === "boss" ? 24 : battle.kind === "elite" ? 12 : 8);
    if (run.pending) {
      run.floor = run.pending.f;
      run.at = run.pending.c;
      run.pending = null;
    }
    D.sfx.ok();
    saveRun();
    if (battle.kind === "boss") {
      if (run.act >= 2) return setTimeout(() => endRun(true), 600);
      run.act++;
      run.map = null;
      run.floor = -1;
      run.at = null;
      run.hp = Math.min(computeStats(run.load, run.relics, run.legHp, run.hp).maxHp, run.hp + 30);
      saveRun();
      return setTimeout(() => {
        overlay(`<h3>区画突破</h3><p>次の作戦区域へ進む。</p><button class="btn wide" id="ovOk">進む</button>`);
        $("ovOk").onclick = () => { closeOverlay(); openMap(); };
      }, 500);
    }
    setTimeout(openReward, 500);
  }

  function openReward() {
    const rng = mulberry32(run.seed + run.floor * 21 + run.kills);
    const opts = [];
    for (let i = 0; i < 2; i++) {
      const slot = pick(rng, SLOTS);
      const part = pick(rng, D.PARTS[slot].filter((p) => p.id !== "none" && p.id !== "bare"));
      opts.push({ kind: "part", slot, part });
    }
    const pool = D.RELICS.filter((r) => !run.relics.includes(r.id));
    if (pool.length) opts.push({ kind: "relic", relic: pick(rng, pool) });
    else opts.push({ kind: "scrap", n: 16 });

    overlay(`<h3>戦闘報酬</h3><p class="muted">ひとつ選ぶ。部品は工廠で換装できる。</p><div class="choices">${opts.map((o, i) => {
      if (o.kind === "relic") return `<button class="btn choice" data-i="${i}">${o.relic.name}<span class="desc">${o.relic.desc}</span></button>`;
      if (o.kind === "scrap") return `<button class="btn choice" data-i="${i}">屑鉄 ${o.n}</button>`;
      return `<button class="btn choice" data-i="${i}">${o.part.name}<span class="desc">${D.SLOT_LABEL[o.slot]} / ${o.part.desc}</span></button>`;
    }).join("")}</div>`);
    $("dialog").querySelectorAll("[data-i]").forEach((btn) => {
      btn.onclick = () => {
        const o = opts[+btn.dataset.i];
        if (o.kind === "relic") run.relics.push(o.relic.id);
        else if (o.kind === "scrap") run.scrap += o.n;
        else if (!run.inv.includes(o.part.id)) run.inv.push(o.part.id);
        D.sfx.ok();
        saveRun();
        afterNode();
      };
    });
  }

  function endRun(win) {
    cancelAnimationFrame(raf);
    battle = null;
    const gained = Math.round((run.scrap || 0) * 0.3 + (run.floor + 1) * 4 + run.act * 10 + (win ? 40 : 0));
    meta.scrap += gained;
    meta.runs++;
    if (win) meta.wins++;
    meta.best = Math.max(meta.best, run.act * 10 + run.floor);
    saveMeta();
    run = null;
    saveRun();
    show("sc-title");
    refreshTitle();
    overlay(`<h3>${win ? "工廠制圧" : "脚機喪失"}</h3>
      <p>${win ? "三区画を突破した。" : "機体は回収不能。"}</p>
      <p class="muted">工廠に屑鉄 ${gained} が残った。</p>
      <button class="btn wide primary" id="ovOk">工廠へ戻る</button>`);
    $("ovOk").onclick = closeOverlay;
    startTitleLoop();
  }

  /* ---------- draw ---------- */
  function drawWalker(ctx, u, load, color) {
    const lg = D.partById("legs", load.legs);
    const n = u.legs ? u.legs.length : lg.n;
    ctx.save();
    ctx.translate(u.x, u.y);
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath();
    ctx.ellipse(3, 5, u.r + 10, u.r + 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(u.angle);
    for (let i = 0; i < n; i++) {
      const alive = !u.legs || u.legs[i] > 0;
      const a = (i / n) * Math.PI * 2 + 0.2;
      const step = Math.sin((u.gait || 0) + i * 1.7) * (alive ? 7 : 2);
      const hip = u.r * 0.65;
      const foot = u.r + (lg.id === "crab" ? 18 : 15) + step;
      const hx = Math.cos(a) * hip, hy = Math.sin(a) * hip;
      const fx = Math.cos(a) * foot, fy = Math.sin(a) * foot;
      const mx = (hx + fx) / 2 + Math.cos(a + 1.2) * 5;
      const my = (hy + fy) / 2 + Math.sin(a + 1.2) * 5;
      ctx.strokeStyle = alive ? "#cfc6b0" : "#5a4038";
      ctx.lineWidth = alive ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(mx, my);
      ctx.lineTo(fx, fy);
      ctx.stroke();
      ctx.fillStyle = alive ? "#e6e0d2" : "#5a4038";
      ctx.beginPath();
      ctx.arc(fx, fy, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = color;
    ctx.strokeStyle = "#1a211c";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, u.r + 2, u.r - 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (load.armor === "spike") {
      ctx.strokeStyle = "#d8d0c0";
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * u.r, Math.sin(a) * u.r);
        ctx.lineTo(Math.cos(a) * (u.r + 5), Math.sin(a) * (u.r + 5));
        ctx.stroke();
      }
    }
    ctx.restore();

    // turrets in world angle
    drawTurret(ctx, u, u.turret, load.main, 10, "#d4a017");
    if (load.sub && load.sub !== "none") drawTurret(ctx, u, u.subTurret || u.turret, load.sub, 6, "#cfc6b0");
  }

  function drawTurret(ctx, u, ang, id, len, col) {
    ctx.save();
    ctx.translate(u.x, u.y);
    ctx.rotate(ang);
    ctx.fillStyle = "#2a3328";
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col;
    const w = id === "cannon" || id === "rail" ? 4 : id === "flame" ? 5 : 3;
    ctx.fillRect(4, -w / 2, len + (id === "rail" ? 8 : 0), w);
    ctx.restore();
  }

  function drawBattle() {
    const cv = $("battle");
    const ctx = cv.getContext("2d");
    const A = arena();
    const sx = cv.width / A.w;
    const sy = cv.height / A.h;
    const sc = Math.min(sx, sy);
    const ox = (cv.width - A.w * sc) / 2;
    const oy = (cv.height - A.h * sc) / 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#0a0d0b";
    ctx.fillRect(0, 0, cv.width, cv.height);
    const shx = (Math.random() - 0.5) * battle.shake * devicePixelRatio;
    const shy = (Math.random() - 0.5) * battle.shake * devicePixelRatio;
    ctx.setTransform(sc, 0, 0, sc, ox + shx, oy + shy);

    const act = D.ACTS[run.act];
    ctx.fillStyle = act.ground;
    ctx.fillRect(0, 0, A.w, A.h);
    ctx.strokeStyle = act.grid;
    ctx.lineWidth = 1;
    for (let x = 0; x < A.w; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, A.h); ctx.stroke(); }
    for (let y = 0; y < A.h; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(A.w, y); ctx.stroke(); }

    for (const pr of battle.props) {
      if (pr.hp <= 0) continue;
      ctx.fillStyle = pr.kind === "barrel" ? "#8a4030" : pr.kind === "crate" ? "#6a5a38" : "#4a5248";
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, pr.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const m of battle.mines) {
      ctx.fillStyle = "#d4a017";
      ctx.beginPath();
      ctx.arc(m.x, m.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const s of battle.shots) {
      if (s.mortar) {
        ctx.strokeStyle = "rgba(220,80,60,0.7)";
        ctx.beginPath();
        ctx.arc(s.tx, s.ty, 10 + (1 - s.life) * 16, 0, Math.PI * 2);
        ctx.stroke();
        continue;
      }
      ctx.fillStyle = s.team === 0 ? (s.flame ? "#e08030" : "#f0c14a") : "#e07060";
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const u of battle.units) {
      if (u.hp <= 0) continue;
      if (u.team === 0) {
        drawWalker(ctx, u, run.load, "#6f8f4a");
        if (u.shield > 0) {
          ctx.strokeStyle = "rgba(140,200,220,0.7)";
          ctx.beginPath();
          ctx.arc(u.x, u.y, u.r + 8, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (u.spec.legs) {
        drawWalker(ctx, u, { legs: u.spec.legs === 8 ? "octo" : "hex", main: "mg", sub: "none", armor: "bare" }, u.spec.color);
      } else {
        ctx.fillStyle = u.spec.color;
        ctx.beginPath();
        ctx.arc(u.x, u.y, u.r, 0, Math.PI * 2);
        ctx.fill();
        if (u.spec.turret || u.spec.mortar) {
          ctx.save();
          ctx.translate(u.x, u.y);
          ctx.rotate(u.turret);
          ctx.fillStyle = "#e6e0d2";
          ctx.fillRect(0, -2, u.r + 8, 4);
          ctx.restore();
        }
      }
      if (battle.focus === u.id) {
        ctx.strokeStyle = "#f0c14a";
        ctx.strokeRect(u.x - u.r - 6, u.y - u.r - 6, (u.r + 6) * 2, (u.r + 6) * 2);
      }
      ctx.fillStyle = "#1a100c";
      ctx.fillRect(u.x - 12, u.y - u.r - 10, 24, 3);
      ctx.fillStyle = u.team === 0 ? "#6aaa62" : "#c4452d";
      ctx.fillRect(u.x - 12, u.y - u.r - 10, 24 * clamp(u.hp / u.maxHp, 0, 1), 3);
    }

    for (const f of battle.fx) {
      if (f.kind === "p") {
        ctx.fillStyle = f.color;
        ctx.globalAlpha = clamp(f.life * 3, 0, 1);
        ctx.fillRect(f.x, f.y, 3, 3);
        ctx.globalAlpha = 1;
      } else if (f.kind === "flash") {
        ctx.fillStyle = "#fff4c8";
        ctx.beginPath();
        ctx.arc(f.x, f.y, 6, 0, Math.PI * 2);
        ctx.fill();
      } else if (f.kind === "dmg") {
        ctx.fillStyle = "#f0c14a";
        ctx.font = "12px Share Tech Mono";
        ctx.fillText(f.text, f.x, f.y - (0.5 - f.life) * 20);
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  function hudBattle() {
    const p = player();
    const st = battle.st;
    $("hudName").textContent = st.ch.name;
    $("hudHp").style.width = clamp(p.hp / p.maxHp, 0, 1) * 100 + "%";
    const alive = p.legs.filter((h) => h > 0).length;
    $("hudLegs").textContent = "脚 " + alive + "/" + p.legs.length + (p.shield ? "  盾 " + Math.ceil(p.shield) : "");
    $("hudWave").textContent = (battle.kind === "boss" ? "ボス" : "波 " + battle.wave + "/" + battle.waves);
    const sec = battle.t | 0;
    $("hudTime").textContent = Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
    $("hudScrap").textContent = "屑鉄 " + (run.scrap + battle.scrapGain);
    $("hudFocus").textContent = battle.focus ? "目標: 指定" : "目標: 自動";
    $("btnSpd").textContent = "速度 " + battle.speed + "x";
  }

  function battleClick(ev) {
    if (!battle || battle.ended) return;
    const cv = $("battle");
    const A = arena();
    const r = cv.getBoundingClientRect();
    const sc = Math.min(cv.width / A.w, cv.height / A.h);
    const ox = (cv.width - A.w * sc) / 2;
    const oy = (cv.height - A.h * sc) / 2;
    const x = ((ev.clientX - r.left) * devicePixelRatio - ox) / sc;
    const y = ((ev.clientY - r.top) * devicePixelRatio - oy) / sc;
    let best = null, bd = 28;
    for (const u of enemies()) {
      const d = Math.hypot(u.x - x, u.y - y);
      if (d < bd) { bd = d; best = u; }
    }
    battle.focus = best ? best.id : null;
  }

  /* ---------- run end / title ---------- */
  function refreshTitle() {
    $("metaLine").textContent = "工廠屑鉄 " + meta.scrap + "  出撃 " + meta.runs + "  制圧 " + meta.wins;
    $("btnCont").disabled = !loadRun();
  }

  function startTitleLoop() {
    lastT = performance.now();
    cancelAnimationFrame(raf);
    loop(lastT);
  }

  /* ---------- input ---------- */
    $("btnNew").onclick = () => {
    D.sfx.ui();
    run = null;
    saveRun();
    openHangar("title");
  };
  $("btnCont").onclick = () => {
    const r = loadRun();
    if (!r) return;
    run = r;
    D.sfx.ui();
    if (run.pending && (run.pending.type === "combat" || run.pending.type === "elite" || run.pending.type === "boss")) {
      startBattle(run.pending.type);
    } else if (run.map) openMap();
    else openHangar("title");
  };
  $("btnHangarBack").onclick = () => {
    D.sfx.ui();
    if (hangarFrom === "map" && run && run.map) openMap();
    else {
      if (run && !run.map) { run = null; saveRun(); }
      show("sc-title");
      refreshTitle();
    }
  };
  $("btnDeploy").onclick = () => {
    D.sfx.ok();
    const st = computeStats(run.load, run.relics, run.legHp, run.hp);
    if (run.hp == null) run.hp = st.maxHp;
    if (!run.map) {
      meta.runs += 0;
      run.hp = st.maxHp;
      run.legHp = st.legs.slice();
    }
    saveRun();
    openMap();
  };
  $("btnMapHangar").onclick = () => openHangar("map");
  $("mapCanvas").onclick = clickMap;
  $("slotCol").onclick = (e) => {
    const b = e.target.closest("[data-slot]");
    if (!b) return;
    slotPick = b.dataset.slot;
    D.sfx.ui();
    renderHangar();
  };
  $("partList").onclick = (e) => {
    const b = e.target.closest("[data-part]");
    if (!b) return;
    const id = b.dataset.part;
    const unlocked = meta.unlocked.includes(id) || run.inv.includes(id);
    if (!unlocked) return unlockPart(id);
    const have = run.inv.includes(id) || id === "none" || id === "bare" || id === "stock";
    if (!have) return;
    const prevLegs = run.legHp;
    run.load[slotPick] = id;
    const st = computeStats(run.load, run.relics, null, run.hp);
    if (run.hp != null) run.hp = Math.min(run.hp, st.maxHp);
    run.legHp = prevLegs && prevLegs.length === st.lg.n ? prevLegs : st.legs.slice();
    D.sfx.ui();
    saveRun();
    renderHangar();
  };
  $("btnSpd").onclick = () => {
    if (!battle) return;
    battle.speed = battle.speed === 1 ? 2 : battle.speed === 2 ? 3 : 1;
  };
  $("btnPause").onclick = () => {
    if (!battle) return;
    battle.paused = !battle.paused;
    $("btnPause").textContent = battle.paused ? "再開" : "一時停止";
  };
  $("battle").onclick = battleClick;
  window.addEventListener("keydown", (e) => {
    if (!battle || $("sc-battle").classList.contains("hidden")) return;
    if (e.code === "Space") {
      e.preventDefault();
      if (battle.overCd <= 0) { battle.over = 2.2; battle.overCd = 8; }
    }
    if (e.key === "1") battle.speed = 1;
    if (e.key === "2") battle.speed = 2;
    if (e.key === "3") battle.speed = 3;
    if (e.key === "Escape") $("btnPause").click();
  });
  window.addEventListener("resize", () => { if (battle) resizeBattle(); });

  refreshTitle();
  startTitleLoop();

  /* self-check: stats and map connectivity */
  window.WF.check = function () {
    const st = computeStats(defaultLoadout(), [], null, null);
    if (!(st.maxHp > 0 && st.speed > 0 && st.lg.n === 6)) throw new Error("stats");
    const heavy = computeStats({ ...defaultLoadout(), chassis: "fortress", legs: "quad" }, [], null, null);
    if (!(heavy.overload > 0 && heavy.speed < st.speed)) throw new Error("overload");
    const map = genMap(0, 12345);
    const seen = new Set(["0-0", "0-1", "0-2"]);
    for (let f = 0; f < map.floors - 1; f++) {
      for (const n of map.nodes[f]) {
        if (!n.next.length) throw new Error("dead end");
        n.next.forEach((c) => seen.add(f + 1 + "-" + c));
      }
    }
    if (seen.size < 21) throw new Error("unreachable");
    return "ok";
  };
})();
