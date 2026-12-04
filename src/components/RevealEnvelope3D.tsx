"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import {
  ContactShadows,
  Environment,
  Float,
  Instance,
  Instances,
  Lightformer,
  OrbitControls,
  RoundedBox,
} from "@react-three/drei";
import { CanvasShell } from "./three/CanvasShell";
import { useDeviceCapability } from "./three/useDeviceCapability";

interface RevealEnvelope3DProps {
  cracked: boolean;
  holdProgress: number;
  onActivate: () => void;
  fallback: React.ReactNode;
}

const SEAL_SPARKS = Array.from({ length: 32 }, (_, i) => {
  const angle = (i / 32) * Math.PI * 2 + (i % 3) * 0.2;
  const speed = 1.0 + ((i * 7) % 8) * 0.22;
  const zSpeed = 0.6 + ((i * 11) % 6) * 0.16;
  return {
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed + 0.4,
    vz: zSpeed,
    scale: 0.025 + ((i * 5) % 4) * 0.008,
  };
});

const AMBIENT_SPARKLES = Array.from({ length: 18 }, (_, i) => ({
  angle: (i / 18) * Math.PI * 2,
  r: 1.45 + (i % 4) * 0.2,
  y: (((i * 7) % 11) - 5) * 0.14,
  scale: 0.016 + (i % 3) * 0.006,
}));

function SealShatterSparks({
  cracked,
  reduced,
}: {
  cracked: boolean;
  reduced: boolean;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const lifeRef = useRef(0);
  const prevCracked = useRef(false);

  useEffect(() => {
    if (cracked && !prevCracked.current) {
      lifeRef.current = 0.001;
    }
    prevCracked.current = cracked;
  }, [cracked]);

  useFrame((_, delta) => {
    if (!meshRef.current) return;
    if (reduced || lifeRef.current <= 0) {
      for (let i = 0; i < SEAL_SPARKS.length; i++) {
        dummy.scale.setScalar(0.0001);
        dummy.updateMatrix();
        meshRef.current.setMatrixAt(i, dummy.matrix);
      }
      meshRef.current.instanceMatrix.needsUpdate = true;
      return;
    }

    lifeRef.current += delta * 1.1;
    const t = lifeRef.current;
    if (t >= 1.25) lifeRef.current = 0;
    const fade = Math.max(0, 1 - t / 1.25);

    SEAL_SPARKS.forEach((s, i) => {
      dummy.position.set(
        s.vx * t,
        s.vy * t - 0.7 * t * t,
        0.16 + s.vz * t
      );
      dummy.rotation.set(t * 5 + i, t * 3.8, i);
      dummy.scale.setScalar(Math.max(0.0001, s.scale * fade * 1.4));
      dummy.updateMatrix();
      meshRef.current!.setMatrixAt(i, dummy.matrix);
    });
    meshRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, SEAL_SPARKS.length]}>
      <octahedronGeometry args={[1, 0]} />
      <meshStandardMaterial
        color="#FCE69E"
        emissive="#F6B93B"
        emissiveIntensity={1.6}
        metalness={0.85}
        roughness={0.18}
      />
    </instancedMesh>
  );
}

function EnvelopeCameraRig({
  cracked,
  holdProgress,
  reduced,
}: {
  cracked: boolean;
  holdProgress: number;
  reduced: boolean;
}) {
  const { camera } = useThree();
  useFrame((_, delta) => {
    if (reduced) return;
    const targetZ = cracked ? 5.65 : 6.05 - holdProgress * 0.25;
    const targetY = cracked ? 0.56 : 0.28;
    camera.position.z = THREE.MathUtils.damp(camera.position.z, targetZ, 5, delta);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, targetY, 5, delta);
  });
  return null;
}

