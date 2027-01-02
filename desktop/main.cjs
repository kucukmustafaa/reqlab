/**
 * ReqLab Desktop — Electron Main Process
 *
 * Boots the embedded ReqLab Express server on an ephemeral localhost port
 * with full CORS-free local proxying (ALLOW_EXTERNAL_PROXY=true), then opens
 * a hardened Electron BrowserWindow (contextIsolation: true, sandbox: true).
 */
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { app, BrowserWindow, Menu, shell, dialog } = require('electron');

let mainWindow = null;
let embeddedServer = null;
let serverPort = null;

async function startEmbeddedServer() {
  // Desktop runs locally on the user's own machine -> enable full CORS-free proxy
  process.env.ALLOW_EXTERNAL_PROXY = 'true';
  process.env.NODE_ENV = process.env.NODE_ENV || 'production';

  const backendRoot = app.isPackaged
    ? path.join(process.resourcesPath, 'backend')
    : path.resolve(__dirname, '..');
  const serverEntry = pathToFileURL(path.join(backendRoot, 'server.js')).href;
  const { createApp } = await import(serverEntry);
  const expressApp = createApp();

  return new Promise((resolve, reject) => {
    const bindOn = (portToTry) => {
      const srv = expressApp.listen(portToTry, '127.0.0.1', () => {
        const addr = srv.address();
        embeddedServer = srv;
        serverPort = addr.port;
        process.env.PORT = String(serverPort);
        resolve(serverPort);
      });
      srv.on('error', (err) => {
        if (portToTry !== 0 && err?.code === 'EADDRINUSE') {
          bindOn(0);
        } else {
          reject(err);
        }
      });
    };
    bindOn(17380);
  });
}

function buildAppMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'Reload Workbench',
          accelerator: 'CmdOrCtrl+R',
          click: () => mainWindow?.webContents.reload(),
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'ReqLab on GitHub',
          click: () => shell.openExternal('https://github.com/kucukmustafaa/reqlab'),
        },
        {
          label: 'Report an Issue',
          click: () => shell.openExternal('https://github.com/kucukmustafaa/reqlab/issues'),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createMainWindow(port) {
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    title: 'ReqLab — Open-Source API Studio',
    backgroundColor: '#070b0c',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: process.platform !== 'darwin',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    ...(process.platform === 'darwin' ? { trafficLightPosition: { x: 14, y: 16 } } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Open external links safely in the user's default system browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(`http://127.0.0.1:${port}`) || url.startsWith(`http://localhost:${port}`)) {
      return { action: 'allow' };
    }
    shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });

  win.loadURL(`http://127.0.0.1:${port}`);
  win.on('closed', () => {
    mainWindow = null;
  });
  mainWindow = win;
}

app.whenReady().then(async () => {
  try {
    buildAppMenu();
    const port = await startEmbeddedServer();
    createMainWindow(port);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0 && serverPort) {
        createMainWindow(serverPort);
      }
    });
  } catch (err) {
    dialog.showErrorBox(
      'ReqLab Startup Error',
      err instanceof Error ? err.message : String(err)
    );
    app.quit();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  if (embeddedServer) {
    try {
      embeddedServer.close();
    } catch {
      // ignore close errors
    }
    embeddedServer = null;
  }
});
