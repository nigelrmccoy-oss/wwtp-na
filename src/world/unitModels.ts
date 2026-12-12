import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { GisUnitSnap } from './gisLayout';
import { buildWwtpUnits } from '../models/procedural/wwtp_units';

let gltfLoader: GLTFLoader | null = null;
let gltfPromise: Promise<THREE.Group> | null = null;
let proceduralScene: THREE.Group | null = null;

export async function addUnitModels(
  parent: THREE.Object3D,
  snaps: GisUnitSnap[],
  opts?: { url?: string }
): Promise<THREE.Object3D[]> {
  const placedObjects: THREE.Object3D[] = [];

  // Initialize GLTF loader if not already done
  if (!gltfLoader) {
    gltfLoader = new GLTFLoader();
  }

  // Load the GLB file once and cache the promise (for models that still use GLB)
  if (!gltfPromise) {
    const modelUrl = opts?.url || '/models/wwtp_units.glb';
    gltfPromise = gltfLoader.loadAsync(modelUrl)
      .then((gltf: { scene: THREE.Group }) => {
        if (!gltf.scene) {
          console.error('GLB file has no scene');
          return new THREE.Group();
        }
        return gltf.scene;
      })
      .catch((error: unknown) => {
        console.error('Failed to load GLB:', error);
        return new THREE.Group();
      });
  }

  // Build procedural models once and cache the scene
  if (!proceduralScene) {
    proceduralScene = buildWwtpUnits();
  }

  try {
    const gltfScene = await gltfPromise;
    const sceneToUse = proceduralScene || gltfScene;

    for (const snap of snaps) {
      let modelNode: THREE.Object3D | null = null;

      // Skip if count > 1 (circular units are already laid out in the scene)
      if (snap.count && snap.count > 1) {
        continue;
      }

      // Map snap.kind to model node names
      switch (snap.kind) {
        case 'cyl':
          if (snap.label?.includes('primary')) {
            modelNode = sceneToUse.getObjectByName('primary_clarifier')?.clone() || null;
          } else if (snap.label?.includes('digest')) {
            modelNode = sceneToUse.getObjectByName('digester')?.clone() || null;
          } else {
            modelNode = sceneToUse.getObjectByName('secondary_clarifier')?.clone() || null;
          }
          if (modelNode && snap.radiusM) {
            modelNode.scale.set(snap.radiusM, snap.radiusM, snap.radiusM);
          }
          break;

        case 'basin':
          modelNode = sceneToUse.getObjectByName('aeration_tank')?.clone() || null;
          if (modelNode && snap.widthM && snap.depthM) {
            modelNode.scale.set(snap.widthM, 1, snap.depthM);
          }
          break;

        case 'ditch':
          modelNode = sceneToUse.getObjectByName('oxidation_ditch')?.clone() || null;
          break;

        case 'uv':
        case 'chlorine':
          modelNode = sceneToUse.getObjectByName('uv_channel')?.clone() || null;
          break;

        case 'rect':
          if (snap.building) {
            if (snap.label?.includes('blower')) {
              modelNode = sceneToUse.getObjectByName('blower_building')?.clone() || null;
            } else if (snap.label?.includes('head')) {
              modelNode = sceneToUse.getObjectByName('headworks')?.clone() || null;
            } else if (snap.label?.includes('sludge') || snap.label?.includes('dewater')) {
              modelNode = sceneToUse.getObjectByName('sludge_building')?.clone() || null;
            } else {
              modelNode = sceneToUse.getObjectByName('admin_building')?.clone() || null;
            }
            if (modelNode && snap.widthM && snap.depthM && snap.buildingHeightM) {
              modelNode.scale.set(snap.widthM, snap.buildingHeightM, snap.depthM);
            }
          }
          break;
      }

      // Place the model if found
      if (modelNode) {
        modelNode.position.set(snap.x || 0, 0, snap.z || 0);
        if (snap.yaw) {
          modelNode.rotation.y = snap.yaw;
        }
        modelNode.userData.unitId = snap.id;
        modelNode.userData.estimated = snap.estimated;
        parent.add(modelNode);
        placedObjects.push(modelNode);
      }
    }

    return placedObjects;
  } catch (error) {
    console.error('Error placing unit models:', error);
    return [];
  }
}
