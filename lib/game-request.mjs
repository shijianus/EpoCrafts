/** A bounded request keeps the UI recoverable when the network stops responding.
 * The caller retains its original requestId; this helper never retries a mutation.
 * @param {string} url
 * @param {RequestInit} init
 * @param {{timeoutMs?: number, signal?: AbortSignal}} options
 */
export async function requestGameJson(url, init = {}, { timeoutMs = 15000, signal } = {}) {
  const controller = new AbortController();
  let timedOut = false;
  const cancel = () => controller.abort(signal?.reason);
  if (signal?.aborted) cancel();
  else signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const data = await response.json();
    if (controller.signal.aborted) throw new DOMException('Request aborted', 'AbortError');
    return { response, data };
  } catch (error) {
    if (timedOut) throw new Error('连接等待超时。操作结果尚未确认，请使用重试按钮核对原操作。');
    if (controller.signal.aborted) throw new DOMException('Request aborted', 'AbortError');
    if (error instanceof SyntaxError) throw new Error('矿区返回了异常响应，请稍后重试原操作。');
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}