function EnvelopeAssembly({
  cracked,
  holdProgress,
  onActivate,
  reduced,
}: {
  cracked: boolean;
  holdProgress: number;
  onActivate: () => void;
  reduced: boolean;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const flapRef = useRef<THREE.Group>(null);
  const sealRef = useRef<THREE.Group>(null);
  const ribbonRef = useRef<THREE.Mesh>(null);
  const cardRef = useRef<THREE.Group>(null);
  const innerLightRef = useRef<THREE.PointLight>(null);
  const chargeRingRef = useRef<THREE.Mesh>(null);
  const sparklesRef = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);

  const flapShape = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-1.18, 0);
    s.lineTo(1.18, 0);
    s.lineTo(0, -0.84);
    s.closePath();
    return s;
  }, []);

  const starShape = useMemo(() => {
    const s = new THREE.Shape();
    const spikes = 8;
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? 0.135 : 0.055;
      const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) s.moveTo(x, y);
      else s.lineTo(x, y);
    }
    s.closePath();
    return s;
  }, []);

  useEffect(() => {
    document.body.style.cursor = hovered ? "pointer" : "auto";
    return () => {
      document.body.style.cursor = "auto";
    };
  }, [hovered]);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;

    if (rootRef.current && !reduced) {
      const tremor = holdProgress > 0 && !cracked ? Math.sin(t * 48) * 0.015 * holdProgress : 0;
      const targetRotY = state.pointer.x * 0.24 + tremor;
      const targetRotX = -state.pointer.y * 0.14 + 0.12 - (cracked ? 0.08 : 0);
      rootRef.current.rotation.y = THREE.MathUtils.damp(
        rootRef.current.rotation.y,
        targetRotY,
        5,
        delta
      );
      rootRef.current.rotation.x = THREE.MathUtils.damp(
        rootRef.current.rotation.x,
        targetRotX,
        5,
        delta
      );
    }

    if (flapRef.current) {
      const targetOpen = cracked ? -2.35 : hovered ? -0.14 : -holdProgress * 0.18;
      flapRef.current.rotation.x = THREE.MathUtils.damp(
        flapRef.current.rotation.x,
        targetOpen,
        6.2,
        delta
      );
    }

    if (cardRef.current) {
      const targetCardY = cracked ? 0.62 : holdProgress * 0.08;
      const targetCardZ = cracked ? 0.08 : 0.015;
      cardRef.current.position.y = THREE.MathUtils.damp(
        cardRef.current.position.y,
        targetCardY,
        5.5,
        delta
      );
      cardRef.current.position.z = THREE.MathUtils.damp(
        cardRef.current.position.z,
        targetCardZ,
        5.5,
        delta
      );
    }

    if (ribbonRef.current) {
      const ribbonScale = cracked ? 0.001 : 1;
      ribbonRef.current.scale.x = THREE.MathUtils.damp(
        ribbonRef.current.scale.x,
        ribbonScale,
        8,
        delta
      );
    }

    if (sealRef.current) {
      const s = cracked ? 0.001 : 1 + holdProgress * 0.18 + (hovered ? 0.06 : 0);
      sealRef.current.scale.setScalar(
        THREE.MathUtils.damp(sealRef.current.scale.x, s, 9, delta)
      );
    }

    if (chargeRingRef.current) {
      const ringScale = cracked ? 1.85 : 0.8 + holdProgress * 0.55;
      chargeRingRef.current.scale.setScalar(
        THREE.MathUtils.damp(chargeRingRef.current.scale.x, ringScale, 8, delta)
      );
      chargeRingRef.current.rotation.z = t * 1.8;
    }

    if (innerLightRef.current) {
      const targetIntensity = cracked ? 4.2 : holdProgress * 1.6 + (hovered ? 0.5 : 0);
      innerLightRef.current.intensity = THREE.MathUtils.damp(
        innerLightRef.current.intensity,
        targetIntensity,
        6,
        delta
      );
    }

    if (sparklesRef.current && !reduced) {
      sparklesRef.current.rotation.y = t * (cracked ? 0.55 : 0.18);
    }
  });

  return (
    <>
      <EnvelopeCameraRig cracked={cracked} holdProgress={holdProgress} reduced={reduced} />

      <Float
        speed={reduced ? 0 : 1.4}
        rotationIntensity={reduced ? 0 : 0.06}
        floatIntensity={reduced ? 0 : 0.12}
      >
        <group
          ref={rootRef}
          position={[0, -0.14, 0]}
          rotation={[0.12, 0, 0]}
          onClick={(e) => {
            e.stopPropagation();
            onActivate();
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            setHovered(true);
          }}
          onPointerOut={() => setHovered(false)}
        >
          <SealShatterSparks cracked={cracked} reduced={reduced} />

          {/* Warm Reveal Core Light */}
          <pointLight
            ref={innerLightRef}
            position={[0, 0.35, 0.4]}
            color="#FFD673"
            intensity={0}
            distance={3.5}
          />

          {/* Ivory Cotton Envelope Body */}
          <RoundedBox
            args={[2.42, 1.56, 0.09]}
            radius={0.04}
            smoothness={6}
            castShadow
            receiveShadow
          >
            <meshPhysicalMaterial
              color="#FFFFFF"
              roughness={0.5}
              sheen={0.45}
              clearcoat={0.1}
            />
          </RoundedBox>

          {/* Subtle Gold Foil Rim */}
          <RoundedBox args={[2.45, 1.59, 0.05]} radius={0.045} smoothness={4}>
            <meshStandardMaterial
              color="#ECC35D"
              emissive="#8F6314"
              emissiveIntensity={0.22}
              metalness={0.62}
              roughness={0.22}
            />
          </RoundedBox>

          {/* Crimson Satin Belly-Band Ribbon (parts when unsealing) */}
          <mesh ref={ribbonRef} position={[0, 0, 0.052]} castShadow>
            <boxGeometry args={[0.24, 1.6, 0.024]} />
            <meshPhysicalMaterial
              color="#9E1621"
              roughness={0.26}
              sheen={0.8}
              sheenColor="#E6646E"
              clearcoat={0.5}
            />
          </mesh>

          {/* Inner Golden Match Card + Embossed Star Crest that Slides Up on Break */}
          <group ref={cardRef} position={[0, 0, 0.015]}>
            <RoundedBox args={[2.14, 1.3, 0.036]} radius={0.03} smoothness={4}>
              <meshPhysicalMaterial
                color="#FBF1D4"
                emissive="#D49B27"
                emissiveIntensity={cracked ? 0.55 : holdProgress * 0.15}
                roughness={0.28}
                metalness={0.35}
                clearcoat={0.4}
              />
            </RoundedBox>
            <mesh position={[0, 0.34, 0.025]} scale={0.95}>
              <extrudeGeometry
                args={[
                  starShape,
                  {
                    depth: 0.014,
                    bevelEnabled: true,
                    bevelSize: 0.004,
                    bevelThickness: 0.005,
                    bevelSegments: 2,
                  },
                ]}
              />
              <meshStandardMaterial
                color="#9E1621"
                emissive="#9E1621"
                emissiveIntensity={cracked ? 0.45 : 0.1}
                roughness={0.22}
                metalness={0.3}
              />
            </mesh>
          </group>

          {/* Hinged Top Triangular Flap */}
          <group ref={flapRef} position={[0, 0.77, 0.055]}>
            <mesh castShadow>
              <extrudeGeometry
                args={[
                  flapShape,
                  {
                    depth: 0.025,
                    bevelEnabled: true,
                    bevelSize: 0.015,
                    bevelThickness: 0.015,
                    bevelSegments: 3,
                  },
                ]}
              />
              <meshPhysicalMaterial
                color="#F8FAFC"
                roughness={0.48}
                sheen={0.35}
                clearcoat={0.12}
              />
            </mesh>

            {/* Interactive Glossy Crimson Wax Seal on Flap Tip */}
            <group ref={sealRef} position={[0, -0.78, 0.062]}>
              <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.28, 0.3, 0.06, 40]} />
                <meshPhysicalMaterial
                  color="#9E1621"
                  roughness={0.16}
                  clearcoat={0.95}
                  clearcoatRoughness={0.1}
                  emissive="#9E1621"
                  emissiveIntensity={holdProgress * 0.85}
                />
              </mesh>
              <mesh position={[0, 0, 0.035]}>
                <torusGeometry args={[0.19, 0.018, 16, 40]} />
                <meshStandardMaterial
                  color="#F9E08D"
                  emissive="#B8831A"
                  emissiveIntensity={0.28 + holdProgress * 0.6}
                  metalness={0.56}
                  roughness={0.2}
                />
              </mesh>
              <mesh position={[0, 0, 0.025]} castShadow>
                <extrudeGeometry
                  args={[
                    starShape,
                    {
                      depth: 0.022,
                      bevelEnabled: true,
                      bevelSize: 0.006,
                      bevelThickness: 0.008,
                      bevelSegments: 2,
                    },
                  ]}
                />
                <meshStandardMaterial
                  color="#FCE69E"
                  emissive="#C0891E"
                  emissiveIntensity={0.34 + holdProgress * 0.55}
                  metalness={0.55}
                  roughness={0.18}
                />
              </mesh>
              {/* Hold-Charge Luminous Halo Ring */}
              <mesh ref={chargeRingRef} position={[0, 0, 0.04]} scale={0.8}>
                <torusGeometry args={[0.35, 0.014, 12, 48]} />
                <meshStandardMaterial
                  color="#FCE69E"
                  emissive="#F6B93B"
                  emissiveIntensity={0.4 + holdProgress * 1.4}
                  transparent
                  opacity={holdProgress > 0.02 || hovered ? 0.92 : 0.28}
                  metalness={0.85}
                  roughness={0.18}
                />
              </mesh>
            </group>
          </group>
        </group>
      </Float>

      {/* Ambient Sparkle Motes */}
      <group ref={sparklesRef}>
        <Instances limit={AMBIENT_SPARKLES.length}>
          <octahedronGeometry args={[1, 0]} />
          <meshStandardMaterial
            color="#F6CE73"
            emissive="#F6CE73"
            emissiveIntensity={1.4}
            roughness={0.2}
          />
          {AMBIENT_SPARKLES.map((s, idx) => (
            <Instance
              key={idx}
              position={[Math.cos(s.angle) * s.r, s.y, Math.sin(s.angle) * s.r * 0.45]}
              scale={s.scale}
            />
          ))}
        </Instances>
      </group>

      <ContactShadows
        position={[0, -1.12, 0]}
        opacity={0.32}
        scale={6}
        blur={2.4}
        far={3}
        frames={reduced ? 1 : 2}
        color="#0D2018"
      />
    </>
  );
}

