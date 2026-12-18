const assert = require('node:assert/strict');
const { shouldSelectTv } = require('../servicefiles/hyperhdr-tv-power.js');

const pc = 'com.webos.app.hdmi2';

function fixture(appId, videoSignalState, screensaverType, main = true) {
    return async (uri, params) => {
        if (uri.endsWith('/getForegroundAppInfo')) return { appId };
        if (uri.endsWith('/getStatus')) return {
            video: main ? [{ sink: 'MAIN', connectedSource: 'HDMI', context: 'pipeline' }] : []
        };
        if (uri.endsWith('/getSignalState')) {
            assert.deepEqual(params, { pipelineId: 'pipeline' });
            return { signalState: { videoSignalState, screensaverType } };
        }
        throw new Error('Unexpected Luna URI: ' + uri);
    };
}

(async () => {
    assert.equal(await shouldSelectTv('Active', pc, fixture(pc, 'good', 'NO_SCREEN_SAVER')), false);
    assert.equal(await shouldSelectTv('Active', pc, fixture(pc, 'bad', 'NO_SIGNAL')), true);
    assert.equal(await shouldSelectTv('Active', pc, fixture(pc, 'unknown', 'UNKNOWN')), null);
    assert.equal(await shouldSelectTv('Active', pc, fixture(pc, 'good', 'NO_SCREEN_SAVER', false)), null);
    assert.equal(await shouldSelectTv('Active', pc, fixture('youtube.leanback.v4')), true);
    assert.equal(await shouldSelectTv('Active', pc, fixture('com.webos.app.home')), true);
    assert.equal(await shouldSelectTv('Active', pc, fixture('com.webos.app.hdmi1')), true);
    assert.equal(await shouldSelectTv('Screen Saver', pc, fixture(pc)), true);
    assert.equal(await shouldSelectTv('Active Standby', pc, fixture(pc)), null);
    assert.equal(await shouldSelectTv('Screen Off', pc, fixture(pc)), null);
    console.log('HyperHDR source policy: PC input, no signal, TV apps, Aerial and standby passed');
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
