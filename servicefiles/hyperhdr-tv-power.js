// Run on a rooted webOS TV alongside HyperHDR. Gate LED output and select the TV during its screensavers.
'use strict';

const fs = require('fs');
const http = require('http');
const { execFile } = require('child_process');
const { promisify } = require('util');
const exec = promisify(execFile);
const marker = '/run/webosbrew-hyperhdr-led-paused';
const sourceMarker = '/run/webosbrew-hyperhdr-tv-source';
const reconnectMarker = '/run/webosbrew-hyperhdr-piccap-reconnect';
const interval = 2500;
const screenOn = new Set(['Active', 'Screen Saver']);
const screenOff = new Set(['Screen Off', 'Active Standby', 'Standby', 'Suspend', 'Power Off', 'Off']);
const pcInput = process.argv[2];
let missingSince = 0;
let nextRecovery = 0;
let socketInode = null;
let receiverMissingSince = 0;
let nextReceiverRecovery = 0;

function rpc(command) {
    return new Promise((resolve, reject) => {
        const body = JSON.stringify(command);
        const request = http.request({
            host: '127.0.0.1', port: 8090, path: '/json-rpc', method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }
        }, response => {
            let content = '';
            response.setEncoding('utf8');
            response.on('data', data => { content += data; });
            response.on('error', reject);
            response.on('end', () => {
                try {
                    const result = JSON.parse(content);
                    if (response.statusCode !== 200 || result.success === false) {
                        throw new Error(result.error || 'HyperHDR request failed');
                    }
                    resolve(result);
                } catch (error) {
                    reject(error);
                }
            });
        });
        request.setTimeout(2000, () => request.destroy(new Error('HyperHDR timeout')));
        request.on('error', reject);
        request.end(body);
    });
}

async function luna(uri, params = {}) {
    const { stdout } = await exec('/usr/bin/luna-send', [
        '-w', '2000', '-n', '1', uri, JSON.stringify(params)
    ], { timeout: 3000 });
    const result = JSON.parse(stdout);
    if (result.returnValue !== true) throw new Error('Luna request failed: ' + uri);
    return result;
}

async function getPowerState() {
    return (await luna('luna://com.webos.service.tvpower/power/getPowerState')).state;
}

async function receiverInfo(state) {
    try {
        const info = (await rpc({ command: 'serverinfo' })).info;
        receiverMissingSince = 0;
        return info;
    } catch (error) {
        const now = Date.now();
        if (!receiverMissingSince) receiverMissingSince = now;
        if (screenOn.has(state) && now - receiverMissingSince >= 5000 && now >= nextReceiverRecovery) {
            nextReceiverRecovery = now + 60000;
            const loader = await luna('luna://org.webosbrew.hyperhdr.loader.service/status');
            if (!loader.running && screenOn.has(await getPowerState())) {
                await luna('luna://org.webosbrew.hyperhdr.loader.service/start');
                console.log('Restarted unavailable HyperHDR:', state);
            }
        }
        throw error;
    }
}

async function shouldSelectTv(state, input = pcInput, callLuna = luna) {
    if (state === 'Screen Saver') return true;
    if (state !== 'Active') return null;
    const foreground = await callLuna('luna://com.webos.applicationManager/getForegroundAppInfo');
    if (!foreground.appId) return null;
    if (foreground.appId !== input) return true;
    const video = await callLuna('luna://com.webos.service.videooutput/getStatus');
    const main = video.video.find(item => item.sink === 'MAIN');
    if (!main || main.connectedSource !== 'HDMI') return null;
    if (!main.context || main.context === 'unknown') return null;
    const result = await callLuna('luna://com.webos.service.extinputs.hdmi/getSignalState', {
        pipelineId: main.context
    });
    const signal = result.signalState;
    if (!signal) return null;
    if (signal.screensaverType === 'NO_SIGNAL' && signal.videoSignalState === 'bad') return true;
    if (signal.videoSignalState === 'good') return false;
    return null;
}

async function checkLocalSource(state, info) {
    let inode = null;
    try { inode = fs.statSync('/tmp/hyperhdr-domain').ino; } catch (_) { /* receiver may be restarting */ }
    if (inode !== socketInode) {
        socketInode = inode;
        missingSince = 0;
        nextRecovery = 0;
    }
    const tv = info.priorities.find(item => item.active && item.origin === 'webos@LocalSocket');
    if (tv) {
        missingSince = 0;
        nextRecovery = 0;
        return tv;
    }
    const now = Date.now();
    if (!missingSince) missingSince = now;
    if (inode === null || now - missingSince < 7500 || now < nextRecovery) return null;
    nextRecovery = now + 60000;
    const status = await luna('luna://org.webosbrew.piccap.service/status');
    if (status.isRunning && !status.powerPaused) {
        fs.writeFileSync(reconnectMarker, 'pending\n', { mode: 0o600 });
        await luna('luna://org.webosbrew.piccap.service/stop');
        if (screenOn.has(await getPowerState())) {
            await luna('luna://org.webosbrew.piccap.service/start');
            fs.unlinkSync(reconnectMarker);
            console.log('Reconnected PicCap after missing local source:', state);
        }
    }
    return null;
}

