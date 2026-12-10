'use strict';

const { randomBytes } = require('node:crypto');
const { existsSync, mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');
const { pathToFileURL } = require('node:url');
const { app } = require('electron');

const archive = path.resolve(__dirname, '../../out/kmux-win32-x64/resources/app.asar');
const index = pathToFileURL(path.join(archive, '.vite/renderer/main_window/index.html')).href;
const smokeProfile = mkdtempSync(path.join(tmpdir(), 'kmux-ci-'));
const marker = 'KMUX-OUT-' + randomBytes(5).toString('hex');
let win;
let stage = 'opening the packed app';
let exited = false;

function complete(code) {
  if (exited) return;
  exited = true;
  clearTimeout(deadline);
  if (code) console.error('KMux packed terminal smoke failed while ' + stage + '.');
  else console.log('KMux packed app: Command Prompt opened, rendered output, and exited cleanly.');
  if (win && !win.isDestroyed()) win.close();
  app.exit(code);
}

async function until(description, check) {
  stage = description;
  const end = Date.now() + 20_000;
  while (Date.now() < end) {
    const value = await check();
    if (value) return value;
    await sleep(200);
  }
  throw new Error(description);
}

// Test-only controller in an isolated browser session. No listener is opened.
async function run() {
  if (process.platform !== 'win32' || !existsSync(archive)) throw new Error('Missing Windows package');
  const safeEnv = /^(appdata|localappdata|systemroot|systemdrive|windir|comspec|path|pathext|programfiles(?:\(x86\))?|programw6432|programdata|commonprogramfiles(?:\(x86\))?|userprofile|homedrive|homepath|temp|tmp|os)$/i;
  for (const key of Object.keys(process.env)) {
    if (!safeEnv.test(key)) delete process.env[key];
  }
  process.env.KMUX_VERIFY_MARKER = marker;
  app.setPath('userData', smokeProfile);
  app.once('browser-window-created', (_event, window) => {
    win = window;
    window.webContents.session.webRequest.onBeforeRequest((request, callback) => {
      callback({ cancel: /^(https?|wss?):/i.test(request.url) });
    });
  });

  // Same built ASAR, preload, renderer and native modules; standard test Electron
  // host at the app's pinned version. The distributed EXE/fuses are untouched.
  require(path.join(archive, '.vite/build/main.js'));
  const evaluate = (source) => win.webContents.executeJavaScript(source);
  await until('loading the packaged renderer', () =>
    win?.webContents.getURL() === index &&
      evaluate("Boolean(window.terminalApi && document.body?.textContent.includes('empty workspace'))"));
  await evaluate("window.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', altKey:true, shiftKey:true}))");
  await until('choosing Command Prompt in the terminal picker', () =>
    evaluate("(() => { const b = Array.from(document.querySelectorAll('button')).find(b => b.firstElementChild?.textContent.trim() === 'Command Prompt'); if (!b) return false; b.click(); return true; })()"));
  const terminalId = await until('starting the real Command Prompt process', () =>
    evaluate("window.terminalApi.listTerminals().then(sessions => sessions.find(s => s.shell === 'Command Prompt' && s.status === 'running' && s.pid > 0)?.terminalId)"));
  const id = JSON.stringify(terminalId);
  stage = 'sending the fixed smoke input';
  await evaluate("window.terminalApi.writeTerminal({terminalId:" + id + ",data:'echo %KMUX_VERIFY_MARKER%\\r'})");
  // The typed command contains only the variable name; only the actual shell
  // expands the marker. Checking the rendered row prevents a bridge-only pass.
  await until('rendering CMD output in xterm', () =>
    evaluate("Array.from(document.querySelectorAll('.xterm-rows > div')).some(row => row.textContent.trim() === " + JSON.stringify(marker) + ")"));
  stage = 'sending the fixed exit input';
  const exitCode = await evaluate("new Promise((resolve,reject) => { const id = " + id + "; const done = window.terminalApi.onTerminalExit(e => { if (e.terminalId === id) { done(); resolve(e.exitCode); } }); window.terminalApi.writeTerminal({terminalId:id,data:'exit\\r'}).catch(error => { done(); reject(error); }); })");
  if (exitCode !== 0) throw new Error('Command Prompt did not exit cleanly');
}

const deadline = setTimeout(() => complete(1), 65_000);
run().then(() => complete(0), () => complete(1));
