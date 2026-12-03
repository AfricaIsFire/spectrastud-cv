# load a part from the ldraw archive

import importlib.util
import math
import posixpath
import sys
from pathlib import PurePosixPath
from zipfile import ZipFile


STUD_LOGOS = {
    "p/stud.dat": "p/stud-logo4.dat",
    "p/studa.dat": "p/stud-logo4.dat",
    "p/stud2.dat": "p/stud2-logo4.dat",
    "p/stud2a.dat": "p/stud2-logo4.dat",
}


class LDrawArchive:
    def __init__(self, archive):
        self.archive = archive
        # index the ZIP once and keep its original filenames
        members = {name.replace("\\", "/").lower(): name for name in archive.namelist()}
        self.prefix = "ldraw/" if "ldraw/ldconfig.ldr" in members else ""
        self.members = {
            key[len(self.prefix):]: member for key, member in members.items()
            if key.startswith(self.prefix)
        }

    def records(self, member):
        for line in self.archive.read(self.members[member]).decode("utf-8-sig").splitlines():
            if line.strip():
                yield line.split(maxsplit=14)

    def branded_stud(self, member):
        # use the full 3d logo even for fast-draw studs
        logo = STUD_LOGOS.get(member.replace("p/8/", "p/", 1))
        if logo is None:
            return member
        if logo not in self.members:
            raise FileNotFoundError(f"{logo} is missing. Download the current LDraw complete.zip.")
        return logo

    def reference(self, member, fields):
        if len(fields) != 15:
            raise ValueError(f"Invalid reference in {member}.")
        reference = fields[14].replace("\\", "/").strip().lower()
        # check the current folder before the shared part and primitive folders
        for folder in (posixpath.dirname(member), "parts", "p", "models"):
            candidate = posixpath.normpath(f"{folder}/{reference}")
            if candidate in self.members:
                return candidate
        raise ValueError(f"{member} references missing file {reference}.")

    def color(self, color_id):
        for fields in self.records("ldconfig.ldr"):
            if fields[:2] == ["0", "!COLOUR"] and fields[3:6] == ["CODE", str(color_id), "VALUE"]:
                return fields[6]
        raise ValueError(f"LDraw color {color_id} is missing from LDConfig.ldr.")


def import_plain_part(scene, library, part):
    import bpy
    import numpy as np
    from mathutils import Matrix, Vector

    member = part["ldraw_member"].replace("\\", "/").lower()[len(library.prefix):]
    color_id = part["ldraw_color_id"]
    vertices = []
    point_index = {}
    faces = []
    active = set()

    def add_geometry(model, transform, inverted):
        model = library.branded_stud(model)
        if model in active:
            raise ValueError(f"Circular LDraw reference to {model}.")
        active.add(model)
        clockwise = False
        invert_next = False
        mirrored = transform.to_3x3().determinant() < 0
        for fields in library.records(model):
            line_type = fields[0]
            if line_type == "0":
                if fields[1:2] in (["!TEXMAP"], ["!:"]):
                    raise ValueError(f"{model} uses textures. Set import_ldraw_zip to render this part.")
                if fields[1:2] == ["BFC"]:
                    if "CCW" in fields[2:]:
                        clockwise = False
                    if "CW" in fields[2:]:
                        clockwise = True
                    if "INVERTNEXT" in fields[2:]:
                        invert_next = True
                continue
            # skip the guide lines since only triangles and quads make faces
            if line_type not in {"1", "3", "4"}:
                continue
            if fields[1] not in {"16", str(color_id)}:
                raise ValueError(f"{model} uses multiple colors. Set import_ldraw_zip to render this part.")

            # Follow each subpart's transform and winding before adding its faces to the mesh
            if line_type == "1":
                child = library.reference(model, fields)
                x, y, z, a, b, c, d, e, f, g, h, i = map(float, fields[2:14])
                matrix = Matrix(((a, b, c, x), (d, e, f, y), (g, h, i, z), (0, 0, 0, 1)))
                add_geometry(child, transform @ matrix, inverted ^ invert_next)
                invert_next = False
                continue

            face = []
            for start in range(2, len(fields), 3):
                x, y, z = transform @ Vector(tuple(map(float, fields[start:start + 3])))
                # Convert each 0.4 mm LDraw unit to meters and map downward Y to Blender's negative Z
                point = tuple(round(axis * 0.0004, 8) for axis in (x, z, -y))
                if point not in point_index:
                    point_index[point] = len(vertices)
                    vertices.append(point)
                face.append(point_index[point])
            if len(set(face)) == len(face):
                if clockwise ^ mirrored ^ inverted:
                    face.reverse()
                faces.append(face)
        active.remove(model)

    add_geometry(member, Matrix.Identity(4), False)
    if not faces:
        raise ValueError(f"{member} contains no solid geometry.")

    # build one mesh for the whole part
    name = part["bricklink_id"]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces, shade_flat=False)
    mesh.validate()
    mesh.update()
    mesh.set_sharp_from_angle(angle=math.radians(40))
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)

    # reuse the color material across parts
    material_name = f"LDraw plastic {color_id}"
    material = bpy.data.materials.get(material_name)
    if material is None:
        # Convert the LDraw palette from sRGB to the linear color Blender expects for materials
        rgb = bytes.fromhex(library.color(color_id).lstrip("#"))
        srgb = [channel / 255 for channel in rgb]
        linear = [value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4 for value in srgb]
        material = bpy.data.materials.new(material_name)
        if material.node_tree is None:
            material.use_nodes = True
        surface = material.node_tree.nodes.get("Principled BSDF")
        surface.inputs["Base Color"].default_value = (*linear, 1.0)
        surface.inputs["Roughness"].default_value = 0.24
    mesh.materials.append(material)

    # round off the molded edges slightly
    bevel = obj.modifiers.new("Molded edges", "BEVEL")
    bevel.width = 0.00012
    bevel.segments = 3
    bevel.limit_method = "ANGLE"
    bevel.angle_limit = math.radians(40)
    bevel.harden_normals = True
    return [(obj, Matrix.Identity(4))], np.asarray(vertices)


