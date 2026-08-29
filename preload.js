const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  flows: {
    list: () => ipcRenderer.invoke('flows:list'),
    get: (id) => ipcRenderer.invoke('flows:get', id),
    create: (flow) => ipcRenderer.invoke('flows:create', flow),
    update: (id, flow) => ipcRenderer.invoke('flows:update', id, flow),
    delete: (id) => ipcRenderer.invoke('flows:delete', id),
  },
  entries: {
    list: (flowId) => ipcRenderer.invoke('entries:list', flowId),
    create: (flowId, data) => ipcRenderer.invoke('entries:create', flowId, data),
    updateData: (id, data) => ipcRenderer.invoke('entries:updateData', id, data),
    delete: (id) => ipcRenderer.invoke('entries:delete', id),
  },
  run: {
    start: (entryId) => ipcRenderer.invoke('run:start', entryId),
    resume: (entryId) => ipcRenderer.invoke('run:resume', entryId),
    stop: (entryId) => ipcRenderer.invoke('run:stop', entryId),
    onEvent: (callback) => {
      const listener = (_e, payload) => callback(payload);
      ipcRenderer.on('run:event', listener);
      return () => ipcRenderer.removeListener('run:event', listener);
    },
  },
  browserView: {
    setBounds: (bounds) => ipcRenderer.invoke('browserView:setBounds', bounds),
    hide: () => ipcRenderer.invoke('browserView:hide'),
    zoomIn: () => ipcRenderer.invoke('browserView:zoomIn'),
    zoomOut: () => ipcRenderer.invoke('browserView:zoomOut'),
    zoomReset: () => ipcRenderer.invoke('browserView:zoomReset'),
    getZoom: () => ipcRenderer.invoke('browserView:getZoom'),
  },
  hierarchy: {
    list: (level, parentId) => ipcRenderer.invoke('hierarchy:list', level, parentId),
    create: (level, parentId, value, optionValue) =>
      ipcRenderer.invoke('hierarchy:create', level, parentId, value, optionValue),
    delete: (id) => ipcRenderer.invoke('hierarchy:delete', id),
  },
});
