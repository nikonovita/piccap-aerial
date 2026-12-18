# Optional HyperHDR PC/TV switching

This companion runs on the rooted LG TV alongside PicCap and HyperHDR. It is
for an installation where a desktop PC forwards capture to the TV's HyperHDR
instance, and the same LED strip should follow the TV's own content when the PC
display is off or another TV application/input is in use.

## Requirements

- Rooted webOS 25 TV, Homebrew Channel startup hooks and Node.js on the TV.
- HyperHDR running on the TV, with its local JSON-RPC endpoint on port 8090.
- PicCap sending to the local HyperHDR Unix socket (`/tmp/hyperhdr-domain`).
- A PC Forwarder configured to send to this HyperHDR instance with a higher
  precedence (numerically lower priority) than PicCap. For example, PC 140 and
  PicCap 149. Keep the existing receiver and LED hardware settings.
- HyperHDR's Background effect should be disabled if the LEDs need to go dark
  when there is no active input. Set the LED controller's idle preset to off
  or black if it has such a feature.

## Enable

The experimental IPK includes the companion. On an existing root SSH session,
choose the physical HDMI input that is connected to the PC, for example HDMI1:

```sh
sh /media/developer/apps/usr/palm/services/org.webosbrew.piccap.service/hyperhdr-tv-power-setup.sh enable hdmi1
```

Use `hdmi2`, `hdmi3` or `hdmi4` if appropriate. This creates a Homebrew startup
hook and starts a systemd-managed companion. Repeating the command updates the
selected PC input. On a TV with the earlier standalone version of this helper,
the command also migrates the recognized old boot hook and retains a backup.
The controller is opt-in and does not change general PicCap behavior on other TVs.

## Behavior

| LG state | HyperHDR selection |
|---|---|
| Configured PC HDMI input with a good video signal | Automatic source selection (PC wins by its configured priority) |
| Configured HDMI input with No Signal | Active local PicCap input |
| Internal TV app (e.g. YouTube), Home or another input | Active local PicCap input |
| Aerial / Screen Saver | Active local PicCap input |
| Screen Off / Active Standby / Standby | LED output disabled |

During a TV-selected period, a missing local PicCap source temporarily suppresses
LED output. The controller checks the local PicCap source whenever the TV screen
is active, including while the PC source is selected. If the receiver's Unix
socket is replaced or the source disappears, it attempts to reconnect a running
PicCap after a short delay, with rate-limited retries. A manually stopped
capture is not started by that recovery. If HyperHDR itself is unavailable and
its loader confirms it stopped, the controller attempts to start it while the
TV is active or displaying a screensaver. Disable this optional companion first
if you need to deliberately stop HyperHDR for maintenance.
The controller remembers which source/LED changes it made and restores automatic
selection when the PC signal returns. Unknown HDMI transition states are left
alone until a definite answer is available.

## Disable

While HyperHDR is running, execute:

```sh
sh /media/developer/apps/usr/palm/services/org.webosbrew.piccap.service/hyperhdr-tv-power-setup.sh disable
```

This stops the helper, releases its source/LED overrides and removes its
autostart hook. Disable it before uninstalling PicCap. This returns to HyperHDR's
normal control behavior.

## On-device observations

The standalone predecessor of the bundled helper was tested on an LG OLED42C44LA
(webOS 25 / 10.3.1), HyperHDR 22 and a separate PC Forwarder. The TV reported
`videoSignalState=bad` and `screensaverType=NO_SIGNAL` after Windows disabled
its HDMI output, while PC priority 140 remained active. Selecting PicCap 149
restored the physical LEDs, including in YouTube. Automated switching back to
140 was observed on HDMI signal restoration. In Active Standby, disabling
HyperHDR LEDDEVICE stopped the controller's UDP stream. After an independent
HyperHDR restart, a PicCap stop/start restored the missing local stream.
On the same TV, the revised controller automatically reconnected PicCap during
HDMI after a controlled HyperHDR restart. During Aerial, a controlled HyperHDR
stop was followed by automatic receiver restart, capture reconnection and
selection of PicCap in approximately 20 seconds. The owner confirmed the physical
LED colors followed Aerial again. The cause of the original HyperHDR process
exit remains undetermined.

The packaged enable/disable workflow and other firmware/controller combinations
require additional on-device testing. API failures, unsupported capture planes
and DRM restrictions may still prevent valid image capture.
