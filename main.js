// main.js — Electron main process for Driftlight.
//
// Mirrors the official SmartSpectra Electron quickstart wiring:
//   1. Point the native-runtime resolver at the bundled closure in packaged builds.
//   2. Create the window and bind the SmartSpectra IPC channel.
//   3. Grant camera permission only to the bundled local page.
//
// The renderer-side SmartSpectraSDK (see src/signal-smartspectra.js) uses this
// IPC bridge to run the heavy processing in the main process.

'use strict';

const path = require('path');
const { app, BrowserWindow, session } = require('electron');

// In a packaged build the native runtime ships as an extra resource at
// resources/smartspectra/ (see package.json#build). Point the binding there
// before it is required. During `npm start` this is skipped.
if (app.isPackaged && !process.env.SMARTSPECTRA_CAPI_PATH) {
  const LIB = {
    darwin: 'libsmartspectra_capi.dylib',
    win32:  'smartspectra_capi.dll',
    linux:  'libsmartspectra_capi.so',
  }[process.platform];
  if (LIB) {
    process.env.SMARTSPECTRA_CAPI_PATH =
      path.join(process.resourcesPath, 'smartspectra', LIB);
  }
}

const { bindSmartSpectraIpc } = require('@smartspectra/node-sdk/main');

function createWindow() {
  const win = new BrowserWindow({
    width: 1120,
    height: 760,
    minWidth: 900,
    minHeight: 620,
    backgroundColor: '#05070f',
    title: 'Driftlight',
    webPreferences: {
      preload: require.resolve('@smartspectra/node-sdk/preload'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // CRITICAL for a camera app: never throttle the renderer when the window
      // is unfocused or occluded. Without this, switching to another window
      // collapses the capture frame rate and the SDK stops with
      // "frame rate stayed too low to measure reliably" (error 14).
      backgroundThrottling: false,
    },
  });

  bindSmartSpectraIpc(win);

  // Only ever render the bundled page — block popups and navigation so a
  // forked copy can't be steered to remote content that inherits the camera grant.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());

  win.loadFile(path.join(__dirname, 'index.html'));

  if (process.env.DRIFTLIGHT_DEVTOOLS === '1') {
    win.webContents.openDevTools({ mode: 'detach' });
  }
}

app.whenReady().then(() => {
  // Grant ONLY the camera, and ONLY to our bundled local page.
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    const url = (details && details.requestingUrl) || (wc && wc.getURL()) || '';
    const mediaTypes = (details && details.mediaTypes) || [];
    const cameraOnly = mediaTypes.length === 1 && mediaTypes[0] === 'video';
    callback(permission === 'media' && cameraOnly && url.startsWith('file://'));
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
