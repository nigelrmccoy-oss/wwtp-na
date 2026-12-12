#!/usr/bin/env python3
"""Build WWTP process units as named nodes and export GLB + preview."""
import math
import sys
from typing import List, Tuple

import bpy
from mathutils import Vector

# Import the kit module
import sys
import os
sys.path.append(os.path.dirname(os.path.abspath(__file__)))
import kit as L

def build_headworks():
    """Build headworks building with screening channels and grit tank."""
    # Main building: 30 × 15 × 8 m
    L.box("headworks_building", (30, 15, 8), (0, 0, 4), "steel_grey")
    # Screening channels (simplified)
    L.box("headworks_screening", (25, 5, 2), (0, -6, 1), "steel_grey")
    # Grit tank (vortex): 8 × 8 × 4 m
    L.cyl("headworks_grit_tank", r=4, h=4, loc=(10, -6, 2), mat_name="concrete")
    # Add a vortex cone inside
    L.cyl("headworks_grit_cone", r=3, h=1, loc=(10, -6, 3.5), mat_name="concrete")

def build_primary_clarifier():
    """Build primary clarifier with rotating bridge and scraper."""
    # Clarifier tank: 30 m diameter × 4 m side water depth
    L.cyl("primary_clarifier_tank", r=15, h=5, loc=(0, 0, 2.5), mat_name="concrete")
    # Centre column: 2 m diameter × 6 m
    L.cyl("primary_clarifier_column", r=1, h=6, loc=(0, 0, 3), mat_name="steel_grey")
    # Rotating bridge: 28 m diameter × 1 m wide
    L.cyl("primary_clarifier_bridge", r=14, h=0.5, loc=(0, 0, 5.5), mat_name="steel_grey")
    # Scraper arm (simplified as a box)
    L.box("primary_clarifier_scraper", (28, 0.5, 0.2), (0, 0, 5.5), "steel_grey")
    # Launder weir trough at the rim
    L.cyl("primary_clarifier_launder", r=0.5, h=0.3, loc=(0, 0, 5.3), mat_name="concrete")
    # Water surface plane
    L.box("primary_clarifier_water", (30, 30, 0.1), (0, 0, 5.4), "water")

def build_aeration_tank():
    """Build aeration tank with 4 passes, walkways, and air headers."""
    # Tank: 80 × 30 × 5 m (4 passes of 20 × 30)
    L.box("aeration_tank", (80, 30, 5), (0, 0, 2.5), "concrete")
    # Walkways along the top (4 passes)
    for i in range(4):
        L.box(f"aeration_walkway_{i}", (20, 1, 0.5), (-38 + i*20, 0, 5.25), "steel_grey")
    # Handrails
    for i in range(4):
        L.cyl(f"aeration_handrail_{i}", r=0.05, h=0.5, loc=(-38 + i*20, 15.5, 5.5), mat_name="steel_grey")
        L.cyl(f"aeration_handrail_{i}_2", r=0.05, h=0.5, loc=(-38 + i*20, -15.5, 5.5), mat_name="steel_grey")
    # Air header pipes
    for i in range(4):
        L.cyl(f"aeration_pipe_{i}", r=0.2, h=30, loc=(-38 + i*20, 0, 5.5), mat_name="pipe_grey")
    # Water surface with churned material
    L.box("aeration_water", (80, 30, 0.1), (0, 0, 5.4), "water")

def build_secondary_clarifier():
    """Build secondary clarifier with peripheral feed skirt."""
    # Clarifier tank: 40 m diameter × 5 m side water depth
    L.cyl("secondary_clarifier_tank", r=20, h=6, loc=(0, 0, 3), mat_name="concrete")
    # Centre column
    L.cyl("secondary_clarifier_column", r=1, h=7, loc=(0, 0, 3.5), mat_name="steel_grey")
    # Rotating bridge
    L.cyl("secondary_clarifier_bridge", r=19, h=0.5, loc=(0, 0, 6.5), mat_name="steel_grey")
    # Scraper arm
    L.box("secondary_clarifier_scraper", (38, 0.5, 0.2), (0, 0, 6.5), "steel_grey")
    # Launder weir trough
    L.cyl("secondary_clarifier_launder", r=0.5, h=0.3, loc=(0, 0, 6.3), mat_name="concrete")
    # Peripheral feed skirt (simplified as a ring)
    L.cyl("secondary_clarifier_skirt", r=19.5, h=0.5, loc=(0, 0, 3.25), mat_name="steel_grey")
    # Water surface
    L.box("secondary_clarifier_water", (40, 40, 0.1), (0, 0, 6.4), "water")

