import * as THREE from 'three';

export interface Pcb3dComponentSpec {
  id: string;
  code: string;
  label: string;
  side: 'front' | 'back';
  category: string;
  countOnBoard: number;
  unitReferenceInr: number;
  preciousMetals: string;
  recyclingGuidance: string;
  anchorPosition: [number, number, number];
}

export const PCB_3D_COMPONENTS: Pcb3dComponentSpec[] = [
  {
    id: 'fpga_bga',
    code: 'IC_BGA_MAIN',
    label: 'Primary BGA FPGA / Server SoC',
    side: 'front',
    category: 'High-Value Silicon Package',
    countOnBoard: 1,
    unitReferenceInr: 420,
    preciousMetals: 'Gold bond wires, palladium-plated substrate, copper heat spreader',
    recyclingGuidance: 'Highest recovery yield component on the assembly. Hot-air rework extraction recommended before shredding.',
    anchorPosition: [0, 0.42, 0],
  },
  {
    id: 'ddr_dimm',
    code: 'SLOT_DIMM',
    label: 'Gold-Contact DDR / Mezzanine Slots',
    side: 'front',
    category: 'High-Density Gold Connectors',
    countOnBoard: 4,
    unitReferenceInr: 145,
    preciousMetals: 'Thick electroplated gold contact fingers & phosphor-bronze pins',
    recyclingGuidance: 'Shear cleanly or depopulate for dedicated gold-finger hydrometallurgical stripping.',
    anchorPosition: [-2.15, 0.35, -0.3],
  },
  {
    id: 'gold_edge',
    code: 'GOLD_EDGE',
    label: 'PCIe / Backplane Gold Edge Fingers',
    side: 'front',
    category: 'Edge Connector Strip',
    countOnBoard: 1,
    unitReferenceInr: 195,
    preciousMetals: 'High-purity hard gold over nickel barrier plating',
    recyclingGuidance: 'Standard industrial recovery trims the gold-finger strip separately to maximize Au purity.',
    anchorPosition: [0, 0.14, 2.05],
  },
  {
    id: 'rf_sma',
    code: 'RF_SMA',
    label: 'Machined Gold SMA RF Connectors',
    side: 'front',
    category: 'Telecom RF Hardware',
    countOnBoard: 4,
    unitReferenceInr: 130,
    preciousMetals: 'Gold-plated brass shell, PTFE dielectric, beryllium-copper center pin',
    recyclingGuidance: 'Unscrew or desolder intact; strong reuse demand in RF test labs and telecom repair.',
    anchorPosition: [-2.6, 0.38, 1.45],
  },
  {
    id: 'vrm_chokes',
    code: 'PWR_INDUCTOR',
    label: 'Multi-Phase VRM Power Chokes',
    side: 'front',
    category: 'Copper Magnetics & Power Stage',
    countOnBoard: 6,
    unitReferenceInr: 68,
    preciousMetals: 'High-purity copper windings & ferrite shielding cores',
    recyclingGuidance: 'Valuable for copper fraction recovery; inspect MOSFET drivers nearby for functional board reuse.',
    anchorPosition: [1.65, 0.34, -1.15],
  },
  {
    id: 'elec_caps',
    code: 'CAP_ELEC',
    label: 'Solid Polymer & Electrolytic Capacitors',
    side: 'front',
    category: 'Power Filtering Array',
    countOnBoard: 8,
    unitReferenceInr: 42,
    preciousMetals: 'Aluminum foil cans, tantalum / conductive polymer cathodes',
    recyclingGuidance: 'Check for bulging vents before reuse; segregate wet electrolytics prior to smelting.',
    anchorPosition: [2.25, 0.42, 0.65],
  },
  {
    id: 'mlcc_bank',
    code: 'MLCC_ARRAY',
    label: 'High-Density MLCC Decoupling Bank',
    side: 'front',
    category: 'Precious-Metal Ceramics',
    countOnBoard: 48,
    unitReferenceInr: 85,
    preciousMetals: 'Silver-palladium (Ag/Pd) inner electrodes in high-capacitance SMD banks',
    recyclingGuidance: 'High cumulative Pd/Ag yield across dense telecom and enterprise boards.',
    anchorPosition: [0.95, 0.2, 1.15],
  },
  {
    id: 'sfp_io',
    code: 'IO_CAGE',
    label: 'Shielded SFP+ / Ethernet I/O Cage',
    side: 'front',
    category: 'Stainless & Copper Shielded Assembly',
    countOnBoard: 2,
    unitReferenceInr: 110,
    preciousMetals: 'Gold internal contact reeds, copper-nickel EMI housing',
    recyclingGuidance: 'Remove EMI cage mechanically to prevent steel dilution during copper smelting.',
    anchorPosition: [2.4, 0.48, -1.5],
  },
  {
    id: 'underside_smd',
    code: 'BACK_SMD_MATRIX',
    label: 'Backside BGA Decoupling & ENIG Test Pads',
    side: 'back',
    category: 'Underside High-Density Routing',
    countOnBoard: 36,
    unitReferenceInr: 95,
    preciousMetals: 'ENIG gold test pads, SnAgCu lead-free solder, backside MLCC capacitors',
    recyclingGuidance: 'Inspect underside for thermal discoloration, missing pads, or prior rework before Grade A certification.',
    anchorPosition: [0, -0.25, 0],
  },
];

