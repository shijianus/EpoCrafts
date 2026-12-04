import test from 'node:test';
import assert from 'node:assert/strict';
import {requestGameJson} from '../lib/game-request.mjs';

test('a stalled mutation times out without a second POST or changing its idempotency key', async () => {
  const previous = globalThis.fetch;
  const envelope = JSON.stringify({requestId:'same-operation',action:{type:'mine',x:1,y:2}});
  const calls = [];
  globalThis.fetch = (url, init) => {
    calls.push({url, body:init.body});
    return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('Aborted','AbortError')), {once:true}));
  };
  try {
    await assert.rejects(requestGameJson('/api/game',{method:'POST',body:envelope},{timeoutMs:15}), /超时.*重试/);
    assert.deepEqual(calls,[{url:'/api/game',body:envelope}]);
  } finally { globalThis.fetch=previous; }
});

test('superseded polling can be cancelled and cannot return a stale snapshot', async () => {
  const previous = globalThis.fetch;
  const controller = new AbortController();
  let finish;
  globalThis.fetch = async () => ({json:() => new Promise(resolve => {finish=resolve;})});
  try {
    const pending=requestGameJson('/api/game',{}, {signal:controller.signal});
    await Promise.resolve();
    controller.abort();finish({state:{version:1}});
    await assert.rejects(pending, error => error.name==='AbortError');
  } finally { globalThis.fetch=previous; }
});

test('HTTP error JSON remains available for domain confirmation and original-action retry', async () => {
  const previous=globalThis.fetch;
  globalThis.fetch=async()=>new Response(JSON.stringify({ok:false,code:'CONFIRM_REQUIRED',state:{version:3}}),{status:409});
  try {
    const {response,data}=await requestGameJson('/api/game');
    assert.equal(response.status,409);assert.equal(data.code,'CONFIRM_REQUIRED');assert.equal(data.state.version,3);
  } finally {globalThis.fetch=previous;}
});

test('an HTML error response produces actionable text instead of a JSON parse exception', async () => {
  const previous=globalThis.fetch;
  globalThis.fetch=async()=>new Response('<h1>Unavailable</h1>',{status:503});
  try {await assert.rejects(requestGameJson('/api/game'), /异常响应.*重试原操作/);}
  finally {globalThis.fetch=previous;}
});
