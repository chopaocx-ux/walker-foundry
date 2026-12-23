/* 脚機工廠 — 部品・遺物・敵・イベント */
(function (root) {
  const PARTS = {
    chassis: [
      { id: "scout", name: "軽量偵察胴", desc: "軽い。当たり判定も小さい。", hp: 78, weight: 8, power: 6, size: 15, unlock: 0 },
      { id: "standard", name: "標準装甲胴", desc: "癖がない基本胴体。", hp: 120, weight: 14, power: 8, size: 18, unlock: 0 },
      { id: "fortress", name: "重装要塞胴", desc: "厚い。重い。", hp: 188, weight: 24, power: 10, size: 21, unlock: 40 },
      { id: "reactor", name: "反応炉胴", desc: "出力が高い。装甲は薄い。", hp: 108, weight: 16, power: 16, size: 18, unlock: 55 },
    ],
    legs: [
      { id: "quad", name: "四脚高速", desc: "速いが転びやすい。", n: 4, speed: 1.28, stab: 0.68, carry: 24, unlock: 0 },
      { id: "hex", name: "六脚標準", desc: "速度と安定の折衷。", n: 6, speed: 1.0, stab: 1.0, carry: 32, unlock: 0 },
      { id: "octo", name: "八脚重装", desc: "重い荷物を運ぶ。", n: 8, speed: 0.82, stab: 1.38, carry: 42, unlock: 35 },
      { id: "leap", name: "跳躍脚", desc: "短時間の跳躍ができる。", n: 4, speed: 1.16, stab: 0.58, carry: 22, dash: 1, unlock: 45 },
      { id: "crab", name: "蟹脚", desc: "横移動が得意。", n: 6, speed: 0.96, stab: 1.12, carry: 30, strafe: 1.35, unlock: 50 },
    ],
    main: [
      { id: "mg", name: "機関砲", desc: "連射。反動は小さい。", dmg: 7, rate: 0.11, spd: 420, range: 210, spread: 0.08, recoil: 8, pellets: 1, splash: 0, unlock: 0 },
      { id: "cannon", name: "榴弾砲", desc: "遅いが範囲爆発。", dmg: 28, rate: 0.95, spd: 260, range: 240, spread: 0.03, recoil: 42, pellets: 1, splash: 46, unlock: 0 },
      { id: "rail", name: "レールガン", desc: "貫通。反動が大きい。", dmg: 46, rate: 1.35, spd: 680, range: 340, spread: 0.01, recoil: 70, pellets: 1, splash: 0, pierce: 3, unlock: 40 },
      { id: "flame", name: "火炎放射", desc: "近距離を焼く。", dmg: 4, rate: 0.05, spd: 180, range: 110, spread: 0.28, recoil: 4, pellets: 1, splash: 0, flame: 1, unlock: 30 },
      { id: "missile", name: "誘導弾倉", desc: "追尾する爆発弾。", dmg: 22, rate: 1.15, spd: 200, range: 280, spread: 0.12, recoil: 24, pellets: 1, splash: 38, home: 1, unlock: 60 },
    ],
    sub: [
      { id: "none", name: "なし", desc: "副砲なし。", dmg: 0, rate: 9, spd: 0, range: 0, spread: 0, recoil: 0, pellets: 0, splash: 0, unlock: 0 },
      { id: "twinmg", name: "連装機銃", desc: "近距離の手数。", dmg: 5, rate: 0.09, spd: 400, range: 160, spread: 0.12, recoil: 5, pellets: 1, splash: 0, unlock: 0 },
      { id: "shotgun", name: "散弾砲", desc: "至近でまとめて削る。", dmg: 6, rate: 0.72, spd: 340, range: 120, spread: 0.32, recoil: 28, pellets: 6, splash: 0, unlock: 25 },
      { id: "emp", name: "EMP砲", desc: "敵の動きを鈍らせる。", dmg: 8, rate: 1.4, spd: 300, range: 190, spread: 0.04, recoil: 12, pellets: 1, splash: 52, emp: 1, unlock: 45 },
    ],
    armor: [
      { id: "bare", name: "なし", desc: "装甲なし。軽い。", armor: 0, weight: 0, unlock: 0 },
      { id: "composite", name: "複合装甲", desc: "被ダメを減らす。", armor: 0.16, weight: 5, unlock: 0 },
      { id: "reactive", name: "反応装甲", desc: "爆発に強い。", armor: 0.1, weight: 6, boom: 0.45, unlock: 35 },
      { id: "spike", name: "棘装甲", desc: "接触した敵を削る。", armor: 0.08, weight: 4, spike: 10, unlock: 30 },
    ],
    engine: [
      { id: "stock", name: "標準機関", desc: "安定した出力。", speed: 1, power: 0, weight: 3, unlock: 0 },
      { id: "turbo", name: "過給機", desc: "速い。熱を持つ。", speed: 1.22, power: -1, weight: 3, heat: 1, unlock: 20 },
      { id: "silent", name: "静音機関", desc: "敵の初動が遅れる。", speed: 0.94, power: 1, weight: 3, silent: 1, unlock: 25 },
      { id: "nuclear", name: "核熱機関", desc: "出力が大きく上がる。", speed: 1.06, power: 5, weight: 6, unlock: 50 },
    ],
    module: [
      { id: "none", name: "なし", desc: "補助なし。", power: 0, weight: 0, unlock: 0 },
      { id: "drone", name: "修理ドローン", desc: "戦闘中に少しずつ直す。", power: 2, weight: 2, repair: 3.2, unlock: 0 },
      { id: "shield", name: "偏向盾", desc: "一定量の弾を防ぐ。", power: 3, weight: 3, shield: 36, unlock: 30 },
      { id: "mines", name: "地雷散布", desc: "移動中に地雷を落とす。", power: 2, weight: 2, mines: 1, unlock: 35 },
      { id: "radar", name: "索敵レーダー", desc: "射程と照準が伸びる。", power: 2, weight: 1, radar: 1.18, unlock: 20 },
    ],
  };

  const RELICS = [
    { id: "hotbarrel", name: "過熱砲身", desc: "連射+28%。たまに自傷。", fire: 1.28, self: 0.04 },
    { id: "ricochet", name: "跳弾板", desc: "15%で被弾を弾く。" },
    { id: "salvage", name: "残骸回収", desc: "撃破スクラップ+40%。" },
    { id: "manypod", name: "多脚信仰", desc: "脚が4本より多いほど加速。" },
    { id: "chain", name: "連鎖誘爆", desc: "撃破時に爆発する。" },
    { id: "gyro", name: "戦闘ジャイロ", desc: "安定+0.35。反動に強い。" },
    { id: "ammo", name: "増圧弾薬", desc: "弾速と威力+15%。" },
    { id: "panic", name: "緊急修理剤", desc: "戦闘開始時、耐久が低いと回復。" },
    { id: "heavy", name: "重量弾頭", desc: "威力+22%。機動-10%。" },
    { id: "swarm", name: "群れ狩り", desc: "小型への威力+35%。" },
    { id: "scope", name: "測距儀", desc: "射程+18%。" },
    { id: "grease", name: "関節グリス", desc: "脚の耐久が上がる。" },
    { id: "scrapheart", name: "屑鉄心臓", desc: "最大耐久+18。修理効率低下。" },
    { id: "overcharge", name: "過充電", desc: "出力+3。被弾時に火花。" },
    { id: "hunter", name: "照準補助", desc: "砲塔旋回が速くなる。" },
  ];

  const ENEMIES = {
    mite: { name: "小型機", r: 9, hp: 22, spd: 78, dmg: 6, rate: 0.7, range: 22, scrap: 4, score: 1, color: "#c45a3a" },
    gunner: { name: "固定砲台", r: 14, hp: 48, spd: 0, dmg: 9, rate: 0.85, range: 230, scrap: 8, score: 2, color: "#b08938", turret: 1 },
    walker: { name: "敵脚機", r: 16, hp: 70, spd: 52, dmg: 8, rate: 0.55, range: 180, scrap: 12, score: 3, color: "#8a4a42", legs: 6 },
    bomber: { name: "自爆虫", r: 11, hp: 18, spd: 96, dmg: 26, rate: 9, range: 16, scrap: 6, score: 2, color: "#d07030", boom: 1 },
    tank: { name: "重戦車", r: 20, hp: 140, spd: 32, dmg: 16, rate: 1.1, range: 200, scrap: 18, score: 4, color: "#6a5a48", splash: 28 },
    mortar: { name: "曲射砲", r: 15, hp: 56, spd: 18, dmg: 18, rate: 1.6, range: 300, scrap: 11, score: 3, color: "#7a6840", splash: 40, mortar: 1 },
    boss1: { name: "監視多脚", r: 28, hp: 420, spd: 36, dmg: 12, rate: 0.28, range: 250, scrap: 60, score: 20, color: "#a33a32", legs: 8, boss: 1 },
    boss2: { name: "双胴破城", r: 32, hp: 560, spd: 28, dmg: 18, rate: 0.7, range: 230, scrap: 80, score: 24, color: "#8a3030", legs: 6, boss: 1, splash: 36 },
    boss3: { name: "工廠守護機", r: 36, hp: 740, spd: 34, dmg: 14, rate: 0.22, range: 270, scrap: 120, score: 40, color: "#922828", legs: 8, boss: 1 },
  };

  const EVENTS = [
    { id: "scrapheap", name: "廃棄集積", text: "壊れた脚機の山がある。漁れば部品が出るかもしれない。", a: "漁る", b: "立ち去る" },
    { id: "blackmarket", name: "闇市の幌", text: "無言の商人が箱を開けた。中身は見えない。", a: "買う", b: "断る" },
    { id: "fieldrepair", name: "野戦修理", text: "放棄された整備台がある。まだ電源は生きている。", a: "修理する", b: "部品を剥ぐ" },
    { id: "overload", name: "過装填の誘い", text: "砲身に無理をさせれば火力は上がる。寿命は縮む。", a: "過装填する", b: "やめておく" },
    { id: "signal", name: "味方信号", text: "古い味方識別信号。応答するか、無視するか。", a: "応答する", b: "無視する" },
  ];

  const ACTS = [
    { name: "外縁廃棄帯", ground: "#3a4634", grid: "#6a7a58", fog: "#1a2218", sky: "#1c2822", hill: "#243028" },
    { name: "補給線", ground: "#463e32", grid: "#7a6e58", fog: "#1c1a16", sky: "#242018", hill: "#2c2820" },
    { name: "工廠中枢", ground: "#46343a", grid: "#7a5864", fog: "#1a1418", sky: "#22181c", hill: "#2c2026" },
  ];

  const START_UNLOCK = ["scout", "standard", "quad", "hex", "mg", "cannon", "none", "twinmg", "bare", "composite", "stock", "drone"];

  const SLOT_LABEL = {
    chassis: "胴体",
    legs: "脚部",
    main: "主砲",
    sub: "副砲",
    armor: "装甲",
    engine: "機関",
    module: "補助",
  };

  function partById(slot, id) {
    return PARTS[slot].find((p) => p.id === id);
  }

  function relicById(id) {
    return RELICS.find((r) => r.id === id);
  }

  root.WF = root.WF || {};
  Object.assign(root.WF, { PARTS, RELICS, ENEMIES, EVENTS, ACTS, START_UNLOCK, SLOT_LABEL, partById, relicById });
})(window);
