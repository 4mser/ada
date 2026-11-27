// The only bridge between the interface and the system: a small, explicit API.
const { contextBridge, ipcRenderer } = require('electron');

const on = (channel) => (fn) => {
  const h = (_e, payload) => fn(payload);
  ipcRenderer.on(channel, h);
  return () => ipcRenderer.removeListener(channel, h);
};

contextBridge.exposeInMainWorld('ada', {
  state: {
    get: () => ipcRenderer.invoke('state:get'),
    patch: (changes) => ipcRenderer.invoke('state:patch', changes),
    setProjects: (projects) => ipcRenderer.invoke('state:set-projects', projects),
  },
  pickFolder: () => ipcRenderer.invoke('dialog:folder'),
  pickImage: () => ipcRenderer.invoke('dialog:image'),
  designMascot: (description, color) => ipcRenderer.invoke('mascot:design', { description, color }),
  importAda: () => ipcRenderer.invoke('import:ada'),
  info: () => ipcRenderer.invoke('app:info'),
  claudeStatus: () => ipcRenderer.invoke('claude:status'),
  openFolder: (folder) => ipcRenderer.invoke('open:folder', folder),
  notify: (title, body) => ipcRenderer.invoke('notify', { title, body }),
  session: {
    create: (opts) => ipcRenderer.invoke('session:create', opts),
    write: (id, data) => ipcRenderer.send('session:write', { id, data }),
    resize: (id, cols, rows) => ipcRenderer.send('session:resize', { id, cols, rows }),
    kill: (id) => ipcRenderer.invoke('session:kill', id),
    onData: on('session:data'),
    onExit: on('session:exit'),
    onEvent: on('session:event'),
  },
});
