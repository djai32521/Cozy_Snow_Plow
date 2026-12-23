/* 코지 제설차 — Google AI Studio(Gemini API) + Three.js 작은 구형 행성 제설 + 보스전
 * Gemini 역할: ① 테마 → 행성 이름·주민 4명(부탁/감사 대사)·보스(이름·대사·체력·내려찍기 주기·속도)·날씨 (구조화 출력 → 게임 규칙에 반영)
 *              ② 플레이 기록 → '행성 신문' 기사 생성
 * 키가 없으면 기본 행성, ?demo 는 사전 생성 결과로 모든 AI 기능 체험 */
import * as THREE from "three";
import { $, $$, DEMO, S, initCore, t, esc, applyI18n, setupChrome, toast, gemini, langName, tone, noise } from "./core.js";

initCore("snowplow");

const RAD = 10, GW = 128, GH = 64, TW = 512, TH = 256, GOAL = 0.5;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* ---------- 렌더러·장면 ---------- */
const canvas = $("#cv");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.background = new THREE.Color("#1b2a4a");
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 500);
scene.add(new THREE.HemisphereLight("#cfe6ff", "#3a3f63", 1.25));
const sunL = new THREE.DirectionalLight("#ffe6c4", 1.6); sunL.position.set(30, 40, 20); scene.add(sunL);
scene.add(new THREE.AmbientLight("#ffffff", 0.25));

// 별·먼 행성
{
  const n = 900, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const v = V(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(140, 200)); pos.set([v.x, v.y, v.z], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: "#ffffff", size: 1.1, sizeAttenuation: false })));
  const moon = new THREE.Mesh(new THREE.SphereGeometry(6, 24, 16), new THREE.MeshBasicMaterial({ color: "#fff3c9" })); moon.position.set(-60, 45, -90); scene.add(moon);
  const p2 = new THREE.Mesh(new THREE.SphereGeometry(4, 20, 14), new THREE.MeshStandardMaterial({ color: "#ff9fb8", roughness: 1 })); p2.position.set(70, -20, -80); scene.add(p2);
  const ringG = new THREE.Mesh(new THREE.TorusGeometry(6.5, 0.4, 6, 40), new THREE.MeshBasicMaterial({ color: "#ffd1dc" })); ringG.position.copy(p2.position); ringG.rotation.x = 1.2; scene.add(ringG);
}

/* ---------- 행성 + 눈 텍스처 ---------- */
const ground = document.createElement("canvas"); ground.width = TW; ground.height = TH;
const snowC = document.createElement("canvas"); snowC.width = TW; snowC.height = TH; const SC = snowC.getContext("2d");
const compC = document.createElement("canvas"); compC.width = TW; compC.height = TH; const CC = compC.getContext("2d");
{
  const g = ground.getContext("2d");
  g.fillStyle = "#6e8c5a"; g.fillRect(0, 0, TW, TH);
  for (let i = 0; i < 2600; i++) { g.fillStyle = pick(["#5f7d4d", "#7c9a66", "#8a7a5a", "#647f52"]); g.fillRect(Math.random() * TW, Math.random() * TH, rand(1, 4), rand(1, 3)); }
  for (let i = 0; i < 60; i++) { g.fillStyle = "#9a9a8f"; g.beginPath(); g.arc(Math.random() * TW, Math.random() * TH, rand(1, 2.5), 0, 7); g.fill(); }
}
const compTex = new THREE.CanvasTexture(compC); compTex.colorSpace = THREE.SRGBColorSpace;
const dispTex = new THREE.CanvasTexture(snowC);
const planetMat = new THREE.MeshStandardMaterial({ map: compTex, displacementMap: dispTex, displacementScale: 0.32, roughness: 0.95 });
const planet = new THREE.Mesh(new THREE.SphereGeometry(RAD, 180, 110), planetMat); scene.add(planet);

// 격자(제설 상태) — 셀마다 단위벡터·면적 가중치
const cellV = [], cellW = new Float32Array(GW * GH), snow = new Uint8Array(GW * GH);
let wSum = 0;
for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
  const phi = ((i + 0.5) / GW) * Math.PI * 2, th = ((j + 0.5) / GH) * Math.PI;
  cellV.push(V(-Math.cos(phi) * Math.sin(th), Math.cos(th), Math.sin(phi) * Math.sin(th)));
  cellW[j * GW + i] = Math.sin(th); wSum += Math.sin(th);
}
const toUV = (u) => { const th = Math.acos(clamp(u.y, -1, 1)); let phi = Math.atan2(u.z, -u.x); if (phi < 0) phi += Math.PI * 2; return { px: (phi / (Math.PI * 2)) * TW, py: (th / Math.PI) * TH, th }; };
let texDirty = true;
function paint(u, r, add) {
  const a = r / RAD, ca = Math.cos(a);
  for (let k = 0; k < cellV.length; k++) if (cellV[k].dot(u) > ca) snow[k] = add ? 1 : 0;
  const { px, py, th } = toUV(u), ry = (a / Math.PI) * TH, rx = Math.min(TW / 2, ((a / (Math.PI * 2)) * TW) / Math.max(Math.sin(th), 0.08));
  SC.globalCompositeOperation = add ? "source-over" : "destination-out"; SC.fillStyle = add ? "#ffffff" : "#000";
  for (const ox of [-TW, 0, TW]) { SC.beginPath(); SC.ellipse(px + ox, py, rx, ry, 0, 0, Math.PI * 2); SC.fill(); }
  if (py - ry < 0) SC.fillRect(0, 0, TW, Math.max(0, ry - py + 1) * 0.6);
  if (py + ry > TH) SC.fillRect(0, TH - (py + ry - TH) * 0.6, TW, TH);
  SC.globalCompositeOperation = "source-over"; texDirty = true;
}
function resetSnow() {
  snow.fill(1); SC.globalCompositeOperation = "source-over"; SC.fillStyle = "#ffffff"; SC.fillRect(0, 0, TW, TH); texDirty = true;
}
function coverage() { let c = 0; for (let k = 0; k < snow.length; k++) if (!snow[k]) c += cellW[k]; return c / wSum; }
function refreshTex() {
  if (!texDirty) return; texDirty = false;
  CC.drawImage(ground, 0, 0);
  CC.globalAlpha = 1; CC.drawImage(snowC, 0, 0);
  // 눈 위 은은한 푸른 그늘
  CC.globalCompositeOperation = "source-atop"; CC.fillStyle = "rgba(170,200,255,.10)"; CC.fillRect(0, 0, TW, TH); CC.globalCompositeOperation = "source-over";
  compTex.needsUpdate = true; dispTex.needsUpdate = true;
}

