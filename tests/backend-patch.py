"""Validate patch application, repeat builds, conflict handling and power policy."""
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]


def run(*args, cwd=None, check=True):
    return subprocess.run(args, cwd=cwd, check=check, capture_output=True, text=True)


with tempfile.TemporaryDirectory() as tmp:
    project = Path(tmp)
    backend = project / "hyperion-webos"
    (backend / "src").mkdir(parents=True)
    for name in ("service.c", "service.h", "settings.c", "settings.h", "power_policy.h"):
        source = ROOT / "hyperion-webos" / "src" / name
        if source.exists():
            shutil.copyfile(source, backend / "src" / name)
    for directory in ("scripts", "patches"):
        shutil.copytree(ROOT / directory, project / directory)
    run("git", "init", "-q", cwd=backend)
    patch = str(project / "patches" / "aerial-capture.patch")
    # npm test works both before and after the build hook has applied the patch.
    if (backend / "src" / "power_policy.h").exists():
        run("git", "apply", "--reverse", patch, cwd=backend)
    script = str(project / "scripts" / "apply-backend-patches.py")
    assert "Applied" in run("python3", script).stdout
    once = {p.name: p.read_bytes() for p in (backend / "src").iterdir()}
    assert "already applied" in run("python3", script).stdout
    assert once == {p.name: p.read_bytes() for p in (backend / "src").iterdir()}
    executable = str(project / "power-policy-test")
    run("cc", "-std=c99", "-Wall", "-Wextra", "-Werror", "-pedantic",
        "-I" + str(backend / "src"), str(ROOT / "tests" / "power-policy.c"), "-o", executable)
    print(run(executable).stdout.strip())
    run("git", "apply", "--reverse", patch, cwd=backend)
    settings = backend / "src" / "settings.h"
    settings.write_text(settings.read_text().replace("bool no_powerstate;", "bool changed_upstream;"))
    before = {p.name: p.read_bytes() for p in (backend / "src").iterdir()}
    result = run("python3", script, check=False)
    assert result.returncode != 0
    assert before == {p.name: p.read_bytes() for p in (backend / "src").iterdir()}
    print("Backend patch passed: clean apply, repeat builds and atomic conflict rejection")
