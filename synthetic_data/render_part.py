# render the three brick poses inside blender

import json
import math
import os
import sys
from itertools import product
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import quote
from zipfile import ZipFile

import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))  # let blender find the ldraw reader
from ldraw_mesh import LDrawArchive, import_addon_part, import_plain_part, register_importer


POSES = (
    ("top", "upright", 0),
    ("side", "side_x_positive", 90),
    ("bottom", "upside_down", 180),
)


def setup_scene(config):
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    rig = config["rig"]

    # clear the default cube, camera, and light
    for obj in list(scene.objects):
        bpy.data.objects.remove(obj, do_unlink=True)

    # Keep one overhead camera so part size in pixels stays proportional to its real size
    height = config["camera_height_mm"]
    width = config["frame_width_mm"]
    camera = bpy.data.objects.new("Overhead Camera", bpy.data.cameras.new("Overhead Lens"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.location = (0, 0, height / 1000)
    camera.rotation_euler = (0, 0, 0)
    camera.data.type = "ORTHO"
    camera.data.sensor_fit = "HORIZONTAL"
    camera.data.ortho_scale = width / 1000
    camera.data.clip_start = 0.001
    camera.data.clip_end = 10.0

    # make the matte surface under the part
    bpy.ops.mesh.primitive_plane_add(size=3.0)
    floor = bpy.context.object
    floor.name = "Lightbox floor"
    material = bpy.data.materials.new("Matte lightbox floor")
    if material.node_tree is None:
        material.use_nodes = True
    surface = material.node_tree.nodes.get("Principled BSDF")
    surface.inputs["Base Color"].default_value = (*rig["floor"]["rgb_linear"], 1.0)
    surface.inputs["Roughness"].default_value = rig["floor"]["roughness"]
    floor.data.materials.append(material)

    # Aim both area lights at the belt and keep their settings fixed for the batch
    target = Vector([value / 1000 for value in rig["light_target_mm"]])
    for settings in rig["lights"]:
        light = bpy.data.lights.new(settings["name"], "AREA")
        light.energy = settings["watts"]
        light.size = settings["size_mm"] / 1000
        obj = bpy.data.objects.new(settings["name"], light)
        scene.collection.objects.link(obj)
        obj.location = Vector([value / 1000 for value in settings["position_mm"]])
        obj.rotation_euler = (target - obj.location).to_track_quat("-Z", "Y").to_euler()

    scene.world = bpy.data.worlds.new("Lightbox ambient")
    if scene.world.node_tree is None:
        scene.world.use_nodes = True
    background = scene.world.node_tree.nodes.get("Background")
    background.inputs["Color"].default_value = (0.18, 0.18, 0.18, 1.0)
    background.inputs["Strength"].default_value = rig["ambient_strength"]
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = rig["exposure_ev"]

    # use the same render settings for every shot
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = rig["cycles_samples"]
    scene.cycles.use_denoising = True
    scene.render.resolution_x = scene.render.resolution_y = rig["resolution_px"]
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.color_depth = "8"
    scene.render.film_transparent = False
    scene.render.dither_intensity = 0.0
    scene.render.use_compositing = False
    bpy.context.view_layer.update()

    # Save the effective camera so the images can be traced to their capture settings
    capture_rig = {
        **rig,
        "light_target_mm": [value * 1000 for value in target],
        "camera": {
            "projection": "orthographic",
            "position_mm": [0, 0, height],
            "frame_width_mm": width,
            "pixels_per_mm": rig["resolution_px"] / width,
            "matrix_world": [list(row) for row in camera.matrix_world],
        },
    }
    return scene, camera, capture_rig


def plan_shots(scene, camera, points, part_id, offsets, margin):
    shots = []
    for view, orientation, tilt in POSES:
        rotation = Matrix.Rotation(math.radians(tilt), 3, "X")
        rotated = points @ np.asarray(rotation).T
        low = rotated.min(axis=0)
        high = rotated.max(axis=0)

        for offset, suffix in offsets.items():
            # Center the rotated part and lower its lowest point onto the belt before shifting it
            shift = np.array((
                -(low[0] + high[0]) / 2 + offset / 1000,
                -(low[1] + high[1]) / 2,
                -low[2],
            ))

            # Check the corners of the part's bounds before saving any images for that part
            for corner in product(*zip(low + shift, high + shift)):
                x, y, depth = world_to_camera_view(scene, camera, Vector(corner))
                if not (margin <= x <= 1 - margin and margin <= y <= 1 - margin
                        and camera.data.clip_start < depth < camera.data.clip_end):
                    raise ValueError(
                        f"{part_id} clips in the {view} pose at {offset:g} mm. "
                        "Adjust belt_offsets_mm, frame_width_mm, or camera_height_mm."
                    )

            transform = Matrix.Translation(Vector(shift)) @ rotation.to_4x4()
            shots.append(({
                "orientation": orientation,
                "tilt_axis": "X",
                "tilt_degrees": tilt,
                "yaw_degrees": 0,
                "view": view,
                "belt_offset_mm": offset,
                "image": f"{part_id}_{view}{suffix}.png",
                "part_transform": [list(row) for row in transform],
            }, transform))
    return shots


def already_rendered(folder, settings, part, filenames):
    metadata = folder / "part.json"
    if not metadata.is_file():
        return False
    saved = json.loads(metadata.read_text(encoding="utf-8"))
    saved_settings = saved.get("settings", {})
    saved_floor = saved_settings.get("rig", {}).get("floor", {})
    # ignore unused floor keys from the earlier pilot
    saved_floor.pop("texture", None)
    saved_floor.pop("texture_repeat_mm", None)
    return saved_settings == settings and saved.get("part") == part and all(
        (folder / name).is_file() and (folder / name).stat().st_size > 0 for name in filenames
    )


def main():
    request = Path(os.environ["SPECTRASTUD_RENDER_REQUEST"])
    config = json.loads(request.read_text(encoding="utf-8"))
    output = Path(config["output_directory"])
    output.mkdir(parents=True, exist_ok=True)
    importer = register_importer(config["import_ldraw_zip"], request.parent) if config["import_ldraw_zip"] else None

    # include the centered shot and give each extra position its own filename
    offsets = {0.0: ""}
    for offset in config["belt_offsets_mm"]:
        if offset:
            direction = "left" if offset < 0 else "right"
            distance = str(abs(offset)).removesuffix(".0")
            offsets[offset] = f"_{direction}_{distance}mm"

    scene, camera, rig = setup_scene(config)
    studio = set(scene.objects)
    settings = {
        "ldraw_archive_sha256": config["ldraw_archive_sha256"],
        "blender_version": bpy.app.version_string,
        "ldraw_importer": "ImportLDraw" if importer else "plain LDraw meshes",
        "importldraw_version": ".".join(map(str, importer)) if importer else None,
        "stud_logos": True,
        "rig": rig,
        "poses": [view for view, _, _ in POSES],
        "belt_offsets_mm": list(offsets),
    }

    # Open the archive once so a larger parts list can use the same Blender session
    with ZipFile(config["ldraw_archive"]) as archive:
        library = LDrawArchive(archive)
        for part in config["parts"]:
            part_id = quote(part["bricklink_id"], safe="")
            folder = output / f"bricklink-{part_id}"
            names = [f"{part_id}_{view}{suffix}.png" for view, _, _ in POSES for suffix in offsets.values()]
            if folder.exists():
                if already_rendered(folder, settings, part, names):
                    print(f"{part_id} already rendered", flush=True)
                    continue
                raise ValueError(f"{folder} already exists with different settings. Choose another output_directory.")

            if importer:
                roots, points = import_addon_part(scene, config["ldraw_archive"], part, request.parent)
            else:
                roots, points = import_plain_part(scene, library, part)
            dimensions = ((points.max(axis=0) - points.min(axis=0)) * 1000).tolist()
            shots = plan_shots(scene, camera, points, part_id, offsets, rig["frame_margin"])

            # Publish the part's folder only after its images and metadata are complete
            with TemporaryDirectory(prefix=f".bricklink-{part_id}-", dir=output) as directory:
                temporary = Path(directory) / "images"
                temporary.mkdir()
                for photo, transform in shots:
                    for obj, original in roots:
                        obj.matrix_world = transform @ original
                    bpy.context.view_layer.update()
                    image = temporary / photo["image"]
                    print(f"Rendering {image.name}", flush=True)
                    if "FINISHED" not in bpy.ops.render.render():
                        raise RuntimeError(f"Blender did not finish rendering {image.name}.")
                    # Save the result directly so Blender treats braces in folder names as literal text
                    bpy.data.images["Render Result"].save_render(str(image), scene=scene)
                    if not image.is_file():
                        raise RuntimeError(f"Blender did not save {image.name}.")

                metadata = {
                    "part": part, "settings": settings, "dimensions_mm": dimensions,
                    "photos": [photo for photo, _ in shots],
                }
                (temporary / "part.json").write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
                temporary.rename(folder)

            # remove the part and free its mesh before loading the next one
            for obj in set(scene.objects) - studio:
                mesh = obj.data if not importer and obj.type == "MESH" else None
                bpy.data.objects.remove(obj, do_unlink=True)
                if mesh and mesh.users == 0:
                    bpy.data.meshes.remove(mesh)


if __name__ == "__main__":
    main()
