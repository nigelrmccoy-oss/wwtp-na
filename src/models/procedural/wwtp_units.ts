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

const churnedWaterMaterial = new THREE.MeshStandardMaterial({
  color: 0x5a9ce6,
  roughness: 0.3,
  metalness: 0.05,
  transparent: true,
  opacity: 0.7,
});

const glassMaterial = new THREE.MeshStandardMaterial({
  color: 0x88aadd,
  roughness: 0.1,
  metalness: 0.3,
  transparent: true,
  opacity: 0.6,
});

// Removed glassMaterial as it is not used

export const WWTP_UNITS_NODES = [
  'headworks',
  'primary_clarifier',
  'aeration_tank',
  'secondary_clarifier',
  'blower_building',
  'digester',
  'uv_channel',
  'tertiary_filters',
  'oxidation_ditch',
  'sludge_building',
  'admin_building',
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

  // Secondary clarifier
  const secondaryClarifier = createSecondaryClarifier();
  root.add(secondaryClarifier);

  // Blower building
  const blowerBuilding = createBlowerBuilding();
  root.add(blowerBuilding);

  // Digester
  const digester = createDigester();
  root.add(digester);

  // UV channel
  const uvChannel = createUVChannel();
  root.add(uvChannel);

  // Tertiary filters
  const tertiaryFilters = createTertiaryFilters();
  root.add(tertiaryFilters);

  // Oxidation ditch
  const oxidationDitch = createOxidationDitch();
  root.add(oxidationDitch);

  // Sludge building
  const sludgeBuilding = createSludgeBuilding();
  root.add(sludgeBuilding);

  // Admin building
  const adminBuilding = createAdminBuilding();
  root.add(adminBuilding);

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

function createSecondaryClarifier(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'secondary_clarifier';

  // Circular wall (40 m diameter, 5 m height)
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(20, 20, 5, 32),
    concreteMaterial
  );
  wall.position.y = 2.5;
  group.add(wall);

  // Water surface
  const waterSurface = new THREE.Mesh(
    new THREE.CircleGeometry(19.9, 32),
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

  // Peripheral feed skirt (around the rim)
  const skirt = new THREE.Mesh(
    new THREE.TorusGeometry(19.5, 0.5, 16, 16),
    concreteMaterial
  );
  skirt.position.y = 4.25;
  skirt.rotation.x = Math.PI / 2;
  group.add(skirt);

  // Launder weir trough
  const launder = new THREE.Mesh(
    new THREE.TorusGeometry(19.9, 0.3, 16, 16),
    concreteMaterial
  );
  launder.position.y = 4.15;
  launder.rotation.x = Math.PI / 2;
  group.add(launder);

  return group;
}

function createBlowerBuilding(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'blower_building';

  // Main building (25 × 15 × 9 m)
  const building = new THREE.Mesh(
    new THREE.BoxGeometry(25, 9, 15),
    brickMaterial
  );
  building.position.y = 4.5;
  group.add(building);

  // Roof
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(25.2, 0.5, 15.2),
    concreteMaterial
  );
  roof.position.y = 9.25;
  group.add(roof);

  // Intake silencers (two on the side)
  for (let i = 0; i < 2; i++) {
    const silencer = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.5, 3, 16),
      steelMaterial
    );
    silencer.position.x = -10 + i * 20;
    silencer.position.y = 6;
    silencer.position.z = 7.5;
    group.add(silencer);
  }

  // Air pipes (two large pipes on top)
  for (let i = 0; i < 2; i++) {
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.8, 0.8, 22, 16),
      steelMaterial
    );
    pipe.position.x = -10 + i * 20;
    pipe.position.y = 9.5;
    pipe.position.z = 0;
    pipe.rotation.z = Math.PI / 2;
    group.add(pipe);
  }

  return group;
}

