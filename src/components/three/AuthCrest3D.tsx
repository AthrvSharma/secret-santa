"use client";

import React, { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { Environment, Float, Lightformer } from "@react-three/drei";
import { CanvasShell } from "./CanvasShell";
import { useDeviceCapability } from "./useDeviceCapability";

function VaultSealEmblem({ reduced }: { reduced: boolean }) {
  const groupRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);

  const starShape = useMemo(() => {
    const s = new THREE.Shape();
    const spikes = 8;
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? 0.34 : 0.13;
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
        state.pointer.x * 0.32 + Math.sin(t * 0.55) * 0.22,
        4.5,
        delta
      );
      groupRef.current.rotation.x = THREE.MathUtils.damp(
        groupRef.current.rotation.x,
        -state.pointer.y * 0.18 + 0.08,
        4.5,
        delta
      );
    }
    if (ringRef.current) {
      ringRef.current.rotation.z = t * 0.38;
    }
  });

  return (
    <group ref={groupRef}>
      <Float speed={reduced ? 0 : 1.5} floatIntensity={reduced ? 0 : 0.15}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.56, 0.59, 0.09, 40]} />
          <meshPhysicalMaterial
            color="#9E1621"
            roughness={0.16}
            clearcoat={0.95}
            clearcoatRoughness={0.1}
          />
        </mesh>

        <mesh position={[0, 0, 0.05]}>
          <torusGeometry args={[0.42, 0.022, 14, 44]} />
          <meshStandardMaterial
            color="#F9E08D"
            emissive="#B8831A"
            emissiveIntensity={0.28}
            metalness={0.78}
            roughness={0.2}
          />
        </mesh>

        <mesh position={[0, 0, 0.04]}>
          <extrudeGeometry
            args={[
              starShape,
              {
                depth: 0.035,
                bevelEnabled: true,
                bevelSize: 0.01,
                bevelThickness: 0.012,
                bevelSegments: 2,
              },
            ]}
          />
          <meshStandardMaterial
            color="#FCE69E"
            emissive="#C0891E"
            emissiveIntensity={0.34}
            metalness={0.75}
            roughness={0.18}
          />
        </mesh>

        <mesh ref={ringRef} rotation={[0.45, 0.3, 0]}>
          <torusGeometry args={[0.84, 0.015, 12, 56]} />
          <meshStandardMaterial
            color="#E6BE58"
            emissive="#966A12"
            emissiveIntensity={0.25}
            metalness={0.88}
            roughness={0.2}
          />
        </mesh>
      </Float>
    </group>
  );
}

export function AuthCrest3D({ fallback }: { fallback: React.ReactNode }) {
  const { reduced } = useDeviceCapability();

  return (
    <CanvasShell
      className="w-32 h-32 sm:w-36 sm:h-36 shrink-0"
      camera={{ position: [0, 0, 3.4], fov: 32 }}
      shadows={false}
      eager
      allowOnLowCapability={false}
      fallback={fallback}
    >
      <ambientLight intensity={0.5} />
      <pointLight position={[3, 3, 4]} intensity={1.8} color="#FFF3D1" />
      <Environment resolution={128}>
        <Lightformer
          form="ring"
          intensity={2.2}
          color="#FFF2CC"
          position={[-2, 3, 4]}
          scale={[6, 6, 1]}
          target={[0, 0, 0]}
        />
      </Environment>
      <VaultSealEmblem reduced={reduced} />
    </CanvasShell>
  );
}
