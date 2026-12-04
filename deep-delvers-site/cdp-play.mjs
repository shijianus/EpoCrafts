// Drive the local deployment in headless Chrome via CDP: load /play, join, mine, screenshot.
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(ROOT, "shots");
const DEBUG = "http://127.0.0.1:9222";
const PAGE_URL = process.env.PAGE_URL || "http://localhost:8080/play";
const ROOM = process.env.ROOM || "webtest";
const NAME = process.env.NAME || "网页矿工";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// create a fresh tab
const target = await (await fetch(`${DEBUG}/json/new?${encodeURIComponent(PAGE_URL)}`, { method: "PUT" })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

let msgId = 0;
const pending = new Map();
const consoleMsgs = [];
const exceptions = [];
const netFails = [];
const badResponses = [];
const allRequests = [];

ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  if (!m.method) return;
  if (m.method === "Runtime.consoleAPICalled") consoleMsgs.push({ type: m.params.type, text: m.params.args.map(a => a.value ?? a.description ?? "").join(" ") });
  if (m.method === "Runtime.exceptionThrown") exceptions.push(m.params.exceptionDetails.text + " " + (m.params.exceptionDetails.exception?.description || "").slice(0, 300));
  if (m.method === "Network.loadingFailed") netFails.push({ url: m.params.requestId && "" , error: m.params.errorText, type: m.params.type });
  if (m.method === "Network.responseReceived") {
    const r = m.params.response;
    allRequests.push({ url: r.url, status: r.status, type: m.params.type });
    if (r.status >= 400) badResponses.push({ url: r.url, status: r.status });
  }
  if (m.method === "Network.loadingFailed") { /* url unknown here; rely on requestWillBeSent */ }
};

function send(method, params = {}) {
  return new Promise((resolve) => {
    const id = ++msgId;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaljs(expression, awaitP = false) {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: awaitP, returnByValue: true });
  if (r.result?.exceptionDetails) return { __error: r.result.exceptionDetails.text, desc: (r.result.exceptionDetails.exception?.description || "").slice(0, 300) };
  return r.result?.result?.value;
}
async function shot(name) {
  const r = await send("Page.captureScreenshot", { format: "png" });
  await writeFile(path.join(SHOTS, name), Buffer.from(r.result.data, "base64"));
  console.log("  [shot]", name);
}

await send("Page.enable");
await send("Runtime.enable");
await send("Network.enable");
await send("Log.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: PAGE_URL });

// wait for load + app mount + first polls
await sleep(9000);
await shot("01-loaded.png");

const report = { consoleMsgs, exceptions, netFails, badResponses };

// ---- inspect initial DOM ----
console.log("== after load ==");
console.log("title:", await evaljs("document.title"));
console.log("inputs:", await evaljs(`[...document.querySelectorAll('input')].map(i=>({ph:i.placeholder,type:i.type,val:i.value}))`));
console.log("buttons:", await evaljs(`[...document.querySelectorAll('button')].map(b=>b.textContent.trim().slice(0,40)).filter(Boolean).slice(0,30)`));
console.log("canvases:", await evaljs(`[...document.querySelectorAll('canvas')].length`));
console.log("imgs:", await evaljs(`[...document.querySelectorAll('img')].map(i=>i.currentSrc||i.src).slice(0,10)`));
console.log("body snippet:", await evaljs(`document.body.innerText.replace(/\\s+/g,' ').slice(0,400)`));
console.log("api state via in-page fetch:", await evaljs(`fetch('/api/game?room=${ROOM}',{credentials:'include'}).then(r=>r.json()).then(j=>({ok:j.ok, room:j.state?.room, players:j.state?.leaderboard?.length, hasRegion:!!j.state?.region, tiles:j.state?.region?.tiles?.length}))`, true));

// ---- join through the UI ----
console.log("== join ==");
const joinRes = await evaljs(`(async()=>{
  const setVal=(el,v)=>{const d=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value');d.set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));};
  const nameI=[...document.querySelectorAll('input')].find(i=>/昵称|name/i.test(i.placeholder||'')||i.type==='text');
  const roomI=[...document.querySelectorAll('input')].find(i=>/矿局|room|代码/i.test(i.placeholder||'')) || [...document.querySelectorAll('input')].filter(i=>i.type==='text')[1];
  if(nameI) setVal(nameI, ${JSON.stringify(NAME)});
  if(roomI) setVal(roomI, ${JSON.stringify(ROOM)});
  await new Promise(r=>setTimeout(r,300));
  const btn=[...document.querySelectorAll('button')].find(b=>/开始下矿|准备好了|进入矿区|开始/.test(b.textContent));
  if(!btn) return {error:'no join button', buttons:[...document.querySelectorAll('button')].map(b=>b.textContent.trim().slice(0,30))};
  btn.click();
  await new Promise(r=>setTimeout(r,2500));
  return {clicked: btn.textContent.trim().slice(0,30)};
})()`, true);
console.log("join click:", joinRes);
await sleep(3000);
await shot("02-joined.png");
console.log("self after join:", await evaljs(`fetch('/api/game?room=${ROOM}',{credentials:'include'}).then(r=>r.json()).then(j=>j.json??j).then(j=>({ok:j.ok, name:j.state?.self?.name, balance:j.state?.self?.balance, pos:[j.state?.self?.x,j.state?.self?.y], tools:j.state?.self?.tools?.length, inv:j.state?.self?.inventory}))`, true));
console.log("body snippet:", await evaljs(`document.body.innerText.replace(/\\s+/g,' ').slice(0,500)`));
console.log("canvases now:", await evaljs(`[...document.querySelectorAll('canvas')].map(c=>({w:c.width,h:c.height,rect:(r=>({x:r.x,y:r.y,w:r.width,h:r.height}))(c.getBoundingClientRect())}))`));

// ---- try clicking mine tiles on the canvas ----
console.log("== mining via UI clicks ==");
const canvasInfo = await evaljs(`(()=>{const c=document.querySelector('canvas');if(!c)return null;const r=c.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,cw:c.width,ch:c.height};})()`);
console.log("canvas:", canvasInfo);
if (canvasInfo) {
  // click a few tile centers (grid is region.size x region.size; default 10x10)
  const size = await evaljs(`fetch('/api/game?room=${ROOM}',{credentials:'include'}).then(r=>r.json()).then(j=>j.state.region.size)`, true);
  console.log("region size:", size);
  const tw = canvasInfo.w / size, th = canvasInfo.h / size;
  const minedBefore = await evaljs(`fetch('/api/game?room=${ROOM}',{credentials:'include'}).then(r=>r.json()).then(j=>j.state.region.dug)`, true);
  for (const [tx, ty] of [[4,4],[5,4],[4,5],[3,4],[5,5]]) {
    const cx = canvasInfo.x + (tx + 0.5) * tw, cy = canvasInfo.y + (ty + 0.5) * th;
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: cx, y: cy, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: cx, y: cy, button: "left", clickCount: 1 });
    await sleep(700);
  }
  await sleep(1500);
  const minedAfter = await evaljs(`fetch('/api/game?room=${ROOM}',{credentials:'include'}).then(r=>r.json()).then(j=>({dug:j.state.region.dug, self:j.state.self&&{name:j.state.self.name,balance:j.state.self.balance,inv:j.state.self.inventory,mined:j.state.self.mined}, logs:j.state.logs.slice(-6).map(l=>l.message||l.text||JSON.stringify(l))}))`, true);
  console.log("mined before/after:", minedBefore, "->", JSON.stringify(minedAfter));
  await shot("03-mined.png");
}

