// Full play session in headless Chrome against the local deployment.
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(ROOT, "shots");
const DEBUG = "http://127.0.0.1:9222";
const PAGE_URL = process.env.PAGE_URL || "http://localhost:8080/play";
const ROOM = process.env.ROOM || "webtest2";
const NAME = process.env.NAME || "网页矿工";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const target = await (await fetch(`${DEBUG}/json/new?${encodeURIComponent("about:blank")}`, { method: "PUT" })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

let msgId = 0;
const pending = new Map();
const consoleMsgs = [], exceptions = [], badResponses = [], failedReqs = [], imgReport = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  if (!m.method) return;
  if (m.method === "Runtime.consoleAPICalled") consoleMsgs.push({ type: m.params.type, text: m.params.args.map(a => a.value ?? a.description ?? "").join(" ").slice(0, 300) });
  if (m.method === "Runtime.exceptionThrown") exceptions.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 400));
  if (m.method === "Network.responseReceived" && m.params.response.status >= 400) badResponses.push({ status: m.params.response.status, url: m.params.response.url });
  if (m.method === "Network.loadingFailed") failedReqs.push({ error: m.params.errorText, type: m.params.type });
};
const send = (method, params = {}) => new Promise((resolve) => { const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const evaljs = async (expression, awaitP = false) => {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: awaitP, returnByValue: true });
  if (r.result?.exceptionDetails) return { __error: (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text).slice(0, 300) };
  return r.result?.result?.value;
};
const shot = async (name) => { const r = await send("Page.captureScreenshot", { format: "png" }); await writeFile(path.join(SHOTS, name), Buffer.from(r.result.data, "base64")); console.log("  [shot]", name); };

await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable"); await send("Log.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

console.log("== navigate to", PAGE_URL);
await send("Page.navigate", { url: PAGE_URL });
await sleep(9000);
await shot("10-loaded.png");

console.log("title:", await evaljs("document.title"));
console.log("img render check:", await evaljs(`(()=>{const imgs=[...document.querySelectorAll('img')];return {count:imgs.length, broken:imgs.filter(i=>!i.complete||i.naturalWidth===0).map(i=>i.src), ok:imgs.filter(i=>i.complete&&i.naturalWidth>0).length};})()`));
console.log("mine tiles in DOM:", await evaljs(`document.querySelectorAll('.mine-tile').length`));
console.log("api poll state:", await evaljs(`fetch('/api/game?room=${ROOM}',{credentials:'include'}).then(r=>r.json()).then(j=>({ok:j.ok,online:j.state?.world?.playersOnline,tiles:j.state?.region?.tiles?.length}))`, true));

// ---- join via UI ----
console.log("== join via UI ==");
console.log(await evaljs(`(async()=>{
  const setVal=(el,v)=>{const d=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value');d.set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));};
  const inputs=[...document.querySelectorAll('input')];
  const nameI=inputs.find(i=>/字符/.test(i.placeholder||''))||inputs[0];
  const roomI=inputs.find(i=>i.value&&i.value!==${JSON.stringify(NAME)}&&!/字符/.test(i.placeholder||''))||inputs[1];
  if(nameI) setVal(nameI,${JSON.stringify(NAME)});
  if(roomI) setVal(roomI,${JSON.stringify(ROOM)});
  await new Promise(r=>setTimeout(r,300));
  const btn=[...document.querySelectorAll('button')].find(b=>/开始下矿/.test(b.textContent));
  if(!btn) return 'NO BUTTON';
  btn.click();
  await new Promise(r=>setTimeout(r,3000));
  return 'clicked 开始下矿';
})()`, true));
await sleep(2000);
console.log("self:", await evaljs(`fetch('/api/game?room=${ROOM}',{credentials:'include'}).then(r=>r.json()).then(j=>({name:j.state?.self?.name,balance:j.state?.self?.balance,pos:[j.state?.self?.x,j.state?.self?.y]}))`, true));
console.log("tiles now:", await evaljs(`document.querySelectorAll('.mine-tile').length`), "| dug tiles:", await evaljs(`document.querySelectorAll('.mine-tile[data-dug="true"]').length`));
await shot("11-joined.png");