def register_importer(archive_path, work):
    # Load the optional add-on from the temporary folder so Blender's installed add-ons are unaffected
    addon = work / "addon"
    with ZipFile(archive_path) as source:
        source.extractall(addon)
    packages = [
        path.parent for path in addon.rglob("importldraw.py")
        if (path.parent / "__init__.py").is_file() and (path.parent / "loadldraw").is_dir()
    ]
    if len(packages) != 1:
        raise ValueError("Set import_ldraw_zip to the ImportLDraw 1.3.0 ZIP.")

    spec = importlib.util.spec_from_file_location(
        "io_scene_importldraw", packages[0] / "__init__.py",
        submodule_search_locations=[str(packages[0])],
    )
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    version = tuple(module.bl_info["version"])
    if version != (1, 3, 0):
        raise ValueError("Use ImportLDraw 1.3.0 for this pipeline.")
    module.register()
    return version


def import_addon_part(scene, archive_path, part, work):
    import bpy
    import numpy as np

    # A one-part LDraw file tells ImportLDraw the body color and keeps the part's printed details
    filename = PurePosixPath(part["ldraw_member"]).name
    model = work / "single_piece.ldr"
    model.write_text(
        f"0 SpectraStud single piece\n1 {part['ldraw_color_id']} 0 0 0 1 0 0 0 1 0 0 0 1 {filename}\n",
        encoding="utf-8", newline="\r\n",
    )
    before = set(scene.objects)
    result = bpy.ops.import_scene.importldraw(
        filepath=str(model), ldrawPath=archive_path, realScale=1.0,
        look="normal", colourScheme="ldraw", addGaps=False,
        addEnvironment=False, transparentBackground=False, positionCamera=False,
        positionOnGround=False, animateSteps=False, importCameras=False,
        instanceStuds=False, useLogoStuds=True, useTextures=True, useUnofficialParts=False,
    )
    if "FINISHED" not in result:
        raise RuntimeError(f"ImportLDraw could not import {filename}.")

    # Move each imported group by its root and use its visible mesh for framing
    bpy.context.view_layer.update()
    imported = set(scene.objects) - before
    roots = [(obj, obj.matrix_world.copy()) for obj in imported if obj.parent not in imported]
    graph = bpy.context.evaluated_depsgraph_get()
    vertices = []
    for obj in imported:
        if obj.type != "MESH" or obj.hide_render:
            continue
        evaluated = obj.evaluated_get(graph)
        mesh = evaluated.to_mesh()
        try:
            points = np.empty((len(mesh.vertices), 3), dtype=np.float32)
            mesh.vertices.foreach_get("co", points.ravel())
            transform = np.asarray(evaluated.matrix_world)
            if points.size:
                vertices.append(points @ transform[:3, :3].T + transform[:3, 3])
        finally:
            evaluated.to_mesh_clear()
    if not vertices:
        raise RuntimeError(f"ImportLDraw did not produce visible geometry for {filename}.")
    return roots, np.concatenate(vertices)
