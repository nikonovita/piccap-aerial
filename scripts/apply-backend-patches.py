#!/usr/bin/env python3
"""Apply the fork's backend patch without changing the upstream submodule pin."""
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "hyperion-webos"
PATCH = ROOT / "patches" / "aerial-capture.patch"


def git_apply(*options):
    return subprocess.run(
        ["git", "-C", str(BACKEND), "apply", *options, str(PATCH)],
        capture_output=True, text=True, check=False,
    )


def main():
    result = git_apply("--check")
    if result.returncode == 0:
        applied = git_apply()
        if applied.returncode:
            raise SystemExit(applied.stderr)
        print("Applied Aerial capture backend patch")
    elif git_apply("--reverse", "--check").returncode == 0:
        print("Aerial capture backend patch already applied")
    else:
        raise SystemExit("Backend does not match the Aerial patch; no files changed.\n" + result.stderr)


if __name__ == "__main__":
    main()