// ---- mine by clicking real tile buttons ----
console.log("== mining via tile clicks ==");
const dugBefore = await evaljs(`fetch('/api/game?room=${ROOM}',{credentials:'include'}).then(r=>r.json()).then(j=>j.state.region.dug)`, true);
for (let i = 0; i < 8; i++) {
  const clicked = await evaljs(`(()=>{const t=[...document.querySelectorAll('.mine-tile[data-dug="false"]')].find(b=>!b.className.includes('bedrock')&&!b.className.includes('scene-cell'));if(!t)return null;t.click();return {x:t.dataset.x,y:t.dataset.y,cls:t.className.slice(0,60)};})()`);
  if (!clicked) { console.log("  no more clickable tiles"); break; }
  await sleep(600);
  // handle possible confirm dialog
  const confirm = await evaljs(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>/确认/.test(b.textContent)&&b.offsetParent);if(b){b.click();return 'confirmed'}return null;})()`);
  await sleep(600);
  console.log(`  clicked tile (${clicked.x},${clicked.y}) ${confirm ? confirm : ""}`);
  const st = await evaljs(`fetch('/api/game?room=${ROOM}',{credentials:'include'}).then(r=>r.json()).then(j=>({dug:j.state.region.dug,mined:j.state?.self?.mined,bal:j.state?.self?.balance}))`, true);
  console.log(`    -> dug=${st.dug} mined=${st.mined} balance=${st.bal}`);
}
const dugAfter = await evaljs(`fetch('/api/game?room=${ROOM}',{credentials:'include'}).then(r=>r.json()).then(j=>j.state.region.dug)`, true);
console.log(`dug: ${dugBefore} -> ${dugAfter}`);
console.log("DOM dug tiles:", await evaljs(`document.querySelectorAll('.mine-tile[data-dug="true"]').length`));
console.log("last logs:", await evaljs(`fetch('/api/game?room=${ROOM}',{credentials:'include'}).then(r=>r.json()).then(j=>j.state.logs.slice(-6).map(l=>l.message||l.text||JSON.stringify(l)).join(' | '))`, true));
await sleep(1200);
await shot("12-mined.png");

// ---- inventory panel ----
console.log("== inventory ==");
await evaljs(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>/背包/.test(b.textContent)&&b.offsetParent);if(b)b.click();return !!b;})()`);
await sleep(1500);
await shot("13-inventory.png");
console.log("inventory snippet:", await evaljs(`document.body.innerText.replace(/\\s+/g,' ').slice(0,300)`));

// ---- practice mine ----
console.log("== practice ==");
await evaljs(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>/看看这座矿洞|练习/.test(b.textContent));if(b){b.click();return true}return false;})()`);
await sleep(2500);
await shot("14-practice.png");
console.log("practice open snippet:", await evaljs(`document.body.innerText.replace(/\\s+/g,' ').slice(0,300)`));

// ---- health summary ----
console.log("\n== console errors/warnings ==");
const errs = consoleMsgs.filter(c => c.type === "error" || c.type === "warning");
for (const c of errs.slice(0, 20)) console.log(` [${c.type}] ${c.text}`);
if (!errs.length) console.log("  (none)");
console.log("== exceptions =="); for (const e of exceptions.slice(0, 10)) console.log(" ", e); if (!exceptions.length) console.log("  (none)");
console.log("== HTTP >=400 =="); for (const b of badResponses.slice(0, 20)) console.log(" ", b.status, b.url); if (!badResponses.length) console.log("  (none)");
console.log("== failed requests =="); for (const f of failedReqs.slice(0, 20)) console.log(" ", f.error, f.type); if (!failedReqs.length) console.log("  (none)");

await writeFile(path.join(ROOT, "cdp-report2.json"), JSON.stringify({ consoleMsgs, exceptions, badResponses, failedReqs }, null, 2));
ws.close();
console.log("\nDONE");
process.exit(0);
