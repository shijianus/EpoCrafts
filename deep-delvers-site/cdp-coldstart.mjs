// Cold-start test: fresh room via ?room=, clear storage, join via UI, mine, verify.
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(ROOT, "shots");
const DEBUG = "http://127.0.0.1:9222";
const ROOM = "cold" + Date.now().toString(36);
const NAME = "冷启动矿工";
const PAGE_URL = `http://localhost:8080/play?room=${ROOM}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const target = await (await fetch(`${DEBUG}/json/new?${encodeURIComponent("about:blank")}`, { method: "PUT" })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let msgId = 0; const pending = new Map();
const consoleErrs = [], exceptions = [], bad = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  if (!m.method) return;
  if (m.method === "Runtime.consoleAPICalled" && (m.params.type === "error" || m.params.type === "warning"))
    consoleErrs.push({ type: m.params.type, text: m.params.args.map(a => a.value ?? a.description ?? "").join(" ").slice(0, 250) });
  if (m.method === "Runtime.exceptionThrown") exceptions.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 300));
  if (m.method === "Network.responseReceived" && m.params.response.status >= 400) bad.push(`${m.params.response.status} ${m.params.response.url}`);
};
const send = (method, params = {}) => new Promise((resolve) => { const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const evaljs = async (expression, awaitP = false) => {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: awaitP, returnByValue: true });
  if (r.result?.exceptionDetails) return { __error: (r.result.exceptionDetails.exception?.description || "").slice(0, 200) };
  return r.result?.result?.value;
};
const shot = async (n) => { const r = await send("Page.captureScreenshot", { format: "png" }); await writeFile(path.join(SHOTS, n), Buffer.from(r.result.data, "base64")); console.log("  [shot]", n); };
const api = (expr) => evaljs(`fetch('/api/game?room=${ROOM}',{credentials:'include'}).then(r=>r.json()).then(j=>(${expr}))`, true);

await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: PAGE_URL });
await sleep(8000);

// clear storage so the welcome dialog shows (cold start)
await evaljs(`localStorage.clear(); 'cleared'`);
await send("Page.navigate", { url: PAGE_URL });
await sleep(8000);

console.log("room in page:", await evaljs(`location.search`), "| welcome visible:", await evaljs(`!![...document.querySelectorAll('button')].find(b=>/开始下矿/.test(b.textContent))`));
console.log("before join, self:", await api(`j.state?.self?.name ?? null`));

// join via UI
const jr = await evaljs(`(async()=>{
  const setVal=(el,v)=>{const d=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value');d.set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));};
  const inputs=[...document.querySelectorAll('input')];
  const nameI=inputs.find(i=>/字符/.test(i.placeholder||''))||inputs[0];
  setVal(nameI, ${JSON.stringify(NAME)});
  await new Promise(r=>setTimeout(r,300));
  const btn=[...document.querySelectorAll('button')].find(b=>/开始下矿/.test(b.textContent));
  if(!btn) return 'NO BUTTON';
  btn.click();
  await new Promise(r=>setTimeout(r,3500));
  return 'clicked';
})()`, true);
console.log("join:", jr);
console.log("after join, self:", await api(`({name:j.state?.self?.name, balance:j.state?.self?.balance, tools:j.state?.self?.tools?.length, inv:j.state?.self?.inventory})`));
await shot("20-cold-joined.png");

// mine 5 tiles via real clicks
const dug0 = await api(`j.state.region.dug`);
for (let i = 0; i < 5; i++) {
  const c = await evaljs(`(()=>{const t=[...document.querySelectorAll('.mine-tile[data-dug="false"]')].find(b=>!b.className.includes('bedrock')&&!b.className.includes('scene-cell'));if(!t)return null;t.click();return t.dataset.x+','+t.dataset.y;})()`);
  if (!c) break;
  await sleep(700);
  await evaljs(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>/确认/.test(b.textContent)&&b.offsetParent);if(b)b.click();return null;})()`);
  await sleep(700);
  console.log("  clicked", c, "-> dug:", await api(`j.state.region.dug`), "mined:", await api(`j.state?.self?.mined`));
}
const dug1 = await api(`j.state.region.dug`);
console.log(`RESULT room=${ROOM} dug ${dug0} -> ${dug1}, self=${JSON.stringify(await api(`j.state?.self&&{name:j.state.self.name,balance:j.state.self.balance,mined:j.state.self.mined,inv:j.state.self.inventory}`))}`);
console.log("DOM dug:", await evaljs(`document.querySelectorAll('.mine-tile[data-dug="true"]').length`));
await sleep(1000);
await shot("21-cold-mined.png");
console.log("console errors:", consoleErrs.length ? consoleErrs : "(none)");
console.log("exceptions:", exceptions.length ? exceptions : "(none)");
console.log("http>=400:", bad.length ? bad : "(none)");
ws.close();
process.exit(0);