async function reconcileSource(state) {
    const info = await receiverInfo(state);
    const tv = await checkLocalSource(state, info);
    const selectTv = await shouldSelectTv(state);
    if (selectTv === null) return null;
    const owned = fs.existsSync(sourceMarker);
    if (selectTv) {
        if (!tv) {
            if (!owned && !info.priorities_autoselect) return true;
            // Until the local source returns, do not display the PC's image.
            return false;
        }
        if (!owned && !info.priorities_autoselect) return true;
        if (info.priorities_autoselect || !tv.visible) {
            fs.writeFileSync(sourceMarker, String(tv.priority), { mode: 0o600 });
            await rpc({ command: 'sourceselect', priority: tv.priority });
            console.log('TV capture selected:', tv.priority, state);
        }
    } else if (owned) {
        const previous = Number(fs.readFileSync(sourceMarker, 'utf8'));
        const chosen = info.priorities.find(item => item.visible && item.active);
        if (!info.priorities_autoselect && (!chosen || chosen.priority === previous)) {
            await rpc({ command: 'sourceselect', auto: true });
            console.log('Automatic source selection restored');
        }
        fs.unlinkSync(sourceMarker);
    }
    return true;
}

async function ledEnabled() {
    const result = await rpc({ command: 'serverinfo' });
    const component = result.info.components.find(item => item.name === 'LEDDEVICE');
    if (!component || typeof component.enabled !== 'boolean') throw new Error('LEDDEVICE unavailable');
    return component.enabled;
}

async function setLed(enabled) {
    await rpc({ command: 'componentstate', componentstate: { component: 'LEDDEVICE', state: enabled } });
}

// Release only state changes owned by this helper when it is disabled.
async function release() {
    if (fs.existsSync(sourceMarker)) {
        const info = (await rpc({ command: 'serverinfo' })).info;
        const previous = Number(fs.readFileSync(sourceMarker, 'utf8'));
        const selected = info.priorities.find(item => item.visible && item.active);
        if (!info.priorities_autoselect && (!selected || selected.priority === previous)) {
            await rpc({ command: 'sourceselect', auto: true });
        }
        fs.unlinkSync(sourceMarker);
    }
    if (fs.existsSync(marker)) {
        if (!(await ledEnabled())) await setLed(true);
        fs.unlinkSync(marker);
    }
    if (fs.existsSync(reconnectMarker)) {
        if (screenOn.has(await getPowerState())) {
            const status = await luna('luna://org.webosbrew.piccap.service/status');
            if (!status.isRunning && !status.powerPaused) {
                await luna('luna://org.webosbrew.piccap.service/start');
            }
        }
        fs.unlinkSync(reconnectMarker);
    }
}

async function reconcile() {
    const state = await getPowerState();
    if (screenOn.has(state) && fs.existsSync(reconnectMarker)) {
        await luna('luna://org.webosbrew.piccap.service/start');
        fs.unlinkSync(reconnectMarker);
    }
    const sourceReady = screenOn.has(state) ? await reconcileSource(state) : null;
    const pausedByUs = fs.existsSync(marker);
    if (screenOff.has(state) || sourceReady === false) {
        if (await ledEnabled()) {
            fs.writeFileSync(marker, 'paused\n', { mode: 0o600 });
            await setLed(false);
            console.log('LED output disabled:', state);
        }
    } else if (screenOn.has(state) && sourceReady === true && pausedByUs) {
        if (!(await ledEnabled())) {
            await setLed(true);
            console.log('LED output enabled:', state);
        } else {
            // Confirm the asynchronous LED-device change before releasing ownership.
            fs.unlinkSync(marker);
        }
    }
}

let lastError = '';
async function tick() {
    try {
        await reconcile();
        lastError = '';
    } catch (error) {
        if (error.message !== lastError) console.error(error.message);
        lastError = error.message;
    } finally {
        setTimeout(tick, interval);
    }
}

if (require.main === module) {
    if (pcInput === '--release') {
        release().catch(error => {
            console.error(error.message);
            process.exitCode = 1;
        });
    } else if (/^com\.webos\.app\.hdmi[1-4]$/.test(pcInput || '')) {
        tick();
    } else {
        console.error('Specify the PC HDMI app, e.g. com.webos.app.hdmi1');
        process.exitCode = 2;
    }
}

module.exports = { shouldSelectTv };
