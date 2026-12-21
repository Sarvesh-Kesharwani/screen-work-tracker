const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("vantage", {
  getState: () => ipcRenderer.invoke("tracker:get-state"),
  setTracking: (value) => ipcRenderer.invoke("tracker:set-tracking", Boolean(value)),
  captureNow: () => ipcRenderer.invoke("tracker:capture-now"),
  getSnapshot: (id) => ipcRenderer.invoke("tracker:get-snapshot", id),
  saveCategories: (categories) => ipcRenderer.invoke("tracker:save-categories", categories),
  resetCategories: () => ipcRenderer.invoke("tracker:reset-categories"),
  exportCsv: () => ipcRenderer.invoke("tracker:export-csv"),
  openDataFolder: () => ipcRenderer.invoke("tracker:open-data-folder"),
  clearHistory: () => ipcRenderer.invoke("tracker:clear-history"),
  quit: () => ipcRenderer.invoke("tracker:quit"),
  onUpdate: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on("tracker:update", listener);
    return () => ipcRenderer.removeListener("tracker:update", listener);
  },
});
