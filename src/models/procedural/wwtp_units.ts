import * as THREE from 'three';

// Shared materials
const concreteMaterial = new THREE.MeshStandardMaterial({
  color: 0x888888,
  roughness: 0.7,
  metalness: 0.1,
});

const steelMaterial = new THREE.MeshStandardMaterial({
  color: 0xaaaaaa,
  roughness: 0.3,
  metalness: 0.8,
});

const brickMaterial = new THREE.MeshStandardMaterial({
  color: 0xc67c4e,
  roughness: 0.6,
  metalness: 0.0,
});

const waterMaterial = new THREE.MeshStandardMaterial({
  color: 0x4a90e2,
  roughness: 0.2,
  metalness: 0.1,
  transparent: true,
  opacity: 0.8,
});

// Removed glassMaterial as it is not used

export const WWTP_UNITS_NODES = [
  'headworks',
  'primary_clarifier',
  'aeration_tank',
] as const;

export function buildWwtpUnits(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'wwtp_units';

  // Headworks building
  const headworks = createHeadworks();
  root.add(headworks);

  // Primary clarifier
  const primaryClarifier = createPrimaryClarifier();
  root.add(primaryClarifier);

  // Aeration tank
  const aerationTank = createAerationTank();
  root.add(aerationTank);

  return root;
}

function createHeadworks(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'headworks';

  // Main building (30 × 15 × 8 m)
  const building = new THREE.Mesh(
    new THREE.BoxGeometry(30, 8, 15),
    brickMaterial
  );
  building.position.y = 4; // Half height
  group.add(building);

  // Roof
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(30.2, 0.5, 15.2),
    concreteMaterial
  );
  roof.position.y = 8.25;
  group.add(roof);

  // Screening channels (simplified)
  const channel = new THREE.Mesh(
    new THREE.BoxGeometry(28, 0.5, 2),
    concreteMaterial
  );
  channel.position.y = 0.25;
  channel.position.z = -6.5;
  group.add(channel);

  // Grit tank (vortex)
  const gritTank = new THREE.Mesh(
    new THREE.CylinderGeometry(4, 4, 3, 16),
    concreteMaterial
  );
  gritTank.position.x = 14;
  gritTank.position.y = 1.5;
  gritTank.rotation.x = Math.PI / 2;
  group.add(gritTank);

  return group;
}

function createPrimaryClarifier(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'primary_clarifier';

  // Circular wall (30 m diameter, 5 m height)
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(15, 15, 5, 32),
    concreteMaterial
  );
  wall.position.y = 2.5;
  group.add(wall);

  // Water surface
  const waterSurface = new THREE.Mesh(
    new THREE.CircleGeometry(14.9, 32),
    waterMaterial
  );
  waterSurface.position.y = 4;
  waterSurface.rotation.x = Math.PI / 2;
  group.add(waterSurface);

  // Centre column
  const column = new THREE.Mesh(
    new THREE.CylinderGeometry(0.5, 0.5, 4, 8),
    steelMaterial
  );
  column.position.y = 2;
  group.add(column);

  // Rotating bridge (simplified)
  const bridge = new THREE.Mesh(
    new THREE.BoxGeometry(28, 0.5, 2, 16),
    steelMaterial
  );
  bridge.position.y = 4.1;
  bridge.rotation.z = Math.PI / 4;
  group.add(bridge);

  // Launder weir trough
  const launder = new THREE.Mesh(
    new THREE.TorusGeometry(14.9, 0.3, 16, 16),
    concreteMaterial
  );
  launder.position.y = 4.15;
  launder.rotation.x = Math.PI / 2;
  group.add(launder);

  return group;
}

function createAerationTank(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'aeration_tank';

  // Tank base (80 × 30 × 4 m)
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(80, 4, 30),
    concreteMaterial
  );
  base.position.y = 2;
  group.add(base);

  // Water surface
  const waterSurface = new THREE.Mesh(
    new THREE.BoxGeometry(79.8, 0.2, 29.8),
    waterMaterial
  );
  waterSurface.position.y = 4.1;
  group.add(waterSurface);

  // Walkways (4 passes)
  for (let i = 0; i < 4; i++) {
    const walkway = new THREE.Mesh(
      new THREE.BoxGeometry(18, 0.5, 1, 16),
      concreteMaterial
    );
    walkway.position.x = -38 + i * 40;
    walkway.position.y = 4.25;
    walkway.position.z = 14;
    group.add(walkway);
  }

  // Handrails
  for (let i = 0; i < 4; i++) {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(18, 0.2, 0.2, 16),
      steelMaterial
    );
    rail.position.x = -38 + i * 40;
    rail.position.y = 4.5;
    rail.position.z = 14.6;
    group.add(rail);
  }

  // Blower air header pipes
  for (let i = 0; i < 4; i++) {
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.2, 80, 8),
      steelMaterial
    );
    pipe.position.x = -38 + i * 40;
    pipe.position.y = 6;
    pipe.position.z = 0;
    pipe.rotation.z = Math.PI / 2;
    group.add(pipe);
  }

  return group;
}