/* ---------- 구면 배치 도우미 ---------- */
const tmpM = new THREE.Matrix4();
function orient(obj, up, fwd, h = 0) {
  const f = fwd.clone().addScaledVector(up, -fwd.dot(up)).normalize(), x = new THREE.Vector3().crossVectors(up, f).normalize();
  tmpM.makeBasis(x, up, f); obj.quaternion.setFromRotationMatrix(tmpM); obj.position.copy(up).multiplyScalar(RAD + h);
}
const tangentAny = (u) => { const a = Math.abs(u.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0); return a.addScaledVector(u, -a.dot(u)).normalize(); };
const angDist = (a, b) => Math.acos(clamp(a.dot(b), -1, 1)) * RAD;
function stepOn(u, dir, dist) { const n = u.clone().addScaledVector(dir, dist / RAD).normalize(); return n; }

/* ---------- 모델 ---------- */
const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, ...o });
function makePlow() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.55, 1.4), std("#ff6b3d")); body.position.y = 0.5; g.add(body);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.6, 0.65), std("#ff8a5c")); cab.position.set(0, 1.05, -0.3); g.add(cab);
  const win = new THREE.Mesh(new THREE.BoxGeometry(0.87, 0.3, 0.5), std("#9fd8ff", { emissive: "#2a6fa8", emissiveIntensity: 0.4 })); win.position.set(0, 1.12, -0.25); g.add(win);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.5, 0.12), std("#ffd23f", { metalness: 0.3 })); blade.position.set(0, 0.32, 0.95); blade.rotation.x = -0.35; g.add(blade);
  for (const s of [-1, 1]) { const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.45), std("#555")); arm.position.set(s * 0.35, 0.38, 0.72); g.add(arm); }
  const wheels = [];
  for (const [x, z] of [[-0.55, 0.45], [0.55, 0.45], [-0.55, -0.45], [0.55, -0.45]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.22, 14), std("#2b2b33")); w.rotation.z = Math.PI / 2; w.position.set(x, 0.26, z); g.add(w); wheels.push(w); }
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshBasicMaterial({ color: "#ffb020" })); beacon.position.set(0, 1.45, -0.3); g.add(beacon);
  const sh = new THREE.Mesh(new THREE.CircleGeometry(1.0, 20), new THREE.MeshBasicMaterial({ color: "#000", transparent: true, opacity: 0.25, depthWrite: false })); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.04; g.add(sh);
  scene.add(g); return { g, wheels, beacon };
}
function makeHouse(color) {
  const g = new THREE.Group();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.3, 1.6), std(color)); wall.position.y = 0.65; g.add(wall);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.55, 1.0, 4), std("#8a4b3a")); roof.position.y = 1.8; roof.rotation.y = Math.PI / 4; g.add(roof);
  const roofSnow = new THREE.Mesh(new THREE.ConeGeometry(1.2, 0.6, 4), std("#f6faff")); roofSnow.position.y = 2.1; roofSnow.rotation.y = Math.PI / 4; g.add(roofSnow);
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.75, 0.05), std("#5a3b2a")); door.position.set(0, 0.38, 0.81); g.add(door);
  for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.3, 0.05), new THREE.MeshBasicMaterial({ color: "#ffd98a" })); w.position.set(s * 0.55, 0.8, 0.81); g.add(w); }
  const ch = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.6, 0.25), std("#7a6a6a")); ch.position.set(0.5, 2.0, -0.3); g.add(ch);
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.62, 40), new THREE.MeshBasicMaterial({ color: "#ff7b4a", transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2;
  scene.add(g); return { g, ring };
}
function makeTree() {
  const g = new THREE.Group();
  const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.5, 6), std("#6b4a2b")); tr.position.y = 0.25; g.add(tr);
  const c1 = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.1, 7), std("#2f6e4f")); c1.position.y = 0.95; g.add(c1);
  const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.8, 7), std("#3b8a60")); c2.position.y = 1.45; g.add(c2);
  const sn = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.35, 7), std("#ffffff")); sn.position.y = 1.78; g.add(sn);
  scene.add(g); return g;
}
function makeGift() {
  const g = new THREE.Group(), col = pick(["#ff4d6d", "#4aa8ff", "#7bd389", "#b06bff", "#ffb020"]);
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 0.5), std(col, { emissive: col, emissiveIntensity: 0.25 })); b.position.y = 0.4; g.add(b);
  const r1 = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.47, 0.1), std("#fff6c2")); r1.position.y = 0.4; g.add(r1);
  const r2 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.47, 0.52), std("#fff6c2")); r2.position.y = 0.4; g.add(r2);
  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.04, 6, 12), std("#fff6c2")); bow.position.y = 0.7; g.add(bow);
  scene.add(g); return g;
}
function makeBoss() {
  const g = new THREE.Group(), white = std("#f7fbff", { roughness: 0.9 });
  const b1 = new THREE.Mesh(new THREE.SphereGeometry(1.25, 24, 18), white); b1.position.y = 1.1; g.add(b1);
  const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.9, 22, 16), white); b2.position.y = 2.75; g.add(b2);
  const b3 = new THREE.Mesh(new THREE.SphereGeometry(0.65, 20, 14), white); b3.position.y = 3.95; g.add(b3);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), std("#111")); e.position.set(s * 0.22, 4.08, 0.57); g.add(e); }
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.55, 8), std("#ff8a1c")); nose.position.set(0, 3.95, 0.85); nose.rotation.x = Math.PI / 2; g.add(nose);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.3, 10, 1, true), std("#ffcc33", { metalness: 0.6, roughness: 0.3, side: THREE.DoubleSide })); crown.position.y = 4.62; g.add(crown);
  for (let i = 0; i < 5; i++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.28, 6), std("#ffcc33", { metalness: 0.6 })); const a = (i / 5) * Math.PI * 2; sp.position.set(Math.cos(a) * 0.44, 4.88, Math.sin(a) * 0.44); g.add(sp); }
  for (const s of [-1, 1]) { const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.6, 6), std("#6b4a2b")); arm.position.set(s * 1.4, 3.0, 0); arm.rotation.z = s * 1.0; g.add(arm); }
  const coreM = new THREE.MeshStandardMaterial({ color: "#6fc3ff", emissive: "#2f8cff", emissiveIntensity: 0.3 });
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.38, 0), coreM); core.position.set(0, 2.75, 0.85); g.add(core);
  const stars = new THREE.Group(); for (let i = 0; i < 4; i++) { const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.16), new THREE.MeshBasicMaterial({ color: "#ffe066" })); s.position.set(Math.cos(i * 1.57) * 0.9, 4.9, Math.sin(i * 1.57) * 0.9); stars.add(s); } g.add(stars);
  const sh = new THREE.Mesh(new THREE.CircleGeometry(1.4, 24), new THREE.MeshBasicMaterial({ color: "#000", transparent: true, opacity: 0.25, depthWrite: false })); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.05; g.add(sh);
  g.scale.setScalar(0.95); g.visible = false; scene.add(g);
  const target = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.0, 48), new THREE.MeshBasicMaterial({ color: "#ff3b3b", transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false })); target.rotation.x = -Math.PI / 2;
  const tg = new THREE.Group(); tg.add(target); tg.visible = false; scene.add(tg);
  return { g, core, coreM, stars, tg, target };
}
const plow = makePlow(), boss = makeBoss();

