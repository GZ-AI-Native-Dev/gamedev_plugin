"""Stage one licensed audio mood in a game's asset manifest."""

import json
import os
import re
import stat
import sys
from contextlib import ExitStack, suppress
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory

from ga_harness.core.paths import HARNESS_ROOT, REPO_ROOT

AUDIO = HARNESS_ROOT / "skills/ga-audio"
PACKS = AUDIO / "packs"
TONE = "audio/kit/vendor/tone"
SELECTION = "audio/packs/selection.json"
NOTICE_FILES = (
    ("Tone.js 15.1.22", "LICENSE.md", b"\n"),
    ("Tone.js bundled banner", "Tone.js.LICENSE.txt", b"\n"),
    ("automation-events 7.0.4", "automation-events.LICENSE", b"\n"),
    ("Babel Runtime 7.26.10", "babel-runtime.LICENSE", b"\n"),
    ("standardized-audio-context 25.3.70", "standardized-audio-context.LICENSE", b"\n"),
    ("tslib 2.6.2", "tslib.LICENSE.txt", b""),
    ("tslib copyright notice", "tslib.CopyrightNotice.txt", b"\n\n"),
)


def _read(path):
    with suppress(FileNotFoundError):
        if not stat.S_ISREG(path.lstat().st_mode) or path.resolve(strict=True) != path:
            raise ValueError(f"Expected a regular file in the game: {path}")
        return path.read_bytes()
    return None


def _directory(path):
    with suppress(FileExistsError):
        path.mkdir()
    if not stat.S_ISDIR(path.lstat().st_mode) or path.resolve(strict=True) != path:
        raise ValueError(f"Expected a real audio directory: {path}")


def _json_bytes(data):
    return (json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode()


def _notices():
    # The generated catalogue trims trailing whitespace from each notice body.
    catalogue = (REPO_ROOT / "THIRD_PARTY_NOTICES.md").read_bytes()
    sections = dict(re.findall(rb"^## ([^\n]+)\n\n[^\n]+\n\n````text\n(.+?)\n````$",
                               catalogue, re.M | re.S))
    for title, filename, ending in NOTICE_FILES:
        if (body := sections.get(title.encode())) is None:
            raise ValueError(f"Missing third-party notice for {title}")
        yield f"{TONE}/{filename}", body + ending


def _publish(game, manifest, files):
    pending = {}
    for name, data in files.items():
        path = game / name
        if (prior := _read(path)) is None:
            pending[path] = data
        elif prior != data:
            message = "A different audio mood is already staged in this game" if name == SELECTION else f"Conflicting local file {path}"
            raise ValueError(message)
    for directory in sorted({parent for path in pending for parent in path.parents if game in parent.parents}):
        _directory(directory)
    with TemporaryDirectory(prefix=".audio-stage-", dir=game / "assets") as temp, ExitStack() as rollback:
        draft = Path(temp) / "manifest.json"
        draft.write_bytes(_json_bytes(manifest))
        for index, path in enumerate(sorted(pending, key=lambda file: file.name == "selection.json")):
            staged = draft.with_name(str(index))
            staged.write_bytes(pending[path])
            os.link(staged, path)  # Fail if a local file appeared after preflight.
            rollback.callback(path.unlink, missing_ok=True)
        draft.replace(game / "assets/manifest.json")
        rollback.pop_all()


def _stage(game, mood, selection, family):
    raw = _read(game / "assets/manifest.json")
    manifest = {"version": 1, "assets": []} if raw is None else json.loads(raw)
    assets, reuse = manifest.get("assets"), manifest.get("reuse", [])
    if (manifest.get("version") != 1 or manifest["version"] is True
            or not isinstance(assets, list) or not isinstance(reuse, list)):
        raise ValueError("Expected a version 1 asset manifest with asset and optional reuse arrays")

    files, license_file = {}, family["licenseFile"]
    for entry in (license_file, *selection["effects"].values()):
        name, digest = entry["path"], entry["sha256"]
        files[name] = (PACKS / name).read_bytes()
        if sha256(files[name]).hexdigest() != digest:
            raise ValueError(f"Checksum mismatch for {name}")
        relative = name.removeprefix("assets/")
        kind = "reference" if entry is license_file else "audio"
        source = dict(kind="reuse", url=family["sourceUrl"], downloadUrl=entry["url"],
                      author=family["author"], license=family["license"], sha256=digest)
        prior = next((row for row in assets if row.get("path") == relative), None)
        if prior is None:
            assets.append(dict(path=relative, kind=kind, source=source))
        else:
            pinned = prior.get("source") or {}
            if (prior.get("kind"), pinned.get("license"), pinned.get("sha256")) != (kind, family["license"], digest):
                raise ValueError(f"Conflicting asset record {relative}")

    tone_js = f"{TONE}/Tone.js"
    files.update({f"audio/{name}": (AUDIO / name).read_bytes() for name in (
        "kit/vendor/tone/Tone.js", "kit/ga-audio.js", "kit/ga-score.mjs",
        "packs/compose.mjs", "packs/moods.mjs", "packs/player.mjs")})
    files.update(_notices())
    manifest.setdefault("reuse", reuse)
    if not any(row.get("path") == tone_js for row in reuse):
        reuse.append(dict(path=tone_js, licenseFile=f"{TONE}/LICENSE.md", noticesFile=f"{TONE}/Tone.js.LICENSE.txt",
                          version="15.1.22", source=dict(kind="reuse",
                          url="https://github.com/Tonejs/Tone.js/releases/tag/15.1.22",
                          author="Yotam Mann and Tone.js contributors", license="MIT")))
    _publish(game, manifest, {SELECTION: _json_bytes(dict(id=mood, **selection)), **files})
    return dict(mood=mood, family=selection["family"], files=len(files) + 1)


def stage_mood(mood, directory):
    """Copy pinned files and atomically merge the game's asset manifest."""
    sources = json.loads((PACKS / "sources.json").read_bytes())
    if (selection := sources["moods"].get(mood)) is None:
        raise ValueError(f'Unknown mood "{mood}"')
    game = Path(directory).resolve(strict=True)
    if _read(game / "index.html") is None:
        raise ValueError("Missing game/index.html")
    lock = game / "assets/.fetch-lock"
    _directory(lock.parent)
    try:
        lock.touch(exist_ok=False)
    except FileExistsError:
        raise ValueError("An asset manifest update is already in progress") from None
    try:
        return _stage(game, mood, selection, sources["families"][selection["family"]])
    finally:
        lock.unlink()


if __name__ == "__main__":
    try:
        if len(sys.argv) < 3 or not all(sys.argv[1:3]):
            raise ValueError("Usage: python -m ga_harness.audio.stage <mood> <package>/game")
        print(json.dumps(stage_mood(*sys.argv[1:3]), separators=(",", ":")))
    except (OSError, ValueError, AttributeError) as error:
        sys.exit(str(error))
