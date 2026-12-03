# load the settings and start blender for the overhead renders

import csv
import gzip
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import quote
from zipfile import BadZipFile, ZipFile

from ldraw_mesh import LDrawArchive


HERE = Path(__file__).resolve().parent
INPUTS = HERE / "inputs"
DOWNLOADS = Path.home() / "Downloads"
LDRAW_RED = 4
BRICKLINK_RED = 5
PART_COLUMNS = ("bricklink_id", "ldraw_file", "name")


def config_path(value, key):
    # resolve paths from the settings file, regardless of the current folder
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"Set {key} to a path in pipeline_config.json.")
    return (HERE / Path(os.path.expandvars(value)).expanduser()).resolve()


def find_input(value, key, filename, required=True):
    if value is not None:
        path = config_path(value, key)
        if path.is_file():
            return path
        raise FileNotFoundError(f"{key} points to a missing file at {path}.")
    for folder in (INPUTS, DOWNLOADS):
        path = folder / filename
        if path.is_file():
            return path
    if required:
        raise FileNotFoundError(f"Put {filename} in {INPUTS} or Downloads, or set {key}.")
    return None


def find_blender(value):
    executable = "blender.exe" if os.name == "nt" else "blender"
    if value is not None:
        path = config_path(value, "blender_executable")
        if path.is_dir():
            path = path / executable
        if path.is_file():
            return path
        raise FileNotFoundError(f"Blender was not found at {path}.")

    on_path = shutil.which(executable)
    if on_path:
        return Path(on_path).resolve()

    # Use the standard Windows install folders before looking for a portable copy
    folders = [INPUTS, DOWNLOADS]
    if os.name == "nt":
        program_files = Path(os.environ.get("ProgramFiles", r"C:\Program Files"))
        local_programs = Path.home() / "AppData" / "Local" / "Programs"
        folders[:0] = [base / "Blender Foundation" for base in (program_files, local_programs)]

    for folder in folders:
        if (folder / executable).is_file():
            return folder / executable
        if not folder.is_dir():
            continue
        found = [
            path for path in folder.iterdir()
            if path.name.lower().startswith("blender") and (path / executable).is_file()
        ]
        if found:
            newest = max(found, key=lambda path: tuple(map(int, re.findall(r"\d+", path.name))))
            return newest / executable
    raise FileNotFoundError("Blender was not found. Set blender_executable in pipeline_config.json.")


def check_models(archive_path, csv_path):
    parts = []
    seen_ids = set()
    open_csv = gzip.open if csv_path.suffix.lower() == ".gz" else open
    with ZipFile(archive_path) as archive, open_csv(csv_path, "rt", encoding="utf-8-sig", newline="") as stream:
        library = LDrawArchive(archive)
        library.color(LDRAW_RED)
        rows = csv.DictReader(stream)
        if not set(PART_COLUMNS).issubset(rows.fieldnames or []):
            raise ValueError(f"{csv_path.name} needs the columns {', '.join(PART_COLUMNS)}.")

        # Cache the references because different parts often use the same LDraw geometry
        references = {}
        for row in rows:
            bricklink_id, filename, name = [(row.get(key) or "").strip() for key in PART_COLUMNS]
            if not all((bricklink_id, filename, name)):
                raise ValueError(f"Missing part information on line {rows.line_num} of {csv_path.name}.")
            if bricklink_id.lower() in seen_ids:
                raise ValueError(f"Duplicate BrickLink ID {bricklink_id}.")
            if "/" in filename or "\\" in filename or not filename.lower().endswith(".dat"):
                raise ValueError(f"{filename} must name a top-level LDraw .dat file.")
            seen_ids.add(bricklink_id.lower())
            member = f"parts/{filename.lower()}"
            if member not in library.members:
                raise FileNotFoundError(f"BrickLink part {bricklink_id} needs {member} in {archive_path.name}.")

            # A type 1 line references another file. Follow each reference until the whole part has been checked.
            pending = [member]
            visited = set()
            while pending:
                source = library.branded_stud(pending.pop())
                if source in visited:
                    continue
                visited.add(source)
                if source not in references:
                    references[source] = [
                        library.reference(source, fields) for fields in library.records(source)
                        if fields[0] == "1"
                    ]
                pending.extend(references[source])

            parts.append({
                "bricklink_id": bricklink_id,
                "name": name,
                "ldraw_member": library.members[member],
                "ldraw_color_id": LDRAW_RED,
                "bricklink_color_id": BRICKLINK_RED,
                "bricklink_url": (
                    f"https://www.bricklink.com/v2/catalog/catalogitem.page"
                    f"?P={quote(bricklink_id, safe='')}&C={BRICKLINK_RED}"
                ),
                "geometry_dependencies": len(visited) - 1,
            })
    if not parts:
        raise ValueError(f"{csv_path.name} has no rows to render.")
    return parts


