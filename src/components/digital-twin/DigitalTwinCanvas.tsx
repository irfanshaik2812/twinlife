import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import type { MetricSummaryCard } from '../../types/health';
import { useTheme } from '../../contexts/ThemeContext';

export type TwinZone = 'overview' | 'cardiovascular' | 'respiratory' | 'mobility' | 'metabolism';

interface DigitalTwinCanvasProps {
  summaries: MetricSummaryCard[];
  activeZone: TwinZone;
  onSelectZone: (zone: TwinZone) => void;
  heightClass?: string;
}

const _vec3 = new THREE.Vector3();
const _targetVec = new THREE.Vector3();

const CAMERA_PRESETS: Record<TwinZone, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [0, 1.45, 3.65], target: [0, 1.05, 0] },
  cardiovascular: { pos: [0.35, 1.45, 1.65], target: [0.06, 1.32, 0] },
  respiratory: { pos: [-0.35, 1.48, 1.75], target: [0, 1.34, 0] },
  mobility: { pos: [0.95, 0.72, 2.35], target: [0, 0.58, 0] },
  metabolism: { pos: [0, 1.12, 1.85], target: [0, 1.04, 0] },
};

export function DigitalTwinCanvas({
  summaries,
  activeZone,
  onSelectZone,
  heightClass = 'h-[560px]',
}: DigitalTwinCanvasProps) {
  const { theme } = useTheme();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const activeZoneRef = useRef<TwinZone>(activeZone);
  const onSelectZoneRef = useRef(onSelectZone);
  const autoRotateRef = useRef(autoRotate);
  const summariesRef = useRef(summaries);
  const themeRef = useRef(theme);
  const cameraTransitionRef = useRef(false);

  useEffect(() => {
    activeZoneRef.current = activeZone;
    cameraTransitionRef.current = true;
  }, [activeZone]);

  useEffect(() => {
    onSelectZoneRef.current = onSelectZone;
  }, [onSelectZone]);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    summariesRef.current = summaries;
  }, [summaries]);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Software WebGL probe
    const isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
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
        alpha: false,
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const applySceneColors = () => {
      const isDark = themeRef.current === 'dark';
      const bgHex = isDark ? 0x070b14 : 0xf1f5f9;
      scene.background = new THREE.Color(bgHex);
      scene.fog = new THREE.FogExp2(bgHex, 0.055);
    };
    applySceneColors();

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      42,
      container.clientWidth / Math.max(container.clientHeight, 1),
      0.1,
      50,
    );
    camera.position.set(...CAMERA_PRESETS.overview.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.target.set(...CAMERA_PRESETS.overview.target);
    controls.minDistance = 1.25;
    controls.maxDistance = 6.5;
    controls.maxPolarAngle = Math.PI * 0.55;
    controls.minPolarAngle = Math.PI * 0.15;

    controls.addEventListener('start', () => {
      cameraTransitionRef.current = false;
    });

    // 3-Point Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.45);
    keyLight.position.set(2.8, 4.2, 3.2);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -2;
    keyLight.shadow.camera.right = 2;
    keyLight.shadow.camera.top = 2.5;
    keyLight.shadow.camera.bottom = -0.5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.1);
    rimLight.position.set(-2.5, 2.8, -3.0);
    scene.add(rimLight);

    // Biometric Stage Plinth + Radial Contact Shadow
    const stageGroup = new THREE.Group();
    const plinthGeo = new THREE.CylinderGeometry(0.95, 1.05, 0.08, 48);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.35,
      metalness: 0.25,
    });
    const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
    plinthMesh.position.y = -0.04;
    plinthMesh.receiveShadow = true;
    stageGroup.add(plinthMesh);

    const ringGeo = new THREE.TorusGeometry(0.86, 0.014, 16, 72);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.75,
      roughness: 0.2,
      metalness: 0.8,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = Math.PI / 2;
    ringMesh.position.y = 0.005;
    stageGroup.add(ringMesh);
    scene.add(stageGroup);

    // Composite Multi-Part Human Digital Twin (grounded at Y = 0)
    const twinGroup = new THREE.Group();
    scene.add(twinGroup);

    const shellMat = new THREE.MeshPhysicalMaterial({
      color: 0xcbd5e1,
      roughness: 0.32,
      metalness: 0.15,
      clearcoat: 0.5,
      clearcoatRoughness: 0.25,
    });

    const jointMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.4,
      metalness: 0.75,
    });

    const accentMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x0284c7,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.6,
    });

    const heartMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 0.9,
      roughness: 0.25,
      metalness: 0.2,
    });

    const lungMat = new THREE.MeshPhysicalMaterial({
      color: 0x06b6d4,
      emissive: 0x0891b2,
      emissiveIntensity: 0.45,
      roughness: 0.2,
      metalness: 0.1,
      transparent: true,
      opacity: 0.65,
    });

    const clickableZones: THREE.Object3D[] = [];
    const registerClickable = (obj: THREE.Object3D, zone: TwinZone) => {
      obj.layers.enable(1);
      obj.userData.zone = zone;
      clickableZones.push(obj);
    };

    // Feet & Shins (Mobility zone)
    const mobilityGroup = new THREE.Group();
    [-0.14, 0.14].forEach((xOffset) => {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.24), jointMat);
      foot.position.set(xOffset, 0.035, 0.04);
      foot.castShadow = true;
      mobilityGroup.add(foot);

      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.048, 0.42, 20), shellMat);
      shin.position.set(xOffset, 0.28, 0);
      shin.castShadow = true;
      mobilityGroup.add(shin);

      const knee = new THREE.Mesh(new THREE.SphereGeometry(0.064, 20, 16), jointMat);
      knee.position.set(xOffset, 0.51, 0.01);
      mobilityGroup.add(knee);

      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.064, 0.44, 20), shellMat);
      thigh.position.set(xOffset, 0.75, 0);
      thigh.castShadow = true;
      mobilityGroup.add(thigh);
    });
    registerClickable(mobilityGroup, 'mobility');
    twinGroup.add(mobilityGroup);

    // Pelvis & Core Abdomen (Metabolism zone)
    const metabolismGroup = new THREE.Group();
    const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 0.18, 24), jointMat);
    pelvis.position.set(0, 0.99, 0);
    pelvis.scale.set(1.15, 1, 0.78);
    pelvis.castShadow = true;
    metabolismGroup.add(pelvis);

    const abdomen = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.16, 0.22, 24), shellMat);
    abdomen.position.set(0, 1.15, 0);
    abdomen.scale.set(1.12, 1, 0.74);
    abdomen.castShadow = true;
    metabolismGroup.add(abdomen);

    const coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.01, 12, 48), accentMat);
    coreRing.rotation.x = Math.PI / 2;
    coreRing.position.set(0, 1.12, 0);
    coreRing.scale.set(1.14, 0.78, 1);
    metabolismGroup.add(coreRing);
    registerClickable(metabolismGroup, 'metabolism');
    twinGroup.add(metabolismGroup);

    // Thorax & Ribcage Shell + Lungs (Respiratory) + Heart Core (Cardiovascular)
    const thorax = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.19, 0.32, 24), shellMat);
    thorax.position.set(0, 1.38, 0);
    thorax.scale.set(1.18, 1, 0.76);
    thorax.castShadow = true;
    twinGroup.add(thorax);

    const lungLeft = new THREE.Mesh(new THREE.SphereGeometry(0.085, 20, 16), lungMat);
    lungLeft.position.set(-0.09, 1.39, 0.09);
    lungLeft.scale.set(0.85, 1.35, 0.7);
    registerClickable(lungLeft, 'respiratory');
    twinGroup.add(lungLeft);

    const lungRight = new THREE.Mesh(new THREE.SphereGeometry(0.085, 20, 16), lungMat);
    lungRight.position.set(0.09, 1.39, 0.09);
    lungRight.scale.set(0.85, 1.35, 0.7);
    registerClickable(lungRight, 'respiratory');
    twinGroup.add(lungRight);

    const heartMesh = new THREE.Mesh(new THREE.SphereGeometry(0.062, 24, 20), heartMat);
    heartMesh.position.set(0.045, 1.37, 0.12);
    heartMesh.scale.set(0.95, 1.15, 0.9);
    registerClickable(heartMesh, 'cardiovascular');
    twinGroup.add(heartMesh);

    // Shoulders, Arms & Hands
    [-1, 1].forEach((side) => {
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.072, 20, 16), jointMat);
      shoulder.position.set(side * 0.31, 1.49, 0);
      twinGroup.add(shoulder);

      const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.048, 0.3, 18), shellMat);
      upperArm.position.set(side * 0.34, 1.32, 0);
      upperArm.rotation.z = side * -0.08;
      upperArm.castShadow = true;
      twinGroup.add(upperArm);

      const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.048, 16, 14), jointMat);
      elbow.position.set(side * 0.36, 1.16, 0);
      twinGroup.add(elbow);

      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.036, 0.28, 18), shellMat);
      forearm.position.set(side * 0.37, 1.0, 0.02);
      forearm.rotation.z = side * -0.05;
      forearm.rotation.x = -0.08;
      forearm.castShadow = true;
      twinGroup.add(forearm);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 16, 12), jointMat);
      hand.position.set(side * 0.38, 0.84, 0.035);
      hand.scale.set(0.75, 1.25, 0.55);
      twinGroup.add(hand);

      // Smartwatch cuff accent on left wrist
      if (side === -1) {
        const watchBand = new THREE.Mesh(new THREE.TorusGeometry(0.041, 0.011, 12, 24), accentMat);
        watchBand.rotation.x = Math.PI / 2;
        watchBand.position.set(side * 0.375, 0.9, 0.028);
        twinGroup.add(watchBand);
      }
    });

    // Neck & Head
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.068, 0.11, 20), jointMat);
    neck.position.set(0, 1.58, 0);
    twinGroup.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 28, 24), shellMat);
    head.position.set(0, 1.74, 0.01);
    head.scale.set(0.92, 1.15, 1.0);
    head.castShadow = true;
    registerClickable(head, 'overview');
    twinGroup.add(head);

    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.118, 0.032, 24, 1, true, -Math.PI * 0.35, Math.PI * 0.7), accentMat);
    visor.position.set(0, 1.75, 0.025);
    twinGroup.add(visor);

    // Raycasting Setup
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();

    const handleClick = (ev: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableZones, true);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj && !obj.userData.zone) {
          obj = obj.parent;
        }
        if (obj?.userData.zone) {
          onSelectZoneRef.current(obj.userData.zone as TwinZone);
        }
      }
    };
    renderer.domElement.addEventListener('click', handleClick);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    // Pre-warm shaders on GPU
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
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

    function tick() {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      applySceneColors();

      // Drive biometric indicator cadence strictly from genuine data when present
      const hrCard = summariesRef.current.find((s) => s.metric === 'heart_rate');
      const bpm = hrCard ? hrCard.latestValue : 0;
      if (bpm > 0) {
        const beatHz = bpm / 60;
        const pulse = 1 + Math.max(0, Math.sin(elapsed * beatHz * Math.PI * 2)) * 0.14;
        heartMesh.scale.set(0.95 * pulse, 1.15 * pulse, 0.9 * pulse);
        heartMat.emissiveIntensity = 0.7 + (pulse - 1) * 4.5;
      } else {
        heartMesh.scale.set(0.95, 1.15, 0.9);
        heartMat.emissiveIntensity = 0.25;
      }

      const spo2Card = summariesRef.current.find((s) => s.metric === 'spo2');
      const breathWave = 1 + Math.sin(elapsed * 1.4) * 0.04;
      lungLeft.scale.set(0.85 * breathWave, 1.35, 0.7 * breathWave);
      lungRight.scale.set(0.85 * breathWave, 1.35, 0.7 * breathWave);
      lungMat.emissiveIntensity = spo2Card ? 0.55 : 0.2;

      const stepsCard = summariesRef.current.find((s) => s.metric === 'steps');
      ringMat.emissiveIntensity = stepsCard ? 0.85 : 0.25;

      // Smooth camera preset transition
      if (cameraTransitionRef.current) {
        const preset = CAMERA_PRESETS[activeZoneRef.current];
        _vec3.set(...preset.pos);
        _targetVec.set(...preset.target);
        const alpha = 1 - Math.exp(-5.5 * delta);
        camera.position.lerp(_vec3, alpha);
        controls.target.lerp(_targetVec, alpha);
        if (camera.position.distanceTo(_vec3) < 0.02) {
          cameraTransitionRef.current = false;
        }
      }

      if (autoRotateRef.current && !cameraTransitionRef.current) {
        twinGroup.rotation.y += delta * 0.22;
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'h' && document.activeElement?.tagName !== 'INPUT') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', onKeyDown);
      renderer.domElement.removeEventListener('click', handleClick);
      controls.dispose();
      envTexture.dispose();
      renderer.dispose();
    };
  }, []);

  if (webglUnavailable) {
    return (
      <div className={`flex items-center justify-center rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 ${heightClass}`}>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          3D WebGL context unavailable on this device. Metric panels remain active.
        </p>
      </div>
    );
  }

  return (
    <div className={`relative w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#070B14] ${heightClass}`}>
      {/* Isolated WebGL Mount Container */}
      <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

      {/* Minimal Top-Left Viewport Label */}
      <div className="pointer-events-none absolute top-4 left-4 z-10 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/90 dark:bg-slate-900/90 px-3.5 py-2">
        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          Interactive 3D Digital Twin
        </p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Drag to orbit · Scroll to zoom · Click body zone
        </p>
      </div>

      {/* Collapsible Unified Bottom Control Dock */}
      <div className="absolute bottom-4 left-1/2 z-10 -translate-x-1/2 max-w-[min(860px,94%)]">
        <div className="flex justify-center mb-1.5">
          <button
            type="button"
            onClick={() => setDockCollapsed(!dockCollapsed)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 shadow-sm"
          >
            {dockCollapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            <span>{dockCollapsed ? 'Show Controls' : 'Hide Controls'}</span>
          </button>
        </div>

        {!dockCollapsed && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 p-1.5 shadow-lg">
            {(
              [
                { id: 'overview', label: 'Full Body' },
                { id: 'cardiovascular', label: 'Heart Rate' },
                { id: 'respiratory', label: 'SpO2 & Recovery' },
                { id: 'mobility', label: 'Steps & Mobility' },
                { id: 'metabolism', label: 'Calories & Core' },
              ] as Array<{ id: TwinZone; label: string }>
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => onSelectZone(btn.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeZone === btn.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {btn.label}
              </button>
            ))}
            <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-1" />
            <button
              type="button"
              onClick={() => setAutoRotate(!autoRotate)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                autoRotate
                  ? 'bg-slate-900 dark:bg-cyan-500 text-white dark:text-slate-950'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {autoRotate ? 'Spin On' : 'Spin Off'}
            </button>
            <button
              type="button"
              onClick={() => {
                onSelectZone('overview');
                cameraTransitionRef.current = true;
              }}
              aria-label="Reset camera view"
              className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