export function RevealEnvelope3D({
  cracked,
  holdProgress,
  onActivate,
  fallback,
}: RevealEnvelope3DProps) {
  const { reduced } = useDeviceCapability();

  return (
    <div className="w-full max-w-[480px] flex flex-col items-center gap-1.5">
      <CanvasShell
        className="w-full h-[290px] sm:h-[330px]"
        camera={{ position: [0, 0.28, 6.05], fov: 28 }}
        eager
        fallback={fallback}
      >
      <ambientLight intensity={0.5} />
      <directionalLight
        position={[-4, 6, 5]}
        intensity={2.0}
        color="#FFF7E8"
        castShadow
      />
      <directionalLight position={[4, 2, -4]} intensity={1.0} color="#CFE6FC" />
      <Environment resolution={256}>
        <Lightformer
          form="rect"
          intensity={2.3}
          color="#FFF4DD"
          position={[-4, 5, 4]}
          scale={[8, 5, 1]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={2.1}
          color="#FFF6E2"
          position={[0, 1.5, 6]}
          scale={[10, 6, 1]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={2.0}
          color="#D4ECFF"
          position={[5, 2, -4]}
          scale={[4, 7, 1]}
          target={[0, 0, 0]}
        />
      </Environment>

      <EnvelopeAssembly
        cracked={cracked}
        holdProgress={holdProgress}
        onActivate={onActivate}
        reduced={reduced}
      />

      <OrbitControls
        makeDefault
        enableZoom={false}
        enablePan={false}
        enableDamping
        dampingFactor={0.08}
        minPolarAngle={Math.PI / 2.8}
        maxPolarAngle={Math.PI / 1.85}
        minAzimuthAngle={-Math.PI / 4}
        maxAzimuthAngle={Math.PI / 4}
      />
      </CanvasShell>
      <div className="px-3 py-0.5 rounded-full bg-white/85 border border-light-outline-variant/80 font-mono text-[10.5px] text-frost-secondary whitespace-nowrap">
        Drag to inspect · Click seal to unwrap
      </div>
    </div>
  );
}