function createPcbSurfaceTexture(isBack: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 768;
  const ctx = canvas.getContext('2d')!;

  // Deep industrial emerald-teal FR-4 solder mask
  ctx.fillStyle = isBack ? '#0a3a2a' : '#0c4734';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle woven fiberglass micro-grid
  ctx.strokeStyle = 'rgba(255,255,255,0.03)';
  ctx.lineWidth = 1;
  for (let x = 0; x < canvas.width; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }
  for (let y = 0; y < canvas.height; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }

  // Differential copper trace buses under solder mask
  ctx.strokeStyle = isBack ? '#166549' : '#1b7a58';
  ctx.lineWidth = 3;
  for (let i = 0; i < 28; i++) {
    const startY = 80 + i * 22;
    ctx.beginPath();
    ctx.moveTo(40, startY);
    ctx.lineTo(260 + (i % 6) * 28, startY);
    ctx.lineTo(320 + (i % 6) * 28, startY + (i % 2 === 0 ? 45 : -35));
    ctx.lineTo(960, startY + (i % 2 === 0 ? 45 : -35));
    ctx.stroke();
  }

  // Vertical trace channels
  ctx.strokeStyle = '#146246';
  ctx.lineWidth = 2.5;
  for (let j = 0; j < 20; j++) {
    const x = 90 + j * 44;
    ctx.beginPath();
    ctx.moveTo(x, 40);
    ctx.lineTo(x, 320 + (j % 4) * 35);
    ctx.lineTo(x + 28, 360 + (j % 4) * 35);
    ctx.lineTo(x + 28, 720);
    ctx.stroke();
  }

  // Gold ENIG via pads
  for (let i = 0; i < 110; i++) {
    const vx = 55 + ((i * 89) % 914);
    const vy = 55 + ((i * 67) % 658);
    ctx.fillStyle = '#d4a64a';
    ctx.beginPath();
    ctx.arc(vx, vy, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#091114';
    ctx.beginPath();
    ctx.arc(vx, vy, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp white silkscreen reference markings
  ctx.strokeStyle = 'rgba(241,245,249,0.75)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);
  ctx.fillStyle = 'rgba(241,245,249,0.85)';
  ctx.font = 'bold 20px monospace';
  ctx.fillText(isBack ? 'RECYTRACE REV 4.2 — SOLDER SIDE (BOTTOM)' : 'RECYTRACE LAB — COMPONENT SIDE (TOP)', 46, 56);
  ctx.font = '15px monospace';
  ctx.fillText('FR-4 8-LAYER ENIG · LEAD-FREE RoHS', 46, canvas.height - 40);
  ctx.fillText('U1: BGA-1156   J1-J4: DIMM   P1: PCIe-x16', 540, canvas.height - 40);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface BuiltPcbAssembly {
  root: THREE.Group;
  interactables: THREE.Object3D[];
  componentGroups: Map<string, { group: THREE.Group; baseY: number; explodeOffset: number }>;
  disposables: Array<{ dispose: () => void }>;
}

/**
 * Builds a composite, physically-based 3D PCB laboratory model with distinct
 * front & back hardware assemblies, procedural FR-4 traces, instanced SMD banks,
 * and clickable component groups.
 */
export function buildProceduralPcbAssembly(maxAnisotropy: number): BuiltPcbAssembly {
  const root = new THREE.Group();
  const interactables: THREE.Object3D[] = [];
  const componentGroups = new Map<
    string,
    { group: THREE.Group; baseY: number; explodeOffset: number }
  >();
  const disposables: Array<{ dispose: () => void }> = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // --- Shared PBR Materials (varied roughness >= 0.25 across adjacent assemblies) ---
  const frontTex = createPcbSurfaceTexture(false);
  const backTex = createPcbSurfaceTexture(true);
  frontTex.anisotropy = maxAnisotropy;
  backTex.anisotropy = maxAnisotropy;
  disposables.push(frontTex, backTex);

  const boardEdgeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b4d37, roughness: 0.78, metalness: 0.05 })
  );
  const boardTopMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: frontTex,
      roughness: 0.42,
      metalness: 0.14,
    })
  );
  const boardBottomMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: backTex,
      roughness: 0.45,
      metalness: 0.14,
    })
  );

  const goldMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe6b84c, roughness: 0.18, metalness: 0.94 })
  );
  const brushedAluminumMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd4dbe3, roughness: 0.24, metalness: 0.88 })
  );
  const darkSiliconMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x161b24, roughness: 0.62, metalness: 0.12 })
  );
  const mattePlasticMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.78, metalness: 0.04 })
  );
  const copperMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc97442, roughness: 0.28, metalness: 0.9 })
  );
  const ferriteMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.72, metalness: 0.2 })
  );
  const capCanMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.36, metalness: 0.45 })
  );
  const ceramicMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xb78b56, roughness: 0.45, metalness: 0.18 })
  );

  // --- 1. Main FR-4 Substrate Board ---
  const boardGeo = trackGeo(new THREE.BoxGeometry(6.4, 0.14, 4.4));
  const boardMesh = new THREE.Mesh(boardGeo, [
    boardEdgeMat,
    boardEdgeMat,
    boardTopMat,
    boardBottomMat,
    boardEdgeMat,
    boardEdgeMat,
  ]);
  boardMesh.castShadow = true;
  boardMesh.receiveShadow = true;
  root.add(boardMesh);

  // Corner mounting holes with gold annular rings
  const ringGeo = trackGeo(new THREE.TorusGeometry(0.14, 0.035, 10, 24));
  const holePositions: Array<[number, number]> = [
    [-2.9, -1.9],
    [2.9, -1.9],
    [-2.9, 1.9],
    [2.9, 1.9],
  ];
  for (const [hx, hz] of holePositions) {
    const ringTop = new THREE.Mesh(ringGeo, goldMat);
    ringTop.rotation.x = Math.PI / 2;
    ringTop.position.set(hx, 0.08, hz);
    root.add(ringTop);
    const ringBot = new THREE.Mesh(ringGeo, goldMat);
    ringBot.rotation.x = Math.PI / 2;
    ringBot.position.set(hx, -0.08, hz);
    root.add(ringBot);
  }

  // Helper to register clickable component group
  const registerComponent = (id: string, group: THREE.Group, explodeOffset: number) => {
    group.userData.componentId = id;
    group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const m = child as THREE.Mesh;
        m.userData.componentId = id;
        m.castShadow = true;
        m.receiveShadow = true;
        interactables.push(m);
      }
    });
    componentGroups.set(id, { group, baseY: group.position.y, explodeOffset });
    root.add(group);
  };

  // --- 2. Primary BGA FPGA / Server SoC (Composite 4-part assembly) ---
  const fpgaGroup = new THREE.Group();
  const fpgaSubstrate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.55, 0.09, 1.55)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x0f5c43, roughness: 0.48, metalness: 0.18 }))
  );
  fpgaSubstrate.position.y = 0.115;
  fpgaGroup.add(fpgaSubstrate);

  const fpgaGoldFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.42, 0.03, 1.42)), goldMat);
  fpgaGoldFrame.position.y = 0.17;
  fpgaGroup.add(fpgaGoldFrame);

  const fpgaIhs = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.16, 0.14, 1.16)),
    brushedAluminumMat.clone()
  );
  disposables.push(fpgaIhs.material as THREE.Material);
  fpgaIhs.position.y = 0.24;
  fpgaGroup.add(fpgaIhs);

  const fpgaDieCap = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.56, 0.03, 0.56)),
    darkSiliconMat.clone()
  );
  disposables.push(fpgaDieCap.material as THREE.Material);
  fpgaDieCap.position.y = 0.32;
  fpgaGroup.add(fpgaDieCap);

  registerComponent('fpga_bga', fpgaGroup, 0.85);

  // --- 3. Gold-Contact DDR / Mezzanine DIMM Slots (4 banks) ---
  const dimmGroup = new THREE.Group();
  const slotBodyGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.24, 2.55));
  const slotLatchGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.3, 0.16));
  const slotContactGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.08, 2.25));
  const slotMat = mattePlasticMat.clone();
  disposables.push(slotMat);

  for (let i = 0; i < 4; i++) {
    const x = -2.55 + i * 0.28;
    const body = new THREE.Mesh(slotBodyGeo, slotMat);
    body.position.set(x, 0.19, -0.35);
    dimmGroup.add(body);

    const contacts = new THREE.Mesh(slotContactGeo, goldMat);
    contacts.position.set(x, 0.28, -0.35);
    dimmGroup.add(contacts);

    const latchN = new THREE.Mesh(slotLatchGeo, brushedAluminumMat);
    latchN.position.set(x, 0.22, -1.68);
    dimmGroup.add(latchN);

    const latchS = new THREE.Mesh(slotLatchGeo, brushedAluminumMat);
    latchS.position.set(x, 0.22, 0.98);
    dimmGroup.add(latchS);
  }
  registerComponent('ddr_dimm', dimmGroup, 0.65);

  // --- 4. PCIe / Backplane Gold Edge Fingers ---
  const edgeGroup = new THREE.Group();
  const fingerTab = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(3.2, 0.12, 0.32)),
    boardEdgeMat
  );
  fingerTab.position.set(0, 0, 2.34);
  edgeGroup.add(fingerTab);

  const fingerGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.145, 0.26));
  const fingerCount = 28;
  const fingerInst = new THREE.InstancedMesh(fingerGeo, goldMat.clone(), fingerCount);
  disposables.push(fingerInst.material as THREE.Material);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < fingerCount; i++) {
    dummy.position.set(-1.42 + i * 0.105, 0, 2.35);
    dummy.updateMatrix();
    fingerInst.setMatrixAt(i, dummy.matrix);
  }
  fingerInst.instanceMatrix.needsUpdate = true;
  fingerInst.computeBoundingSphere();
  edgeGroup.add(fingerInst);
  registerComponent('gold_edge', edgeGroup, 0.35);

  // --- 5. Machined Gold SMA RF Connectors (4 units) ---
  const smaGroup = new THREE.Group();
  const smaHexGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.24, 6));
  const smaBarrelGeo = trackGeo(new THREE.CylinderGeometry(0.1, 0.1, 0.28, 16));
  const smaPinGeo = trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.34, 10));
  const smaMat = goldMat.clone();
  disposables.push(smaMat);

  for (let i = 0; i < 4; i++) {
    const x = -2.85 + i * 0.42;
    const base = new THREE.Mesh(smaHexGeo, smaMat);
    base.position.set(x, 0.19, 1.62);
    smaGroup.add(base);

    const barrel = new THREE.Mesh(smaBarrelGeo, smaMat);
    barrel.position.set(x, 0.38, 1.62);
    smaGroup.add(barrel);

    const pin = new THREE.Mesh(smaPinGeo, copperMat);
    pin.position.set(x, 0.4, 1.62);
    smaGroup.add(pin);
  }
  registerComponent('rf_sma', smaGroup, 0.72);

  // --- 6. Multi-Phase VRM Power Chokes / Inductors (6 units) ---
  const vrmGroup = new THREE.Group();
  const chokeBodyGeo = trackGeo(new THREE.BoxGeometry(0.36, 0.24, 0.36));
  const chokeCoilGeo = trackGeo(new THREE.TorusGeometry(0.11, 0.03, 8, 18));
  const vrmMat = ferriteMat.clone();
  disposables.push(vrmMat);

  for (let i = 0; i < 6; i++) {
    const row = Math.floor(i / 3);
    const col = i % 3;
    const x = 1.15 + col * 0.48;
    const z = -1.45 + row * 0.52;
    const body = new THREE.Mesh(chokeBodyGeo, vrmMat);
    body.position.set(x, 0.19, z);
    vrmGroup.add(body);

    const coil = new THREE.Mesh(chokeCoilGeo, copperMat);
    coil.rotation.x = Math.PI / 2;
    coil.position.set(x, 0.32, z);
    vrmGroup.add(coil);
  }
  registerComponent('vrm_chokes', vrmGroup, 0.6);

  // --- 7. Radial Electrolytic & Solid Polymer Capacitors (8 units) ---
  const capGroup = new THREE.Group();
  const capBodyGeo = trackGeo(new THREE.CylinderGeometry(0.15, 0.15, 0.38, 20));
  const capTopGeo = trackGeo(new THREE.CylinderGeometry(0.145, 0.145, 0.03, 20));
  const capSleeveMat = capCanMat.clone();
  disposables.push(capSleeveMat);

  for (let i = 0; i < 8; i++) {
    const row = Math.floor(i / 4);
    const col = i % 4;
    const x = 1.55 + col * 0.42;
    const z = 0.25 + row * 0.55;
    const can = new THREE.Mesh(capBodyGeo, capSleeveMat);
    can.position.set(x, 0.26, z);
    capGroup.add(can);

    const ventTop = new THREE.Mesh(capTopGeo, brushedAluminumMat);
    ventTop.position.set(x, 0.46, z);
    capGroup.add(ventTop);
  }
  registerComponent('elec_caps', capGroup, 0.78);

  // --- 8. High-Density MLCC Decoupling Bank (48 Instanced SMD Capacitors) ---
  const mlccGroup = new THREE.Group();
  const mlccGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.06, 0.06));
  const mlccInst = new THREE.InstancedMesh(mlccGeo, ceramicMat.clone(), 48);
  disposables.push(mlccInst.material as THREE.Material);

  let mIdx = 0;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 12; c++) {
      dummy.position.set(-0.2 + c * 0.2, 0.1, 1.0 + r * 0.16);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mlccInst.setMatrixAt(mIdx++, dummy.matrix);
    }
  }
  mlccInst.instanceMatrix.needsUpdate = true;
  mlccInst.computeBoundingSphere();
  mlccGroup.add(mlccInst);
  registerComponent('mlcc_bank', mlccGroup, 0.48);

  // --- 9. Shielded SFP+ / Ethernet I/O Cage (2 stacked ports) ---
  const ioGroup = new THREE.Group();
  const cageMat = brushedAluminumMat.clone();
  disposables.push(cageMat);
  const cageGeo = trackGeo(new THREE.BoxGeometry(0.74, 0.44, 0.84));
  const recessGeo = trackGeo(new THREE.BoxGeometry(0.56, 0.28, 0.06));

  for (let i = 0; i < 2; i++) {
    const x = 2.68;
    const z = -1.6 + i * 0.92;
    const cage = new THREE.Mesh(cageGeo, cageMat);
    cage.position.set(x, 0.29, z);
    ioGroup.add(cage);

    const recess = new THREE.Mesh(recessGeo, darkSiliconMat);
    recess.rotation.y = Math.PI / 2;
    recess.position.set(x + 0.36, 0.29, z);
    ioGroup.add(recess);
  }
  registerComponent('sfp_io', ioGroup, 0.7);

  // --- 10. Backside SMD Decoupling Matrix & BGA Test Pads (36 Instanced SMDs) ---
  const backGroup = new THREE.Group();
  const backPad = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.4, 0.03, 1.4)),
    goldMat.clone()
  );
  disposables.push(backPad.material as THREE.Material);
  backPad.position.set(0, -0.09, 0);
  backGroup.add(backPad);

  const backSmdGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.05, 0.08));
  const backSmdInst = new THREE.InstancedMesh(backSmdGeo, darkSiliconMat.clone(), 36);
  disposables.push(backSmdInst.material as THREE.Material);
  let bIdx = 0;
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      dummy.position.set(-1.8 + c * 0.72, -0.1, -1.25 + r * 0.5);
      dummy.updateMatrix();
      backSmdInst.setMatrixAt(bIdx++, dummy.matrix);
    }
  }
  backSmdInst.instanceMatrix.needsUpdate = true;
  backSmdInst.computeBoundingSphere();
  backGroup.add(backSmdInst);
  registerComponent('underside_smd', backGroup, -0.65);

  return { root, interactables, componentGroups, disposables };
}