def build_blower_building():
    """Build blower building with intake silencers and air pipes."""
    # Building: 25 × 15 × 9 m
    L.box("blower_building", (25, 15, 9), (0, 0, 4.5), "steel_grey")
    # Intake silencers (simplified as boxes)
    L.box("blower_intake_1", (3, 3, 2), (-12, 7, 8), "steel_grey")
    L.box("blower_intake_2", (3, 3, 2), (-12, -7, 8), "steel_grey")
    # Big air pipes exiting the building
    L.cyl("blower_pipe_1", r=0.5, h=10, loc=(-12, 7, 8.5), mat_name="pipe_grey")
    L.cyl("blower_pipe_2", r=0.5, h=10, loc=(-12, -7, 8.5), mat_name="pipe_grey")

def build_digester():
    """Build anaerobic digester with gas holder and flare."""
    # Digester tank: 25 m diameter × 12 m
    L.cyl("digester_tank", r=12.5, h=12, loc=(0, 0, 6), mat_name="steel_grey")
    # Floating gas cover (domed)
    L.cyl("digester_cover", r=12, h=2, loc=(0, 0, 12), mat_name="steel_grey")
    # Gas holder (simplified as a cylinder on top)
    L.cyl("digester_gas_holder", r=3, h=8, loc=(0, 0, 15), mat_name="steel_grey")
    # Waste gas flare
    L.cyl("digester_flare", r=0.5, h=5, loc=(15, 0, 15), mat_name="steel_grey")
    # Flare stack
    L.cyl("digester_flare_stack", r=0.3, h=10, loc=(15, 0, 20), mat_name="steel_grey")

def build_uv_channel():
    """Build UV channel with lamp racks."""
    # Channel: 10 × 3 × 2 m
    L.box("uv_channel", (10, 3, 2), (0, 0, 1), "concrete")
    # Covered roof
    L.box("uv_roof", (10, 3, 0.2), (0, 0, 2.1), "steel_grey")
    # Lamp racks (simplified)
    L.box("uv_lamp_rack_1", (9, 0.2, 0.2), (0, 1.4, 2), "steel_grey")
    L.box("uv_lamp_rack_2", (9, 0.2, 0.2), (0, -1.4, 2), "steel_grey")

def build_tertiary_filters():
    """Build tertiary filters building."""
    # Building: 20 × 10 × 6 m
    L.box("tertiary_filters", (20, 10, 6), (0, 0, 3), "steel_grey")

def build_oxidation_ditch():
    """Build oxidation ditch with brush aerators."""
    # Racetrack channel: 120 × 40 m
    L.box("oxidation_ditch", (120, 40, 2), (0, 0, 1), "concrete")
    # Brush aerators (simplified as cylinders)
    for i in range(4):
        L.cyl(f"oxidation_aerator_{i}", r=1, h=3, loc=(-58 + i*30, 18, 2.5), mat_name="steel_grey")

def build_sludge_building():
    """Build sludge handling building."""
    # Building: 15 × 10 × 5 m
    L.box("sludge_building", (15, 10, 5), (0, 0, 2.5), "steel_grey")

def build_admin_building():
    """Build admin building."""
    # Building: 20 × 15 × 6 m
    L.box("admin_building", (20, 15, 6), (0, 0, 3), "steel_grey")

def main():
    """Build all WWTP units and export."""
    L.reset_scene()

    # Build each unit at different positions to avoid overlap
    build_headworks()
    bpy.context.scene.cursor.location = (0, -40, 0)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    build_primary_clarifier()

    bpy.context.scene.cursor.location = (0, -90, 0)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    build_aeration_tank()

    bpy.context.scene.cursor.location = (0, -140, 0)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    build_secondary_clarifier()

    bpy.context.scene.cursor.location = (0, -190, 0)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    build_blower_building()

    bpy.context.scene.cursor.location = (0, -240, 0)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    build_digester()

    bpy.context.scene.cursor.location = (0, -290, 0)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    build_uv_channel()

    bpy.context.scene.cursor.location = (0, -340, 0)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    build_tertiary_filters()

    bpy.context.scene.cursor.location = (0, -390, 0)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    build_oxidation_ditch()

    bpy.context.scene.cursor.location = (0, -440, 0)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    build_sludge_building()

    bpy.context.scene.cursor.location = (0, -490, 0)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    build_admin_building()

    # Merge meshes by material to reduce draw calls
    L.join_by_material("Collection")

    # Print triangle count
    tri_count = L.tri_count()
    print(f"Total triangles: {tri_count}")

    # Parse arguments and export
    args = L.parse_args()
    out = args.out
    preview = args.preview

    # Export GLB
    L.export_glb(out)

    # Render preview if requested
    if preview:
        L.render_preview(preview)

if __name__ == "__main__":
    main()
