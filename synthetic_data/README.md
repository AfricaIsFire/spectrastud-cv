# Synthetic Data

The pilot renders five LEGO parts upright, on their side, and upside down under the same overhead camera.
The raised LEGO lettering on standard studs uses J.C. Tchang's LDraw geometry under CC BY 4.0. [LDraw stud logo](https://library.ldraw.org/parts/22269)

## Run the pilot

1. Install Python 3.11 or newer and [Blender](https://www.blender.org/download/).
2. Put `complete.zip` in `synthetic_data/inputs/` and keep it zipped. Git ignores this folder. [LDraw parts library](https://library.ldraw.org/updates)
3. Run the script from the repository root.

```powershell
python synthetic_data/render_lego.py
```

Images and `part.json` are saved under `synthetic_data/output/pilot/`, one folder per BrickLink ID.

## Settings

Edit [pipeline_config.json](pipeline_config.json). Relative paths start in `synthetic_data/`.

| Setting | Example | What it means |
| --- | --- | --- |
| `action` | `"render"` | Creates images. Use `"check_models"` to check the LDraw files with Python alone. |
| `blender_executable` | `null` | Finds Blender automatically. Set a full path to Blender to use a specific install. |
| `ldraw_archive` | `"inputs/complete.zip"` | Uses the ZIP inside `synthetic_data/inputs/`. With `null`, the script checks `inputs/` first and Downloads next. |
| `import_ldraw_zip` | `"inputs/ImportLDraw-1.3.0.zip"` | Loads ImportLDraw for printed or multicolored parts. With `null`, the script looks for the ZIP in `inputs/` and Downloads, then falls back to the built-in reader. |
| `parts_csv` | `"pilot_parts.csv"` | Renders the parts listed in [pilot_parts.csv](pilot_parts.csv). Each row has a BrickLink ID, LDraw filename, and part name. |
| `output_directory` | `"output/pilot"` | Saves images and `part.json` files under `synthetic_data/output/pilot/`. Use a new folder when changing render settings. |
| `camera_height_mm` | `125.0` | Places the camera 125 mm above the belt. `frame_width_mm` sets the image scale. |
| `frame_width_mm` | `80.0` | Shows an 80 mm wide area. At 512 pixels, that is 6.4 pixels per millimeter. |
| `belt_offsets_mm` | `[-10, 10]` | Adds shots 10 mm left and 10 mm right of center. Use `[]` for centered shots only. |
| `rig` | `512` for `resolution_px` | Groups the image quality, lighting, and belt settings below. |

### Rig settings

| Setting | Example | What it means |
| --- | --- | --- |
| `resolution_px` | `512` | Makes a 512 × 512 pixel image. |
| `cycles_samples` | `32` | Allows up to 32 Cycles samples per pixel. `64` can reduce noise but take longer to render. |
| `frame_margin` | `0.04` | Requires 4% clear space at every image edge. The script rejects a shot if the part crosses that margin. |
| `exposure_ev` | `-2.0` | Sets exposure two stops below `0.0`. Changing it to `-1.0` raises exposure by one stop. |
| `light_target_mm` | `[0, 0, 12]` | Aims both lights at a point 12 mm above the center of the belt. |
| `ambient_strength` | `0.2` | Sets the background light to 20% of its strength at `1.0`. `0.0` turns off the background light. |
| `floor` | `0.72` for `roughness` | Groups the belt color and roughness. |
| `floor.rgb_linear` | `[0.3, 0.3, 0.3]` | Sets the linear red, green, and blue values. Equal values make gray. `[0.15, 0.15, 0.15]` makes it darker. |
| `floor.roughness` | `0.72` | Gives the belt a matte finish. `0.2` makes reflections sharper. |
| `lights` | 2 lights | The default list contains `Key` and `Fill`. |
| `lights[].name` | `"Key"` | Labels the light in Blender. |
| `lights[].position_mm` | `[-90, -70, 140]` | Places the light 90 mm left, 70 mm toward the bottom of the frame, and 140 mm above the belt. |
| `lights[].watts` | `5.0` | Sets the light's power to 5 watts. Higher values make the light brighter. |
| `lights[].size_mm` | `120` | Sets the light's width to 120 mm. Larger lights give softer shadows. |

Blender references for [Cycles sampling](https://docs.blender.org/manual/en/5.3/render/cycles/render_settings/sampling.html) and [exposure](https://docs.blender.org/manual/en/dev/render/color_management/displays_views.html).
