"use strict";
const { contextBridge, ipcRenderer } = require("electron");
// A dedicated sandboxed document. No generic IPC, event objects or host handles.
contextBridge.exposeInMainWorld("capsule", {
  send(channel, payload) {
    if (channel === "bm-cap-msg" && typeof payload?.type === "string") {
      ipcRenderer.send("bm-cap-msg", payload);
    }
  },
  on(channel, listener) {
    if (!["bm-host-state","bm-host-retire","bm-host-hover"].includes(channel) ||
        typeof listener !== "function") return;
    ipcRenderer.on(channel, (_event, data) => listener(null, data));
  }
});
