#!/bin/sh
# Optional helper for an on-TV HyperHDR with a PC forwarding its desktop.
set -e

SERVICE_DIR=/media/developer/apps/usr/palm/services/org.webosbrew.piccap.service
SCRIPT="$SERVICE_DIR/hyperhdr-tv-power.js"
SETUP="$SERVICE_DIR/hyperhdr-tv-power-setup.sh"
STATE_DIR=/var/lib/webosbrew
BOOT_HOOK="$STATE_DIR/init.d/99-hyperhdr-tv-power"
CONFIG="$STATE_DIR/hyperhdr-tv-power-input"
UNIT=webosbrew-hyperhdr-power-gate.service

validate_input() {
    case "$1" in
        hdmi1|hdmi2|hdmi3|hdmi4) ;;
        *) echo "Specify the PC input: hdmi1, hdmi2, hdmi3 or hdmi4" >&2; exit 2 ;;
    esac
}

start() {
    [ -s "$CONFIG" ] || exit 0
    read -r input < "$CONFIG"
    validate_input "$input"
    if ! systemctl is-active --quiet "$UNIT"; then
        systemd-run --unit="$UNIT" --property=Restart=always --property=RestartSec=3 \
            /usr/bin/node "$SCRIPT" "com.webos.app.$input"
    fi
}

case "${1:-start}" in
    enable)
        validate_input "${2:-}"
        test -f "$SCRIPT"
        test -f "$SETUP"
        /usr/bin/node --check "$SCRIPT"
        mkdir -p "$STATE_DIR/init.d"
        if [ -e "$BOOT_HOOK" ] && [ "$(readlink "$BOOT_HOOK" 2>/dev/null || true)" != "$SETUP" ]; then
            # Migrate only the earlier standalone helper with the same unit.
            if ! grep -q 'webosbrew-hyperhdr-power-gate.service' "$BOOT_HOOK"; then
                echo "An unrelated startup hook already exists at $BOOT_HOOK" >&2
                exit 1
            fi
            cp -p "$BOOT_HOOK" "$STATE_DIR/hyperhdr-tv-power-hook.previous"
        fi
        chmod +x "$SETUP"
        printf '%s\n' "$2" > "$CONFIG"
        if systemctl is-active --quiet "$UNIT"; then
            systemctl stop "$UNIT"
        fi
        ln -sf "$SETUP" "$BOOT_HOOK"
        start
        ;;
    disable)
        if [ "$(readlink "$BOOT_HOOK" 2>/dev/null || true)" != "$SETUP" ]; then
            echo "The packaged helper is not installed." >&2
            exit 1
        fi
        systemctl stop "$UNIT" 2>/dev/null || true
        if ! /usr/bin/node "$SCRIPT" --release; then
            echo "Could not restore HyperHDR state. Try disabling again while HyperHDR is running." >&2
            start
            exit 1
        fi
        rm -f "$BOOT_HOOK" "$CONFIG"
        ;;
    start) start ;;
    *) echo "Usage: $0 enable hdmi1|hdmi2|hdmi3|hdmi4, or $0 disable" >&2; exit 2 ;;
esac
