# Experimental Aerial capture for LG webOS

Target tested on device: LG OLED42C44LA, webOS 25 / 10.3.1-3006,
Aerial 3.1.1 and HyperHDR 22. This remains an experimental fork.
Display output captured Aerial on the tested TV. Blended did not produce useful
output there. Screen Off stopped capture and Screen On resumed it.

## Changes

- An opt-in **Capture during screensaver** setting allows the exact tvpowerd
  state `Screen Saver` as well as `Active`. Other states still pause capture.
  The existing **Disable powerstate check** setting takes precedence: leave it
  unchecked to retain standby and screen-off handling.
- The status bar shows the last observed power state and whether it paused capture.
- **Capture output** exposes existing backend output choices. One output can be
  selected at a time; the setting preserves the other quirk flags. Existing
  configurations containing several output flags are normalized using the
  backend's existing precedence. `Scaler output` also retains the old DILE_VT
  alternative-output flag (`0x4`).
- The screensaver checkbox is disabled when an older, unpatched service is running.
- Optional on-TV HyperHDR companion for PC/TV source switching, LED shutoff in
  standby and local capture reconnection. See [setup](HYPERHDR_SWITCHING.md).

On webOS 25/26 Aerial uses a web screensaver; older QML-specific advice is not
necessarily applicable. The power-state change only helps when tvpowerd was
stopping capture. It cannot grant access to an unavailable video plane.

## Build

Clone this fork with recursive submodules and follow the upstream toolchain
instructions. `npm run build-all` and `npm run build-backend` apply
`patches/aerial-capture.patch` to the pinned hyperion-webos submodule via npm's
prebuild hook. Repeated builds detect the already applied patch. An incompatible
submodule fails the check without applying a partial patch. Do not commit the
dirty submodule pointer after building.

Run `npm test` for frontend configuration round-trips, backend patch application
and compiled power-policy tests. These do not replace an ARM build or TV test.

GitHub Actions runs the same tests and produces the `piccap_ipk` artifact.
Fork workflows may need to be enabled on the Actions page before the first run.
The package keeps the original app/service ID and version 0.5.3, so installing
it replaces the existing PicCap package; it is not a second app.

## TV test

1. Note the existing PicCap connection settings and obtain the official 0.5.3
   package for rollback before replacing it with the experimental IPK.
2. Leave the address, port and LED configuration unchanged. In Advanced, enable
   **Capture during screensaver**, leave **Disable powerstate check** unchecked,
   keep **Capture output: Display**, then Save.
3. Check ordinary video and Aerial while watching HyperHDR's image preview.
   A phone can show the preview while the TV displays the screensaver.
4. If capture still fails, change only **Capture output** to **Blended**, Save,
   and repeat. This uses the existing vtCapture blended-output flag `0x10`.
   No output choice is known to work on every TV.
5. Test leaving the screensaver, turning the screen off and normal standby.
   Stop if the experimental output disrupts normal capture and restore Display.

For diagnosis, record the PicCap service status before, during and after Aerial.
On an existing root SSH session, this read-only command returns the power state,
pause flag, backend, connection and measured framerate:

```sh
luna-send -n 1 -f luna://org.webosbrew.piccap.service/status '{}'
```

Compare it with tvpowerd directly if `powerState` is empty:

```sh
luna-send -n 1 -f luna://com.webos.service.tvpower/power/getPowerState '{}'
```

If the service remains running and connected during `Screen Saver` but the
preview stays black or frozen, the remaining problem is in capture/backend
access, not the power-state gate. Collect Hyperion-WebOS logs from PicCap's
Logs page as well. Frame dumps are deliberately not enabled by this fork.

## Sources

- [Known Aerial capture report](https://github.com/webosbrew/hyperion-webos/issues/119)
- [Aerial webOS 25/26 implementation](https://github.com/aabytt/custom-screensaver-aerial/blob/main/docs/webos-25-26.md)
- [Aerial tvpowerd handling](https://github.com/aabytt/custom-screensaver-aerial/blob/main/assets/videoads-flag.sh)
- [Upstream capture outputs](https://github.com/webosbrew/hyperion-webos/blob/00c932f092084b234b3f619b060a98fa134c12bd/unicapture/backends/libvtcapture.cpp)