def main():
    config = json.loads((HERE / "pipeline_config.json").read_text(encoding="utf-8-sig"))
    if not isinstance(config, dict):
        raise ValueError("pipeline_config.json must contain a JSON object.")
    action = config.get("action", "render")
    if action not in ("render", "check_models"):
        raise ValueError("Set action to render or check_models.")

    # check the models before starting blender
    ldraw = find_input(config.get("ldraw_archive"), "ldraw_archive", "complete.zip")
    parts_csv = config_path(config.get("parts_csv", "pilot_parts.csv"), "parts_csv")
    print(f"Using LDraw archive at {ldraw}", flush=True)
    parts = check_models(ldraw, parts_csv)
    for part in parts:
        print(f"{part['bricklink_id']} | {part['ldraw_member']} | "
              f"{part['geometry_dependencies']} dependencies verified", flush=True)
    if action == "check_models":
        return

    for key in ("camera_height_mm", "frame_width_mm"):
        value = config.get(key)
        if type(value) not in (int, float) or not math.isfinite(value) or value <= 0:
            raise ValueError(f"{key} must be a positive, finite number.")
    offsets = config.get("belt_offsets_mm", [])
    if not isinstance(offsets, list) or any(
        type(value) not in (int, float) or not math.isfinite(value) for value in offsets
    ):
        raise ValueError("belt_offsets_mm must be a JSON list of finite numbers.")
    if not isinstance(config.get("rig"), dict):
        raise ValueError("Include the rig object in pipeline_config.json.")

    blender = find_blender(config.get("blender_executable"))
    addon = find_input(config.get("import_ldraw_zip"), "import_ldraw_zip",
                       "ImportLDraw-1.3.0.zip", required=False)
    out = config_path(config.get("output_directory", "output/pilot"), "output_directory")
    print(f"Using Blender at {blender}", flush=True)
    print(f"Writing renders to {out}", flush=True)
    print(f"Using ImportLDraw at {addon}" if addon else "Using the built-in LDraw reader", flush=True)

    # Record the archive version so images from different model libraries are identifiable
    with ldraw.open("rb") as archive:
        archive_hash = hashlib.file_digest(archive, "sha256").hexdigest()

    # Blender reads the resolved settings from a file so even a large part list fits
    with TemporaryDirectory(prefix="spectrastud-") as directory:
        work = Path(directory)
        request = work / "request.json"
        request.write_text(json.dumps({
            "ldraw_archive": str(ldraw),
            "ldraw_archive_sha256": archive_hash,
            "import_ldraw_zip": str(addon) if addon else None,
            "output_directory": str(out),
            "parts": parts,
            "camera_height_mm": config["camera_height_mm"],
            "frame_width_mm": config["frame_width_mm"],
            "belt_offsets_mm": offsets,
            "rig": config["rig"],
        }), encoding="utf-8")
        # keep blender preferences in the temporary folder
        environment = dict(os.environ, BLENDER_USER_RESOURCES=str(work / "blender"))
        environment["SPECTRASTUD_RENDER_REQUEST"] = str(request)
        subprocess.run([
            str(blender), "--background", "--factory-startup", "--disable-autoexec",
            "--python-exit-code", "1", "--python", str(HERE / "render_part.py"),
        ], env=environment, check=True)


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as error:
        print(f"Blender stopped with exit code {error.returncode}.", file=sys.stderr)
        raise SystemExit(1)
    except (BadZipFile, KeyError, OSError, ValueError) as error:
        print(error, file=sys.stderr)
        raise SystemExit(1)
