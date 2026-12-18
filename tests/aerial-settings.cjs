const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const elements = new Map();
const element = (id) => {
  if (!elements.has(id)) elements.set(id, { value: '', checked: false, textContent: '', innerHTML: '' });
  return elements.get(id);
};
let saved;
let status = { returnValue: true, isRunning: true, connected: true,
  framerate: 30, powerState: 'Screen Saver', powerPaused: false,
  captureScreensaverSupported: true };
let settings = { returnValue: true, width: 320, height: 180, fps: 30,
  address: '127.0.0.1', port: 19400, priority: 150,
  quirks: 0, 'capture-screensaver': true };
const context = {
  require: () => ({}), console: { log() {} },
  document: { getElementById: element },
  window: { addEventListener() {} },
  socketCheckChanged() {}, socketSelectChanged() {}, resolutionChanged() {},
  webOS: { service: { request(url, call) {
    if (call.method === 'getSettings') call.onSuccess(settings);
    if (call.method === 'status') call.onSuccess(status);
    if (call.method === 'setSettings') saved = call.parameters;
  } } },
};
vm.createContext(context);
vm.runInContext(fs.readFileSync('frontend/js/servicecalls.js', 'utf8'), context);

// Every supported output round-trips with unrelated quirks intact.
for (const bit of [0, 4, 8, 16, 32, 64]) {
  settings.quirks = bit | 0x103;
  context.getSettings();
  assert.equal(element('selectSettingsCaptureOutput').value, String(bit));
  context.window.serviceSaveSettings();
  assert.equal(saved.quirks, settings.quirks);
  assert.equal(saved['capture-screensaver'], true);
}
// Loading a second configuration clears old checkboxes and follows backend precedence.
settings.quirks = 4 | 8 | 16;
context.getSettings();
assert.equal(element('selectSettingsCaptureOutput').value, '16');
context.window.serviceSaveSettings();
assert.equal(saved.quirks, 16);
settings.quirks = 0;
delete settings['capture-screensaver'];
context.getSettings();
assert.equal(element('checkSettingsCaptureScreensaver').checked, false);

context.getStatus();
assert.equal(element('txtInfoPower').textContent, 'Screen Saver');
assert.equal(element('checkSettingsCaptureScreensaver').disabled, false);
delete status.captureScreensaverSupported;
context.getStatus();
assert.equal(element('checkSettingsCaptureScreensaver').disabled, true);
context.window.serviceResetSettings();
assert.equal(saved['capture-screensaver'], false);
assert.equal(saved.nopowerstate, false);
assert.equal(saved.quirks, 0);
console.log('Aerial settings passed: output round-trips, legacy backend, reset and power status');