// ---- practice mode page (先看看这座矿洞) ----
console.log("== practice button ==");
const prac = await evaljs(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>/看看这座矿洞|练习|试挖/.test(b.textContent));if(b){b.click();return b.textContent.trim().slice(0,30)}return null})()`);
if (prac) { await sleep(2500); await shot("04-practice.png"); console.log("practice opened:", prac, "| snippet:", await evaljs(`document.body.innerText.replace(/\\s+/g,' ').slice(0,300)`)); }

// ---- console/network health summary ----
console.log("\n== console errors/warnings ==");
for (const c of consoleMsgs.filter(c => ["error", "warning"].includes(c.type)).slice(0, 30)) console.log(` [${c.type}] ${c.text.slice(0, 200)}`);
console.log("== exceptions =="); for (const e of exceptions.slice(0, 10)) console.log(" ", e.slice(0, 250));
console.log("== bad responses (>=400) =="); for (const b of badResponses.slice(0, 20)) console.log(" ", b.status, b.url);
console.log("== failed requests =="); for (const f of netFails.slice(0, 20)) console.log(" ", f.error, f.type);
console.log("== asset request summary ==");
const byType = {};
for (const r of allRequests) { byType[r.type] = (byType[r.type] || 0) + 1; }
console.log(" requests by type:", byType);
const assetReqs = allRequests.filter(r => /\.(png|ogg|json|js|css|tga)(\?|$)/.test(r.url));
console.log(" asset-ish requests:", assetReqs.length, "non-200:", assetReqs.filter(r => r.status !== 200).length);

await writeFile(path.join(ROOT, "cdp-report.json"), JSON.stringify({ consoleMsgs, exceptions, netFails, badResponses, allRequests: allRequests.length, byType }, null, 2));
ws.close();
console.log("\nDONE");
process.exit(0);
