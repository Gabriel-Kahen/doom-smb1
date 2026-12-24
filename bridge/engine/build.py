"""Build a silent PureDOOM WebAssembly module with no embedded game data."""
import hashlib
import os
from pathlib import Path
import subprocess
import urllib.request
import zipfile

os.chdir(Path(__file__).resolve().parent)
build = Path("build")
build.mkdir(exist_ok=True)
revision = "355cfbd16fac119718879239336ee2ea408886bd"
for name, digest in {
    "PureDOOM.h": "ec16ce721436bf3fa4c338320afedd56a93c0b563a94ebf283718503c71ca780",
    "README.md": "b7bde075a23533d65e671993682a9bd98e4afe25f8544967453652c2645b526a",
    "LICENSE": "8177f97513213526df2cf6184d8ff986c675afb514d4e68a404010521b880643",
}.items():
    path = build / name
    if not path.exists():
        url = f"https://raw.githubusercontent.com/Daivuk/PureDOOM/{revision}/{name}"
        with urllib.request.urlopen(url, timeout=30) as stream:
            path.write_bytes(stream.read())
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(f"Unexpected source digest for {path}")

# Disable sound and music before initialization, so even the WAD audio lumps stay unused.
lines = (build / "PureDOOM.h").read_text().splitlines(keepends=True)
for name in ["I_InitSound", "S_Init", "S_Start", "S_StartSoundAtVolume", "S_StopSound",
             "S_PauseSound", "S_ResumeSound", "S_UpdateSounds", "S_ChangeMusic", "S_StopMusic"]:
    i, = [i for i,line in enumerate(lines) if line.startswith(f"void {name}(") and lines[i+1].strip()=="{"]
    lines[i+1] += "    return; // silent browser build\n"
(build / "silent.h").write_text("".join(lines))
subprocess.run(["clang", "--target=wasm32-unknown-unknown", "-std=gnu11", "-O3",
    "-ffreestanding", "-fwrapv", "-fno-strict-aliasing", "-fno-delete-null-pointer-checks",
    "-fno-builtin", "-nostdlib", "-isystem", "build", "-Wl,--no-entry", "-Wl,--strip-all",
    "-Wl,-z,stack-size=1048576", "bridge.c", "-o", "engine.wasm"],check=True)

with zipfile.ZipFile("engine-source.zip", "w", zipfile.ZIP_DEFLATED) as archive:
    for path in ["README.md", "build.py", "bridge.c", "engine.js", "check.mjs",
                 "build/PureDOOM.h", "build/silent.h", "build/LICENSE", "build/README.md"]:
        archive.write(path)