// 눈발 파티클 (둥근 점 텍스처)
function dotTex() { const c = document.createElement("canvas"); c.width = c.height = 32; const g = c.getContext("2d"), r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.5, "rgba(255,255,255,.8)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); }
const FLK = 700, flkPos = new Float32Array(FLK * 3), flk = [];
const flkGeo = new THREE.BufferGeometry(); flkGeo.setAttribute("position", new THREE.BufferAttribute(flkPos, 3));
scene.add(new THREE.Points(flkGeo, new THREE.PointsMaterial({ color: "#ffffff", size: 0.09, map: dotTex(), transparent: true, opacity: 0.9, depthWrite: false })));
for (let i = 0; i < FLK; i++) flk.push(V(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(RAD + 1, RAD + 14)));
// 제설 스프레이
const SPR = 60, sprays = [];
const sprMat = new THREE.MeshBasicMaterial({ color: "#ffffff" }), sprGeo = new THREE.SphereGeometry(0.09, 6, 5);
for (let i = 0; i < SPR; i++) { const m = new THREE.Mesh(sprGeo, sprMat); m.visible = false; scene.add(m); sprays.push({ m, v: V(0, 0, 0), t: 0 }); }
let sprI = 0;
function spray(at, vel) { const s = sprays[sprI++ % SPR]; s.m.position.copy(at); s.v.copy(vel); s.t = 0.7; s.m.visible = true; }

/* ---------- 게임 상태 ---------- */
const G = { phase: "menu", data: null, src: "preset", t: 0, gifts: 0, hearts: 3, hits: 0, stuns: 0, boosts: 0, score: 0, houses: [], trees: [], giftObjs: [], boss: null, fall: 0, newsDone: false };
const P = { u: V(0, 1, 0), h: V(0, 0, 1), v: 0, boost: 0, cool: 0, stun: 0 };
const HOUSE_COL = ["#ffd1a6", "#bfe3ff", "#ffc6d9", "#d8f0c6"];

function planetData() { return G.src === "ai" ? G.data : DEMO ? I18N[S.lang].demo : I18N[S.lang].preset; }

function buildPlanet() {
  for (const h of G.houses) { scene.remove(h.obj.g); scene.remove(h.obj.ring); }
  for (const tr of G.trees) scene.remove(tr.g);
  for (const gf of G.giftObjs) scene.remove(gf.g);
  G.houses = []; G.trees = []; G.giftObjs = [];
  resetSnow();
  const D = planetData();
  const dirs = [V(1, 0.55, 1), V(-1, -0.6, 1), V(-1, 0.5, -1), V(1, -0.5, -1)].map((v) => v.normalize());
  D.residents.slice(0, 4).forEach((r, i) => {
    const u = dirs[i], fwd = tangentAny(u).applyAxisAngle(u, i * 1.3), obj = makeHouse(HOUSE_COL[i]);
    orient(obj.g, u, fwd, 0);
    const zone = stepOn(u, fwd, 2.6); orient(obj.ring, zone, fwd, 0.36); obj.ring.rotateX(-Math.PI / 2);
    const cells = []; for (let k = 0; k < cellV.length; k++) if (angDist(cellV[k], zone) < 1.5) cells.push(k);
    G.houses.push({ r, u, zone, cells, obj, done: false });
  });
  let tries = 0;
  while (G.trees.length < 46 && tries++ < 800) {
    const u = V(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
    if (G.houses.some((h) => angDist(u, h.u) < 3.2 || angDist(u, h.zone) < 2.4) || angDist(u, V(0, 1, 0)) < 3 || G.trees.some((t) => angDist(t.u, u) < 1.4)) continue;
    const g = makeTree(); orient(g, u, tangentAny(u), 0.15); const s = rand(0.8, 1.35); g.scale.setScalar(s); G.trees.push({ u, g, r: 0.5 * s });
  }
  tries = 0;
  while (G.giftObjs.length < 9 && tries++ < 500) {
    const u = V(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
    if (G.houses.some((h) => angDist(u, h.u) < 2.5) || G.trees.some((t) => angDist(t.u, u) < 1.2) || G.giftObjs.some((t) => angDist(t.u, u) < 3)) continue;
    G.giftObjs.push({ u, g: makeGift(), got: false });
  }
  renderStart();
}

/* ---------- 진행 ---------- */
function startGame() {
  buildPlanet();
  const D = planetData();
  G.phase = "play"; G.t = 0; G.gifts = 0; G.hearts = 3; G.hits = 0; G.stuns = 0; G.boosts = 0; G.newsDone = false; G.snowT = 0;
  P.u = V(0.05, 1, 0.1).normalize(); P.h = tangentAny(P.u); P.v = 0; P.boost = 0; P.cool = 0; P.stun = 0;
  G.boss = { hp: D.boss.hp, max: D.boss.hp, u: V(0, -1, 0), h: V(1, 0, 0), state: "off", t: 0, from: null, to: null, nextSlam: D.boss.slamEvery, hurt: 0 };
  boss.g.visible = false; boss.tg.visible = false; $("#bossBar").hidden = true;
  $("#startScr").hidden = true; $("#endScr").hidden = true; $("#hud").hidden = false;
  $("#pad").hidden = !matchMedia("(pointer: coarse)").matches;
  $("#news").innerHTML = esc(t("newsEmpty")); $("#news").classList.add("muted");
  renderQuests(); hud();
  if (D.weather === "blizzard") toast(t("blizzard"));
}
function bossStart() {
  const D = planetData(), B = G.boss;
  G.phase = "boss"; B.state = "walk"; B.t = 0; B.nextSlam = 3;
  B.u = P.u.clone().multiplyScalar(-1).add(V(0.1, 0.05, 0)).normalize(); B.h = tangentAny(B.u);
  boss.g.visible = true; $("#bossBar").hidden = false; $("#bossName").textContent = D.boss.name;
  pop(t("bossCome", { n: D.boss.name })); say(D.boss.intro, "boss", 3000);
  tone([[196, 0.25], [185, 0.25], [147, 0.5]], "sawtooth", 0.08); hud();
}
function update(dt) {
  G.t += dt;
  const D = planetData(), B = G.boss;
  // 입력
  let fwd = 0, steer = 0;
  if (keys.has("ArrowUp") || keys.has("KeyW")) fwd += 1; if (keys.has("ArrowDown") || keys.has("KeyS")) fwd -= 1;
  if (keys.has("ArrowLeft") || keys.has("KeyA")) steer += 1; if (keys.has("ArrowRight") || keys.has("KeyD")) steer -= 1;
  if (P.stun > 0) { P.stun -= dt; fwd = 0; steer = 0; }
  P.cool -= dt; P.boost -= dt;
  const vmax = P.boost > 0 ? 12 : 7;
  P.v += fwd * 14 * dt; if (!fwd) P.v *= Math.pow(0.12, dt); if (P.boost > 0) P.v = Math.max(P.v, 11);
  P.v = clamp(P.v, -3.5, vmax);
  if (steer) P.h.applyAxisAngle(P.u, steer * 2.4 * dt * (P.v < -0.1 ? -1 : 1) * clamp(Math.abs(P.v) / 3 + 0.35, 0, 1));
  // 이동
  const nu = stepOn(P.u, P.h, P.v * dt);
  P.h.addScaledVector(nu, -P.h.dot(nu)).normalize(); P.u.copy(nu);
  // 충돌
  for (const h of G.houses) { const d = angDist(P.u, h.u); if (d < 1.7) { const away = P.u.clone().sub(h.u).addScaledVector(P.u, -P.u.clone().sub(h.u).dot(P.u)).normalize(); P.u = stepOn(P.u, away, 1.7 - d); P.v *= -0.3; } }
  for (const tr of G.trees) { const d = angDist(P.u, tr.u); if (d < tr.r + 0.5) { const away = P.u.clone().sub(tr.u).addScaledVector(P.u, -P.u.clone().sub(tr.u).dot(P.u)).normalize(); P.u = stepOn(P.u, away, tr.r + 0.5 - d); P.v *= 0.4; } }
  // 제설
  if (Math.abs(P.v) > 0.6) {
    const bladeAt = stepOn(P.u, P.h, P.v > 0 ? 0.9 : -0.6);
    const before = coverageNear(bladeAt);
    paint(bladeAt, 1.15, false);
    if (before && Math.random() < 0.8) { const side = new THREE.Vector3().crossVectors(P.u, P.h).multiplyScalar(pick([-1, 1]) * rand(2, 4)); spray(bladeAt.clone().multiplyScalar(RAD + 0.4), side.addScaledVector(P.u, rand(2.5, 4)).addScaledVector(P.h, P.v * 0.3)); if (Math.random() < 0.08) noise(0.05, 0.05, 700); }
  }
  // 눈 내림
  G.snowT -= dt;
  if (G.snowT <= 0) { G.snowT = D.weather === "blizzard" ? 0.75 : D.weather === "calm" ? 2.2 : 1.3; const u = V(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(); if (angDist(u, P.u) > 4) paint(u, rand(0.7, 1.3), true); }
  // 선물
  for (const gf of G.giftObjs) if (!gf.got && angDist(gf.u, P.u) < 1.1) { gf.got = true; gf.g.visible = false; G.gifts++; pop(t("gift")); tone([[784, 0.07], [1047, 0.07], [1319, 0.12]], "triangle", 0.12); }
  // 집 앞
  for (const h of G.houses) if (!h.done) { let c = 0; for (const k of h.cells) if (!snow[k]) c++; if (c / h.cells.length > 0.86) { h.done = true; h.obj.ring.material.color.set("#5fd38a"); pop(t("houseDone", { n: h.r.name })); say(h.r.thanks, h, 2800); tone([[523, 0.1], [659, 0.1], [784, 0.18]], "triangle", 0.13); renderQuests(); } }
  // 보스
  if (G.phase === "play" && coverage() >= GOAL) bossStart();
  if (G.phase === "boss") updateBoss(dt, D, B);
  if ((G.fr = (G.fr || 0) + 1) % 8 === 0) hud();
}
let covCache = 0;
function coverageNear(u) { const ca = Math.cos(1.1 / RAD); for (let k = 0; k < cellV.length; k += 1) if (snow[k] && cellV[k].dot(u) > ca) return true; return false; }
function updateBoss(dt, D, B) {
  B.t += dt; B.hurt -= dt;
  const toP = P.u.clone().sub(B.u).addScaledVector(B.u, -P.u.clone().sub(B.u).dot(B.u));
  if (toP.lengthSq() > 1e-6) B.h.lerp(toP.normalize(), Math.min(1, dt * 3)).normalize();
  if (B.state === "walk") {
    const far = angDist(B.u, P.u) > 9;
    B.u = stepOn(B.u, B.h, (1.0 + D.boss.speed * 0.17) * (far ? 3 : 1) * dt); B.h.addScaledVector(B.u, -B.h.dot(B.u)).normalize();
    B.nextSlam -= dt;
    if (B.nextSlam <= 0 && !far) { B.state = "jump"; B.t = 0; B.from = B.u.clone(); B.to = P.u.clone(); boss.tg.visible = true; orient(boss.tg, B.to, tangentAny(B.to), 0.38); pop(t("bossFall")); say(pick(D.boss.taunts), "boss", 1600); tone([[330, 0.1], [440, 0.1], [550, 0.1]], "square", 0.07); }
    // 평소 접촉: 튕겨 냄
    if (angDist(B.u, P.u) < 2.2 && P.stun <= 0) { P.v = -5; P.h.multiplyScalar(1); }
  } else if (B.state === "jump") {
    const k = Math.min(1, B.t / 1.6);
    B.u = new THREE.Vector3().copy(B.from).lerp(B.to, k).normalize(); B.air = Math.sin(k * Math.PI) * 6;
    boss.target.scale.setScalar(0.4 + k * 0.6);
    if (k >= 1) {
      B.state = "dizzy"; B.t = 0; B.air = 0; boss.tg.visible = false;
      paint(B.to, 3.4, true); paint(B.to, 1.5, false);
      noise(0.5, 0.5, 300); tone([[80, 0.35]], "sawtooth", 0.15); shake = 0.6;
      for (let i = 0; i < 20; i++) spray(B.to.clone().multiplyScalar(RAD + 0.5), V(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(5).addScaledVector(B.to, 4));
      if (angDist(B.to, P.u) < 3.2) { P.stun = 1.4; G.hearts--; G.stuns++; P.v = -4; pop(t("stunned")); if (G.hearts <= 0) return endGame(false); }
    }
  } else if (B.state === "dizzy") {
    if (angDist(B.u, P.u) < 2.6 && P.v > 2) {
      B.hp--; G.hits++; B.hurt = 0.5; shake = 0.4; P.v = -6; pop(t("bossHit")); tone([[660, 0.08], [990, 0.12]], "square", 0.12); noise(0.2, 0.4, 1200);
      if (B.hp <= 0) { pop(t("bossDown")); return setTimeout(() => endGame(true), 900), (G.phase = "won"); }
      B.state = "walk"; B.nextSlam = D.boss.slamEvery; B.u = stepOn(B.u, B.h, -3); say(pick(D.boss.taunts), "boss", 1800);
    } else if (B.t > 3.2) { B.state = "walk"; B.nextSlam = D.boss.slamEvery; }
  }
}
function endGame(won) {
  if (G.phase === "end") return;
  G.phase = "end"; const cov = coverage();
  G.score = Math.max(0, Math.round(cov * 1000 + G.houses.filter((h) => h.done).length * 200 + G.gifts * 50 + G.hits * 300 + (won ? 1000 : 0) - G.t * 2));
  $("#endKick").textContent = won ? t("endWin") : t("endLose"); $("#endTitle").textContent = won ? t("win") : t("lose");
  const k = [[t("kScore"), G.score.toLocaleString()], [t("kCov"), Math.round(cov * 100) + "%"], [t("kHouse"), `${G.houses.filter((h) => h.done).length}/4`], [t("kGift"), G.gifts], [t("kTime"), fmt(G.t)], [t("kHits"), G.hits], [t("kStun"), G.stuns], [t("kBoost"), G.boosts]];
  $("#endKpis").innerHTML = k.map(([a, b]) => `<div class="kpi"><span>${a}</span><b>${b}</b></div>`).join("");
  $("#hud").hidden = true; $("#endScr").hidden = false; G.won = won;
  won ? tone([[523, 0.12], [659, 0.12], [784, 0.12], [1047, 0.35]], "triangle", 0.13) : tone([[392, 0.2], [330, 0.2], [262, 0.4]], "triangle", 0.12);
}
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/* ---------- HUD ---------- */
function hud() {
  const c = coverage();
  $("#hCov").textContent = Math.round(c * 100) + "%"; $("#hCovBar").style.width = Math.min(100, (c / GOAL) * 100) + "%";
  $("#hHouse").textContent = `${G.houses.filter((h) => h.done).length}/4`; $("#hGift").textContent = G.gifts; $("#hTime").textContent = fmt(G.t);
  if (G.boss) { $("#bossHp").style.width = (G.boss.hp / G.boss.max) * 100 + "%"; $("#hearts").textContent = "❤️".repeat(Math.max(0, G.hearts)) + "🤍".repeat(3 - Math.max(0, G.hearts)); }
}
function renderQuests() {
  $("#quests").innerHTML = `<h4>${t("questTitle")} · ${t("goal")}</h4>` + G.houses.map((h) => `<div class="q ${h.done ? "done" : ""}"><span>${h.done ? "✅" : h.r.emoji}</span><div><b>${esc(h.r.name)}</b>${esc(h.done ? h.r.thanks : h.r.request)}</div></div>`).join("");
}
function pop(msg) { const el = $("#pop"); el.textContent = msg; el.classList.remove("on"); void el.offsetWidth; el.classList.add("on"); }
let bubble = null, bubbleT = 0;
function say(txt, who, ms = 2200) { bubble = { txt, who }; const b = $("#bubble"); b.textContent = txt; b.hidden = false; clearTimeout(bubbleT); bubbleT = setTimeout(() => { b.hidden = true; bubble = null; }, ms); }
const pv = new THREE.Vector3();
function placeBubble() {
  if (!bubble) return;
  if (bubble.who === "boss") pv.copy(boss.g.position).addScaledVector(G.boss.u, 5.2); else pv.copy(bubble.who.u).multiplyScalar(RAD + 2.8);
  pv.project(camera); const b = $("#bubble");
  b.style.left = clamp(((pv.x + 1) / 2) * innerWidth, 120, innerWidth - 120) + "px"; b.style.top = clamp(((1 - pv.y) / 2) * innerHeight, 120, innerHeight - 40) + "px";
}

/* ---------- 렌더 루프 ---------- */
const keys = new Set(); let last = 0, tt = 0, shake = 0;
const camPos = V(0, RAD + 8, 12), camUp = V(0, 1, 0);
function loop(ts) {
  const dt = Math.min(0.05, (ts - last) / 1000 || 0); last = ts; tt += dt;
  if (G.phase === "play" || G.phase === "boss") update(dt);
  // 오브젝트 배치
  orient(plow.g, P.u, P.h, 0.02 + (P.stun > 0 ? Math.abs(Math.sin(tt * 20)) * 0.2 : 0));
  plow.wheels.forEach((w) => (w.rotation.x += P.v * dt * 3));
  plow.beacon.material.color.setHSL(0.09, 1, 0.45 + Math.abs(Math.sin(tt * 6)) * 0.35);
  for (const gf of G.giftObjs) if (!gf.got) { orient(gf.g, gf.u, tangentAny(gf.u).applyAxisAngle(gf.u, tt * 1.5), 0.15 + Math.sin(tt * 3) * 0.12); }
  for (const h of G.houses) h.obj.ring.material.opacity = h.done ? 0.9 : 0.55 + Math.sin(tt * 4) * 0.35;
  if (G.boss && boss.g.visible) {
    const B = G.boss; orient(boss.g, B.u, B.h, 0.1 + (B.air || 0) + (B.state === "walk" ? Math.abs(Math.sin(tt * 4)) * 0.25 : 0));
    const dz = B.state === "dizzy"; boss.coreM.emissiveIntensity = dz ? 1.6 + Math.sin(tt * 12) * 0.6 : 0.3; boss.stars.visible = dz; boss.stars.rotation.y += dt * 4;
    boss.g.children[0].material.color.set(B.hurt > 0 ? "#ffb3b3" : "#f7fbff");
  }
  for (const s of sprays) if (s.t > 0) { s.t -= dt; s.v.addScaledVector(s.m.position.clone().normalize(), -12 * dt); s.m.position.addScaledVector(s.v, dt); s.m.scale.setScalar(Math.max(0.1, s.t * 1.4)); if (s.t <= 0 || s.m.position.length() < RAD) s.m.visible = false; }
  // 눈발
  const pp = P.u.clone().multiplyScalar(RAD);
  for (let i = 0; i < FLK; i++) { const f = flk[i]; f.addScaledVector(f.clone().normalize(), -2.4 * dt); f.x += Math.sin(tt + i) * dt * 0.3; if (f.length() < RAD || f.distanceTo(pp) > 20) f.copy(pp).add(V(rand(-14, 14), rand(-14, 14), rand(-14, 14))).setLength(rand(RAD + 3, RAD + 16)); flkPos[i * 3] = f.x; flkPos[i * 3 + 1] = f.y; flkPos[i * 3 + 2] = f.z; }
  flkGeo.attributes.position.needsUpdate = true;
  refreshTex();
  // 카메라
  const port = innerWidth < innerHeight;
  if (G.phase === "menu") {
    planet.rotation.y = 0; const a = tt * 0.15; camPos.set(Math.cos(a) * 30, 12, Math.sin(a) * 30); camUp.set(0, 1, 0); camera.position.copy(camPos); camera.up.copy(camUp); camera.lookAt(0, 0, 0);
  } else {
    const want = P.u.clone().multiplyScalar(RAD + (port ? 9.5 : 7.4)).addScaledVector(P.h, port ? -9.5 : -9.2);
    camPos.lerp(want, 1 - Math.pow(0.004, dt)); camUp.lerp(P.u, 1 - Math.pow(0.004, dt)).normalize();
    camera.position.copy(camPos); camera.up.copy(camUp);
    if (shake > 0) { shake -= dt; camera.position.add(V(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(shake * 0.5)); }
    camera.lookAt(P.u.clone().multiplyScalar(RAD + 0.6).addScaledVector(P.h, 4.2));
  }
  renderer.render(scene, camera);
  placeBubble();
  requestAnimationFrame(loop);
}
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.fov = innerWidth < innerHeight ? 70 : 55; camera.updateProjectionMatrix(); }
addEventListener("resize", resize);

/* ---------- Gemini ---------- */
const EMOJI = ["🐻", "🐰", "🦊", "🐧", "🐱", "🦉", "🐶", "🐹", "🦌", "🐼"];
const PLANET_SCHEMA = {
  type: "OBJECT",
  properties: {
    planetName: { type: "STRING" }, intro: { type: "STRING", description: "2문장" }, weather: { type: "STRING", enum: ["calm", "snowy", "blizzard"] },
    residents: { type: "ARRAY", minItems: 4, maxItems: 4, items: { type: "OBJECT", properties: { name: { type: "STRING" }, emoji: { type: "STRING", enum: EMOJI }, request: { type: "STRING" }, thanks: { type: "STRING" } }, required: ["name", "emoji", "request", "thanks"] } },
    boss: { type: "OBJECT", properties: { name: { type: "STRING" }, intro: { type: "STRING" }, taunts: { type: "ARRAY", items: { type: "STRING" } }, hp: { type: "INTEGER", minimum: 2, maximum: 5 }, slamEvery: { type: "NUMBER", minimum: 4, maximum: 8 }, speed: { type: "INTEGER", minimum: 1, maximum: 10 } }, required: ["name", "intro", "taunts", "hp", "slamEvery", "speed"] },
  },
  required: ["planetName", "intro", "weather", "residents", "boss"],
};
async function genPlanet() {
  if (DEMO) { const b = $("#genBtn"); b.disabled = true; $("#planetIntro").textContent = t("generating"); setTimeout(() => { buildPlanet(); toast(t("genDone", { n: planetData().planetName })); b.disabled = false; tone([[523, 0.08], [784, 0.12]]); }, 1100); return; }
  if (!S.key) { toast(t("needKey")); $("#keyBtn").click(); return; }
  const btn = $("#genBtn"); btn.disabled = true; $("#planetIntro").textContent = t("generating");
  try {
    const theme = $("#themeIn").value.trim() || (S.lang === "ko" ? "아늑한 겨울 마을" : "a cozy winter village");
    const r = await gemini(`Design a tiny snowy planet for a cozy snow-plow game. Theme: "${theme}".
Give 4 residents (cute characters) who are snowed in: request = what they need (1 sentence), thanks = what they say when their doorway is cleared (short).
The boss tries to bury the planet in snow again: name, intro line, 3 short taunts, hp 2-5, slamEvery seconds 4-8 (lower = harder), speed 1-10.
weather: calm | snowy | blizzard. Keep everything warm, funny and family friendly. Write all text in ${langName()}.`, PLANET_SCHEMA, { temperature: 1 });
    r.residents = (r.residents || []).slice(0, 4); if (r.residents.length < 4) throw new Error("residents");
    r.residents.forEach((x) => { if (!EMOJI.includes(x.emoji)) x.emoji = "🐻"; });
    r.boss.hp = clamp(Math.round(r.boss.hp || 3), 2, 5); r.boss.slamEvery = clamp(+r.boss.slamEvery || 6, 4, 8); r.boss.speed = clamp(Math.round(r.boss.speed || 5), 1, 10);
    r.boss.taunts = (r.boss.taunts || []).filter(Boolean); if (!r.boss.taunts.length) r.boss.taunts = ["…"];
    if (!["calm", "snowy", "blizzard"].includes(r.weather)) r.weather = "snowy";
    G.data = r; G.src = "ai"; toast(t("genDone", { n: r.planetName })); buildPlanet();
  } catch (e) { toast(t("fail") + ": " + e.message); renderStart(); }
  btn.disabled = false;
}
const NEWS_SCHEMA = { type: "OBJECT", properties: { headline: { type: "STRING" }, deck: { type: "STRING" }, body: { type: "STRING" }, quote: { type: "STRING" } }, required: ["headline", "deck", "body", "quote"] };
function newsHtml(n) { return `<h2>${esc(n.headline)}</h2><p class="deck">${esc(n.deck)}</p><p>${esc(n.body)}</p><blockquote>${esc(n.quote)}</blockquote>`; }
async function news() {
  const box = $("#news"), cov = Math.round(coverage() * 100);
  const fill = (s) => String(s).replace(/\{(\w+)\}/g, (_, k) => ({ time: fmt(G.t), cov, gift: G.gifts, hits: G.hits }[k] ?? ""));
  if (DEMO) { const d = I18N[S.lang].demoNews; box.classList.remove("muted"); box.innerHTML = newsHtml({ headline: fill(d.headline), deck: fill(d.deck), body: fill(d.body), quote: fill(d.quote) }); return; }
  if (!S.key) { toast(t("needKey")); $("#keyBtn").click(); return; }
  const btn = $("#newsBtn"); btn.disabled = true; box.textContent = t("writing");
  try {
    const D = planetData();
    const data = { planet: D.planetName, weather: D.weather, won: !!G.won, time: fmt(G.t), clearedPercent: cov, housesCleared: G.houses.filter((h) => h.done).map((h) => h.r.name), gifts: G.gifts, boss: D.boss.name, bossHits: G.hits, timesHitBySnowBomb: G.stuns, score: G.score };
    const n = await gemini(`You are a reporter for the tiny planet's local newspaper. Write a short, warm and funny news story about today's snow-plow mission (JSON below).
headline (punchy), deck (one-line subheading), body (4-5 sentences with the real numbers), quote (one resident quote with their name). Write in ${langName()}.\n${JSON.stringify(data)}`, NEWS_SCHEMA, { temperature: 0.9 });
    box.classList.remove("muted"); box.innerHTML = newsHtml(n);
  } catch (e) { box.textContent = t("fail") + ": " + e.message; }
  btn.disabled = false;
}
function renderStart() {
  const D = planetData();
  $("#planetName").textContent = "🪐 " + D.planetName; $("#planetIntro").textContent = D.intro;
  $("#srcTag").textContent = G.src === "ai" ? t("srcAI") : DEMO ? t("srcDemo") : t("srcPreset");
  $("#residents").innerHTML = D.residents.map((r) => `<li>${r.emoji} <b>${esc(r.name)}</b>${esc(r.request)}</li>`).join("") + `<li>👑 <b>${esc(D.boss.name)}</b>${esc(D.boss.intro)}</li>`;
}

/* ---------- 입력 ---------- */
addEventListener("keydown", (e) => {
  if (e.target.closest?.("input,select,dialog")) return;
  keys.add(e.code);
  if (e.code.startsWith("Arrow") || e.code === "Space") e.preventDefault();
  if (e.code === "Space" && (G.phase === "play" || G.phase === "boss") && P.cool <= 0) { P.boost = 1.2; P.cool = 3; G.boosts++; tone([[300, 0.06], [600, 0.12]], "sawtooth", 0.07); }
});
addEventListener("keyup", (e) => keys.delete(e.code));
$$("#pad button").forEach((b) => {
  const k = b.dataset.k;
  b.addEventListener("pointerdown", (e) => { e.preventDefault(); b.classList.add("on"); dispatchEvent(new KeyboardEvent("keydown", { code: k })); });
  const upf = () => { b.classList.remove("on"); dispatchEvent(new KeyboardEvent("keyup", { code: k })); };
  b.addEventListener("pointerup", upf); b.addEventListener("pointerleave", upf); b.addEventListener("pointercancel", upf);
});
$("#startBtn").onclick = () => { tone([[523, 0.08], [784, 0.1]]); startGame(); };
$("#againBtn").onclick = () => { $("#endScr").hidden = true; $("#startScr").hidden = false; G.phase = "menu"; buildPlanet(); };
$("#genBtn").onclick = genPlanet;
$("#newsBtn").onclick = news;

setupChrome({ onLang: () => { if (G.src !== "ai") buildPlanetTextOnly(); renderStart(); if (G.houses.length) renderQuests(); } });
function buildPlanetTextOnly() { const D = planetData(); G.houses.forEach((h, i) => (h.r = D.residents[i])); }
resize(); buildPlanet();
if (DEMO) toast(t("demoOn"));
requestAnimationFrame(loop);

// 녹화·테스트용 훅: 목표 방향 각도(+: 왼쪽)
function angleTo(u) {
  const d = u.clone().sub(P.u).addScaledVector(P.u, -u.clone().sub(P.u).dot(P.u)); if (d.lengthSq() < 1e-8) return 0; d.normalize();
  const cr = new THREE.Vector3().crossVectors(P.h, d).dot(P.u); return Math.atan2(cr, P.h.dot(d));
}
window.__plow = { G, P, coverage, angleTo, startGame, bossStart, paint, endGame, news,
  clearRandom(f) { while (coverage() < f) { const u = V(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(); if (G.houses.some((h) => angDist(u, h.zone) < 2.2)) continue; paint(u, 2.2, false); } },
  houseZone: (i) => G.houses[i].zone, bossU: () => G.boss.u };
