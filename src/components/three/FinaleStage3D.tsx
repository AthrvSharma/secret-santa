"use client";

import React, { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { Environment, Float, Lightformer } from "@react-three/drei";
import { CanvasShell } from "./CanvasShell";
import { useDeviceCapability } from "./useDeviceCapability";

function NorthStarAssembly({ reduced }: { reduced: boolean }) {
  const groupRef = useRef<THREE.Group>(null);
  const outerRingRef = useRef<THREE.Mesh>(null);
  const innerRingRef = useRef<THREE.Mesh>(null);

  const starShape = useMemo(() => {
    const s = new THREE.Shape();
    const spikes = 8;
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? 0.42 : 0.15;
      const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) s.moveTo(x, y);
      else s.lineTo(x, y);
    }
    s.closePath();
    return s;
  }, []);

  useFrame((state, delta) => {
    if (reduced) return;
    const t = state.clock.elapsedTime;
    if (groupRef.current) {
      groupRef.current.rotation.y = THREE.MathUtils.damp(
        groupRef.current.rotation.y,
        state.pointer.x * 0.35 + Math.sin(t * 0.5) * 0.2,
        4,
        delta
      );
      groupRef.current.rotation.x = THREE.MathUtils.damp(
        groupRef.current.rotation.x,
        -state.pointer.y * 0.18,
        4,
        delta
      );
    }
    if (outerRingRef.current) {
      outerRingRef.current.rotation.y = t * 0.4;
      outerRingRef.current.rotation.x = 0.42 + Math.sin(t * 0.6) * 0.1;
    }
    if (innerRingRef.current) {
      innerRingRef.current.rotation.y = -t * 0.55;
      innerRingRef.current.rotation.z = 0.6;
    }
  });

  return (
    <group ref={groupRef}>
      <Float speed={reduced ? 0 : 1.7} floatIntensity={reduced ? 0 : 0.18}>
        {/* Crimson Wax Backing Disc */}
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.58, 0.6, 0.08, 40]} />
          <meshPhysicalMaterial
            color="#9E1621"
            roughness={0.18}
            clearcoat={0.95}
            clearcoatRoughness={0.1}
          />
        </mesh>

        {/* Extruded Brushed-Gold North Star Crest */}
        <mesh position={[0, 0, 0.035]}>
          <extrudeGeometry
            args={[
              starShape,
              {
                depth: 0.045,
                bevelEnabled: true,
                bevelSize: 0.012,
                bevelThickness: 0.015,
                bevelSegments: 3,
              },
            ]}
          />
          <meshStandardMaterial
            color="#F8DE88"
            emissive="#C0891E"
            emissiveIntensity={0.32}
            metalness={0.78}
            roughness={0.18}
          />
        </mesh>

        {/* Counter-Rotating Brass & Pine Celestial Rings */}
        <mesh ref={outerRingRef}>
          <torusGeometry args={[0.92, 0.018, 14, 60]} />
          <meshStandardMaterial color="#D49B27" metalness={0.88} roughness={0.2} />
        </mesh>
        <mesh ref={innerRingRef}>
          <torusGeometry args={[0.78, 0.014, 12, 52]} />
          <meshStandardMaterial color="#255943" metalness={0.6} roughness={0.28} />
        </mesh>
      </Float>
    </group>
  );
}

export function FinaleStage3D({ fallback }: { fallback: React.ReactNode }) {
  const { reduced } = useDeviceCapability();

  return (
    <CanvasShell
      className="w-44 h-44 sm:w-52 sm:h-52 mx-auto"
      camera={{ position: [0, 0, 3.6], fov: 32 }}
      shadows={false}
      allowOnLowCapability={false}
      fallback={fallback}
    >
      <ambientLight intensity={0.55} />
      <directionalLight position={[-3, 5, 4]} intensity={1.9} color="#FFF7E8" />
      <Environment resolution={128}>
        <Lightformer
          form="rect"
          intensity={2.4}
          color="#FFF5DF"
          position={[-3, 4, 4]}
          scale={[6, 5, 1]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="circle"
          intensity={1.6}
          color="#CFE8FF"
          position={[4, 2, -4]}
          scale={[4, 4, 1]}
          target={[0, 0, 0]}
        />
      </Environment>
      <NorthStarAssembly reduced={reduced} />
    </CanvasShell>
  );
}
