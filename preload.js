const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  flows: {
    list: () => ipcRenderer.invoke('flows:list'),
    get: (id) => ipcRenderer.invoke('flows:get', id),
    create: (flow) => ipcRenderer.invoke('flows:create', flow),
    update: (id, flow) => ipcRenderer.invoke('flows:update', id, flow),
    delete: (id) => ipcRenderer.invoke('flows:delete', id),
    setSyncAccount: (id, account) => ipcRenderer.invoke('flows:setSyncAccount', id, account),
  },
  accounts: {
    list: () => ipcRenderer.invoke('accounts:list'),
    save: (account) => ipcRenderer.invoke('accounts:save', account),
    delete: (id) => ipcRenderer.invoke('accounts:delete', id),
  },
  entries: {
    list: (flowId) => ipcRenderer.invoke('entries:list', flowId),
    create: (flowId, data) => ipcRenderer.invoke('entries:create', flowId, data),
    updateData: (id, data) => ipcRenderer.invoke('entries:updateData', id, data),
    delete: (id) => ipcRenderer.invoke('entries:delete', id),
    setApplicationNo: (id, number) => ipcRenderer.invoke('entries:setApplicationNo', id, number),
    setPayment: (id, payment) => ipcRenderer.invoke('entries:setPayment', id, payment),
    setDocuments: (id, documents) => ipcRenderer.invoke('entries:setDocuments', id, documents),
  },
  sheet: {
    status: () => ipcRenderer.invoke('sheet:status'),
    setUrl: (url) => ipcRenderer.invoke('sheet:setUrl', url),
    resend: () => ipcRenderer.invoke('sheet:resend'),
    copyScript: () => ipcRenderer.invoke('sheet:copyScript'),
  },
  run: {
    start: (entryId) => ipcRenderer.invoke('run:start', entryId),
    get: () => ipcRenderer.invoke('run:get'),
    sync: (flowId, field, parents) => ipcRenderer.invoke('run:sync', flowId, field, parents),
    report: (entryId) => ipcRenderer.invoke('run:report', entryId),
    resume: (entryId, answer) => ipcRenderer.invoke('run:resume', entryId, answer),
    stop: (entryId) => ipcRenderer.invoke('run:stop', entryId),
    onEvent: (callback) => {
      const listener = (_e, payload) => callback(payload);
      ipcRenderer.on('run:event', listener);
      return () => ipcRenderer.removeListener('run:event', listener);
    },
  },
  report: {
    show: (entryId, target) => ipcRenderer.invoke('report:show', entryId, target),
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
    syncedAt: (level, parentId) => ipcRenderer.invoke('hierarchy:syncedAt', level, parentId),
  },
});
