import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Layers,
  RotateCcw,
  Tag,
} from 'lucide-react';
import {
  buildProceduralPcbAssembly,
  PCB_3D_COMPONENTS,
  type Pcb3dComponentSpec,
} from '../../lib/pcb3dScene';

type CameraPreset = 'isometric' | 'front' | 'back';

interface LabelScreenPos {
  id: string;
  label: string;
  x: number;
  y: number;
  visible: boolean;
}

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  isometric: { pos: [5.4, 4.6, 5.8], target: [0, 0.1, 0] },
  front: { pos: [0, 7.2, 0.6], target: [0, 0, 0] },
  back: { pos: [0, -7.2, 0.6], target: [0, 0, 0] },
};

const _projVec = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();

export function Pcb3dLabView() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [selectedComp, setSelectedComp] = useState<Pcb3dComponentSpec>(PCB_3D_COMPONENTS[0]);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('isometric');
  const [explodeFactor, setExplodeFactor] = useState<number>(0);
  const [showLabels, setShowLabels] = useState<boolean>(true);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [labelCoords, setLabelCoords] = useState<LabelScreenPos[]>([]);

  // Store reactive values in refs so WebGLRenderer mounts ONCE and never resets
  const selectedIdRef = useRef<string>(selectedComp.id);
  selectedIdRef.current = selectedComp.id;

  const explodeRef = useRef<number>(explodeFactor);
  explodeRef.current = explodeFactor;

  const showLabelsRef = useRef<boolean>(showLabels);
  showLabelsRef.current = showLabels;

  const cameraGoalRef = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
    active: boolean;
  }>({
    pos: new THREE.Vector3(...CAMERA_PRESETS.isometric.pos),
    target: new THREE.Vector3(...CAMERA_PRESETS.isometric.target),
    active: false,
  });

  const requestRenderRef = useRef<() => void>(() => {});

  const triggerCameraPreset = (preset: CameraPreset) => {
    setCameraPreset(preset);
    const p = CAMERA_PRESETS[preset];
    cameraGoalRef.current.pos.set(...p.pos);
    cameraGoalRef.current.target.set(...p.target);
    cameraGoalRef.current.active = true;
    requestRenderRef.current();
  };

  useEffect(() => {
    requestRenderRef.current();
  }, [explodeFactor, selectedComp.id, showLabels]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect software WebGL (SwiftShader / llvmpipe / WARP) from renderer string
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL is unavailable in this browser environment.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = container.clientWidth || 900;
    const height = container.clientHeight || 560;
    renderer.setSize(width, height);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x090e1a);
    scene.fog = new THREE.FogExp2(0x090e1a, 0.032);

    // Mandatory studio PBR environment reflections (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(...CAMERA_PRESETS.isometric.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableRotate = true;
    controls.enableZoom = true;
    controls.enablePan = true;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 2.8;
    controls.maxDistance = 16;
    controls.target.set(...CAMERA_PRESETS.isometric.target);
    controls.update();

    // Warm/cool studio 3-point lighting rig
    const hemiLight = new THREE.HemisphereLight(0xb8d4ff, 0x1e293b, 0.75);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.9);
    keyLight.position.set(6, 9, 6);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -6;
      keyLight.shadow.camera.right = 6;
      keyLight.shadow.camera.top = 6;
      keyLight.shadow.camera.bottom = -6;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.85);
    rimLight.position.set(-7, 4, -6);
    scene.add(rimLight);

    const underFillLight = new THREE.DirectionalLight(0xffe7c2, 0.7);
    underFillLight.position.set(2, -7, 3);
    scene.add(underFillLight);

    // Subtle lab inspection bench grid & soft radial contact shadow disc
    const gridHelper = new THREE.GridHelper(18, 24, 0x1e293b, 0x131c2e);
    gridHelper.position.y = -1.65;
    scene.add(gridHelper);

    const shadowDiscGeo = new THREE.CircleGeometry(4.4, 48);
    const shadowDiscMat = new THREE.MeshBasicMaterial({
      color: 0x020617,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const shadowDisc = new THREE.Mesh(shadowDiscGeo, shadowDiscMat);
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = -1.62;
    scene.add(shadowDisc);

    // Build procedural 3D PCB assembly
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const assembly = buildProceduralPcbAssembly(maxAniso);
    scene.add(assembly.root);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Track smooth current explode value for exponential damping
    let currentExplode = 0;
    let lastTime = performance.now();
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;

    const applyHighlightAndExplode = (dt: number): boolean => {
      let animating = false;
      const goalExplode = explodeRef.current;
      if (Math.abs(currentExplode - goalExplode) > 0.002) {
        currentExplode = isSoftwareGl
          ? goalExplode
          : THREE.MathUtils.damp(currentExplode, goalExplode, 10, dt);
        animating = !isSoftwareGl;
      } else {
        currentExplode = goalExplode;
      }

      const activeId = selectedIdRef.current;
      for (const [id, entry] of assembly.componentGroups.entries()) {
        entry.group.position.y = entry.baseY + entry.explodeOffset * currentExplode;
        const isSelected = id === activeId;
        entry.group.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mat = (child as THREE.Mesh).material;
            if (mat instanceof THREE.MeshStandardMaterial) {
              mat.emissive.setHex(isSelected ? 0xd97706 : 0x000000);
              mat.emissiveIntensity = isSelected ? 0.42 : 0;
            }
          }
        });
      }

      if (cameraGoalRef.current.active) {
        _targetPos.copy(cameraGoalRef.current.pos);
        _targetLook.copy(cameraGoalRef.current.target);
        if (isSoftwareGl) {
          camera.position.copy(_targetPos);
          controls.target.copy(_targetLook);
          cameraGoalRef.current.active = false;
        } else {
          camera.position.lerp(_targetPos, 1 - Math.exp(-8 * dt));
          controls.target.lerp(_targetLook, 1 - Math.exp(-8 * dt));
          if (
            camera.position.distanceTo(_targetPos) < 0.03 &&
            controls.target.distanceTo(_targetLook) < 0.03
          ) {
            camera.position.copy(_targetPos);
            controls.target.copy(_targetLook);
            cameraGoalRef.current.active = false;
          } else {
            animating = true;
          }
        }
      }

      return animating;
    };

    const updateProjectedLabels = () => {
      if (!showLabelsRef.current) {
        setLabelCoords([]);
        return;
      }
      const w = renderer.domElement.clientWidth || width;
      const h = renderer.domElement.clientHeight || height;
      const viewingFront = camera.position.y >= -0.15;
      const next: LabelScreenPos[] = PCB_3D_COMPONENTS.map((comp) => {
        const grp = assembly.componentGroups.get(comp.id);
        const yOff = grp ? grp.explodeOffset * currentExplode : 0;
        _projVec.set(
          comp.anchorPosition[0],
          comp.anchorPosition[1] + yOff,
          comp.anchorPosition[2]
        );
        _projVec.project(camera);
        const x = ((_projVec.x + 1) / 2) * w;
        const y = ((-_projVec.y + 1) / 2) * h;
        const sideMatchesCamera = viewingFront ? comp.side === 'front' : comp.side === 'back';
        const inFront =
          sideMatchesCamera &&
          _projVec.z < 1 &&
          x > 24 &&
          x < w - 24 &&
          y > 24 &&
          y < h - 84;
        return {
          id: comp.id,
          label: comp.code,
          x,
          y,
          visible: inFront,
        };
      });
      setLabelCoords(next);
    };

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;

        const stillMoving = applyHighlightAndExplode(dt);
        const dampingActive = controls.update();
        renderer.render(scene, camera);
        updateProjectedLabels();

        const done = () => {
          renderBusy = false;
          if (!disposed && (renderDirty || stillMoving || (!isSoftwareGl && dampingActive))) {
            requestRender();
          }
        };

        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    requestRenderRef.current = requestRender;

    const handleControlStart = () => {
      cameraGoalRef.current.active = false;
    };
    const handleControlChange = () => {
      requestRender();
    };
    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('change', handleControlChange);

    // Raycasting for component click selection
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownX = 0;
    let pointerDownY = 0;

    const onPointerDown = (e: PointerEvent) => {
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      if (dist > 6) return; // Dragging orbit, not a click
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(assembly.interactables, false);
      if (hits.length > 0) {
        const compId = hits[0].object.userData.componentId as string | undefined;
        const found = PCB_3D_COMPONENTS.find((c) => c.id === compId);
        if (found) {
          setSelectedComp(found);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('WebGL rendering context was lost. Click Reset Camera or reload to restore.');
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const onResize = () => {
      if (!container || disposed) return;
      const nextW = container.clientWidth || 900;
      const nextH = container.clientHeight || 560;
      camera.aspect = nextW / nextH;
      camera.updateProjectionMatrix();
      renderer.setSize(nextW, nextH);
      requestRender();
    };
    window.addEventListener('resize', onResize);

    // Initial render
    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('change', handleControlChange);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      envTarget.dispose();
      shadowDiscGeo.dispose();
      shadowDiscMat.dispose();
      assembly.disposables.forEach((d) => d.dispose());
      renderer.dispose();
    };
  }, []);

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-5 space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <p className="text-xs font-medium text-amber-400">Interactive 3D PCB Laboratory (Three.js WebGL)</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-50 mt-1">
            3D PCB Disassembly & Recovery Inspector
          </h1>
          <p className="text-sm text-slate-400 mt-1 max-w-2xl">
            Orbit, zoom, pan, flip front/back, separate board layers, and click individual hardware assemblies on the procedural 3D circuit board to inspect precious-metal recovery yields and handling notes.
          </p>
        </div>
        <div className="text-xs text-slate-400 font-mono">
          Drag: Orbit · Right-Drag: Pan · Scroll: Zoom · Click Component: Inspect
        </div>
      </div>

      {/* Main Split: Unobstructed 3D Viewport + Structured Component Spec Sheet */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* 3D Canvas Container (Zero side-panel clutter covering the model) */}
        <div className="xl:col-span-8 relative rounded-xl border border-slate-800 bg-[#090E1A] overflow-hidden min-h-[480px] flex flex-col">
          {/* Dedicated isolated canvas mount */}
          <div
            ref={mountRef}
            data-testid="pcb-3d-canvas-container"
            data-camera-preset={cameraPreset}
            data-selected-component={selectedComp.id}
            className="w-full h-[480px] lg:h-[500px] cursor-grab active:cursor-grabbing"
          />

          {webglError && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-950/95 p-6 text-center">
              <p className="text-sm text-amber-300 max-w-md">{webglError}</p>
            </div>
          )}

          {/* Projected semantic DOM component callout labels */}
          {showLabels &&
            labelCoords.map((pos) =>
              pos.visible ? (
                <button
                  key={pos.id}
                  type="button"
                  onClick={() => {
                    const found = PCB_3D_COMPONENTS.find((c) => c.id === pos.id);
                    if (found) setSelectedComp(found);
                  }}
                  style={{
                    transform: `translate3d(${Math.round(pos.x)}px, ${Math.round(pos.y)}px, 0) translate(-50%, -50%)`,
                  }}
                  className={`absolute top-0 left-0 z-10 px-2 py-0.5 rounded text-[10px] font-mono border transition-colors whitespace-nowrap ${
                    selectedComp.id === pos.id
                      ? 'bg-amber-500 text-slate-950 border-amber-300 font-semibold'
                      : 'bg-slate-950/90 text-slate-200 border-slate-700 hover:border-amber-400'
                  }`}
                >
                  {pos.label}
                </button>
              ) : null
            )}

          {/* Collapsible Bottom Control Dock (solid dark rgba surface, no backdrop-blur over WebGL) */}
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(94%,740px)] flex flex-col items-center">
            <button
              type="button"
              onClick={() => setDockCollapsed((v) => !v)}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-t-lg bg-[#0F172A] border border-b-0 border-slate-700 text-[11px] font-medium text-slate-300 hover:text-slate-100"
            >
              {dockCollapsed ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" /> Show 3D Controls
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" /> Hide Controls
                </>
              )}
            </button>

            {!dockCollapsed && (
              <div className="w-full rounded-xl bg-[#0F172A]/95 border border-slate-700 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xl">
                {/* Camera Presets */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => triggerCameraPreset('front')}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                      cameraPreset === 'front'
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    Front View
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerCameraPreset('back')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                      cameraPreset === 'back'
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5" />
                    Back View
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExplodeFactor(0);
                      triggerCameraPreset('isometric');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Camera
                  </button>
                </div>

                {/* Exploded View Slider */}
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <Layers className="w-3.5 h-3.5 text-amber-400" />
                  <span className="whitespace-nowrap">Explode</span>
                  <input
                    type="range"
                    aria-label="Exploded layer separation"
                    min={0}
                    max={1}
                    step={0.05}
                    value={explodeFactor}
                    onChange={(e) => setExplodeFactor(parseFloat(e.target.value))}
                    className="w-24 accent-amber-500"
                  />
                </label>

                {/* Labels Toggle */}
                <button
                  type="button"
                  onClick={() => setShowLabels((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                >
                  {showLabels ? <Eye className="w-3.5 h-3.5 text-amber-400" /> : <EyeOff className="w-3.5 h-3.5" />}
                  {showLabels ? 'Labels On' : 'Labels Off'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Panel: Selected Component Inspection & Assembly Directory */}
        <div className="xl:col-span-4 flex flex-col gap-4">
          <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <p className="text-[11px] font-mono text-amber-400">
                  {selectedComp.code} · {selectedComp.side === 'front' ? 'Top Side' : 'Bottom Side'}
                </p>
                <h2 className="text-base font-bold text-slate-50 mt-0.5">{selectedComp.label}</h2>
                <p className="text-xs text-slate-400">{selectedComp.category}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-[11px] text-slate-400">Ref. Yield</p>
                <p className="text-sm font-mono font-bold text-emerald-400 tabular-nums">
                  ₹{selectedComp.unitReferenceInr}
                </p>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <span className="text-slate-400 block">Count on Reference Board</span>
                <span className="text-slate-100 font-mono tabular-nums font-medium">
                  {selectedComp.countOnBoard} unit(s)
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Target Precious / Base Metals</span>
                <span className="text-slate-200 leading-relaxed block mt-0.5">
                  {selectedComp.preciousMetals}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Disassembly & Recycling Guidance</span>
                <span className="text-slate-300 leading-relaxed block mt-0.5">
                  {selectedComp.recyclingGuidance}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-4 flex-1 flex flex-col">
            <h3 className="text-xs font-semibold text-slate-300 flex items-center gap-1.5 mb-3">
              <Tag className="w-3.5 h-3.5 text-amber-400" />
              PCB Assemblies ({PCB_3D_COMPONENTS.length})
            </h3>
            <div className="space-y-1.5 overflow-y-auto max-h-[260px] pr-1">
              {PCB_3D_COMPONENTS.map((comp) => {
                const active = comp.id === selectedComp.id;
                return (
                  <button
                    key={comp.id}
                    type="button"
                    onClick={() => {
                      setSelectedComp(comp);
                      if (comp.side === 'back' && cameraPreset !== 'back') {
                        triggerCameraPreset('back');
                      } else if (comp.side === 'front' && cameraPreset === 'back') {
                        triggerCameraPreset('isometric');
                      }
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition-colors flex items-center justify-between gap-2 ${
                      active
                        ? 'bg-amber-500/15 border-amber-500/60 text-amber-200'
                        : 'bg-slate-950/60 border-slate-800/80 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <span className="truncate font-medium">{comp.label}</span>
                    <span className="text-[11px] font-mono text-slate-400 shrink-0">
                      {comp.side}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
