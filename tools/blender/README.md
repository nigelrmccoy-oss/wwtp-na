# Blender Tools for Wastewater Treatment Plant Models

This directory contains Blender scripts for generating 3D models used in the wastewater treatment plant simulation game.

## Setup

Before running any generator scripts, ensure you have the following in your Python code:

```python
import bpy
import sys
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit as L
```

The `kit.py` module is automatically copied from `/mnt/240G/ai/coder/shared-blender/swo-pipelines/tools/blender/swo_lib.py` before your edit is checked.

## Available Generators

### Basic Structures

1. **build_plant.py**
   ```bash
   blender -b -P tools/blender/build_plant.py -- --out public/models/plant.glb --preview public/models/previews/plant.png
   ```

2. **build_tanks.py**
   ```bash
   blender -b -P tools/blender/build_tanks.py -- --out public/models/tanks.glb --preview public/models/previews/tanks.png
   ```

### Equipment

3. **build_pumps.py**
   ```bash
   blender -b -P tools/blender/build_pumps.py -- --out public/models/pumps.glb --preview public/models/previews/pumps.png
   ```

4. **build_aerators.py**
   ```bash
   blender -b -P tools/blender/build_aerators.py -- --out public/models/aerators.glb --preview public/models/previews/aerators.png
   ```

## Model Specifications

- All models use Blender units where 1 unit = 1 meter
- Z-up coordinate system in Blender, exports as glTF binary with Y-up
- Origins placed at ground level in the center of each site
- Models are generic and unbranded (no logos or trademarks)
- Triangle budgets must be respected for browser performance
- All dimensions are based on public sources or marked as ESTIMATE

## Notes

- The `kit.py` module provides common utilities for model generation
- All generators should output to the `public/models/` directory
- Preview images should be saved to `public/models/previews/`
- Triangle counts are printed during generation for optimization tracking