function createDigester(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'digester';

  // Cylindrical digester (25 m diameter × 12 m height)
  const digester = new THREE.Mesh(
    new THREE.CylinderGeometry(12.5, 12.5, 12, 32),
    concreteMaterial
  );
  digester.position.y = 6;
  group.add(digester);

  // Floating gas cover (domed)
  const cover = new THREE.Mesh(
    new THREE.SphereGeometry(12.5, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
    steelMaterial
  );
  cover.position.y = 12;
  group.add(cover);

  // Gas holder (smaller cylinder on top)
  const gasHolder = new THREE.Mesh(
    new THREE.CylinderGeometry(3, 3, 8, 16),
    steelMaterial
  );
  gasHolder.position.y = 16;
  group.add(gasHolder);

  // Waste gas flare (small cone)
  const flare = new THREE.Mesh(
    new THREE.ConeGeometry(1, 3, 16),
    steelMaterial
  );
  flare.position.y = 20;
  flare.rotation.x = Math.PI;
  group.add(flare);

  return group;
}

function createUVChannel(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'uv_channel';

  // Channel base (50 × 5 × 3 m)
  const channel = new THREE.Mesh(
    new THREE.BoxGeometry(50, 3, 5),
    concreteMaterial
  );
  channel.position.y = 1.5;
  group.add(channel);

  // Covered roof (50 × 5 × 0.5 m)
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(50, 0.5, 5),
    concreteMaterial
  );
  roof.position.y = 3.25;
  group.add(roof);

  // Lamp racks (along the center)
  const lampRackGeo = new THREE.BoxGeometry(0.3, 0.3, 4);
  for (let i = 0; i < 10; i++) {
    const rack = new THREE.Mesh(lampRackGeo, steelMaterial);
    rack.position.x = -23 + i * 5;
    rack.position.y = 2.5;
    rack.position.z = 0;
    group.add(rack);
  }

  // UV lamps (glass tubes)
  const lampGeo = new THREE.CylinderGeometry(0.1, 0.1, 4, 16);
  for (let i = 0; i < 10; i++) {
    const lamp = new THREE.Mesh(lampGeo, glassMaterial);
    lamp.position.x = -23 + i * 5;
    lamp.position.y = 2.5;
    lamp.position.z = 0;
    group.add(lamp);
  }

  return group;
}

function createTertiaryFilters(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'tertiary_filters';

  // Building (20 × 10 × 6 m)
  const building = new THREE.Mesh(
    new THREE.BoxGeometry(20, 6, 10),
    brickMaterial
  );
  building.position.y = 3;
  group.add(building);

  // Roof
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(20.2, 0.5, 10.2),
    concreteMaterial
  );
  roof.position.y = 6.25;
  group.add(roof);

  // Filter tanks (4 tanks inside)
  for (let i = 0; i < 4; i++) {
    const tank = new THREE.Mesh(
      new THREE.BoxGeometry(4, 5, 4),
      concreteMaterial
    );
    tank.position.x = -7.5 + i * 5;
    tank.position.y = 2.5;
    tank.position.z = 0;
    group.add(tank);
  }

  return group;
}

function createOxidationDitch(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'oxidation_ditch';

  // Racetrack channel (120 × 40 m)
  const outerRing = new THREE.Mesh(
    new THREE.RingGeometry(58, 60, 32),
    concreteMaterial
  );
  outerRing.position.y = 1;
  outerRing.rotation.x = Math.PI / 2;
  group.add(outerRing);

  // Water surface
  const waterSurface = new THREE.Mesh(
    new THREE.RingGeometry(57.9, 59.9, 32),
    churnedWaterMaterial
  );
  waterSurface.position.y = 2.1;
  waterSurface.rotation.x = Math.PI / 2;
  group.add(waterSurface);

  // Brush aerators (4 around the track)
  const aeratorGeo = new THREE.CylinderGeometry(1, 1, 3, 16);
  for (let i = 0; i < 4; i++) {
    const aerator = new THREE.Mesh(aeratorGeo, steelMaterial);
    aerator.position.x = Math.cos(i * Math.PI / 2) * 59;
    aerator.position.z = Math.sin(i * Math.PI / 2) * 59;
    aerator.position.y = 2.5;
    group.add(aerator);
  }

  return group;
}

function createSludgeBuilding(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'sludge_building';

  // Building (30 × 20 × 8 m)
  const building = new THREE.Mesh(
    new THREE.BoxGeometry(30, 8, 20),
    brickMaterial
  );
  building.position.y = 4;
  group.add(building);

  // Roof
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(30.2, 0.5, 20.2),
    concreteMaterial
  );
  roof.position.y = 8.25;
  group.add(roof);

  // Storage tanks (2 large tanks)
  for (let i = 0; i < 2; i++) {
    const tank = new THREE.Mesh(
      new THREE.CylinderGeometry(6, 6, 6, 32),
      concreteMaterial
    );
    tank.position.x = -12 + i * 24;
    tank.position.y = 3;
    tank.position.z = -8;
    group.add(tank);
  }

  return group;
}

function createAdminBuilding(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'admin_building';

  // Main building (40 × 25 × 10 m)
  const building = new THREE.Mesh(
    new THREE.BoxGeometry(40, 10, 25),
    brickMaterial
  );
  building.position.y = 5;
  group.add(building);

  // Roof
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(40.2, 0.5, 25.2),
    concreteMaterial
  );
  roof.position.y = 10.25;
  group.add(roof);

  // Windows (simplified as small boxes)
  const windowGeo = new THREE.BoxGeometry(1, 1, 0.1);
  for (let x = -18; x <= 18; x += 4) {
    for (let z = -11; z <= 11; z += 4) {
      const window = new THREE.Mesh(windowGeo, glassMaterial);
      window.position.x = x;
      window.position.y = 6;
      window.position.z = z;
      group.add(window);
    }
  }

  // Entrance door
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(3, 5, 0.2),
    steelMaterial
  );
  door.position.x = -18;
  door.position.y = 2.5;
  door.position.z = 25;
  group.add(door);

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
