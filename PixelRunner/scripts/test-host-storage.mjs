import assert from "node:assert/strict";
import { createHostStorage } from "../src/host/host-storage.js";

class MemoryStorage {
  constructor() {
    this.values = new Map();
  }

  getItem(key) {
    return this.values.has(key) ? this.values.get(key) : null;
  }

  setItem(key, value) {
    this.values.set(key, String(value));
  }
}

class SilentWriteFailureStorage {
  getItem() {
    return null;
  }

  setItem() {}
}

const durableStorage = createHostStorage(() => new MemoryStorage());
assert.equal(durableStorage.setItem("pixelrunner.storage.test", "stored"), true);

const unavailableStorage = createHostStorage(() => null);
assert.throws(() => unavailableStorage.getItem("pixelrunner.storage.test"), /Host 未提供可用的本地存储/);
assert.throws(() => unavailableStorage.setItem("pixelrunner.storage.test", "value"), /Host 未提供可用的本地存储/);

const silentWriteStorage = createHostStorage(() => new SilentWriteFailureStorage());
assert.throws(
  () => silentWriteStorage.setItem("pixelrunner.storage.test", "value"),
  /Host 本地存储写入后校验失败/,
  "silent Host write failures must not be reported as saved"
);

const listeners = new Map();
let bridgeResponse = { result: false };
let browserWriteCount = 0;
globalThis.window = {
  PixelRunnerModules: {},
  addEventListener(type, listener) {
    listeners.set(type, listener);
  },
  localStorage: {
    getItem() { return null; },
    setItem() { browserWriteCount += 1; }
  },
  uxpHost: {
    postMessage(message) {
      queueMicrotask(() => {
        listeners.get("message")({ data: { id: message.id, ...bridgeResponse } });
      });
    }
  }
};

await import(`../src/webview/runtime.js?host-storage-test=${Date.now()}`);
const runtime = globalThis.window.PixelRunnerModules.runtime;
await assert.rejects(
  runtime.storageSetItem("pixelrunner.storage.test", "value", { requireHost: true }),
  /宿主存储未确认写入/,
  "host storage must reject a Host false acknowledgement"
);
assert.equal(browserWriteCount, 0, "host storage must not fall back to WebView localStorage");

bridgeResponse = { result: true };
assert.equal(await runtime.storageSetItem("pixelrunner.storage.test", "value", { requireHost: true }), true);

console.log("Host and WebView storage tests passed.");
