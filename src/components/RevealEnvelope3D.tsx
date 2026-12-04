"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";
import {
  ContactShadows,
  Environment,
  Float,
  Lightformer,
  OrbitControls,
  RoundedBox,
} from "@react-three/drei";
import { usePrefersReducedMotion } from "./KineticText";
import { WebGLErrorBoundary, canUseWebGL } from "./WebGLErrorBoundary";

interface RevealEnvelope3DProps {
  cracked: boolean;
  holdProgress: number;
  onActivate: () => void;
  fallback: React.ReactNode;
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
  const cardRef = useRef<THREE.Mesh>(null);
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
    if (rootRef.current && !reduced) {
      const targetRotY = state.pointer.x * 0.22;
      const targetRotX = -state.pointer.y * 0.14 + 0.12;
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
      const targetOpen = cracked ? -2.25 : hovered ? -0.1 : 0;
      flapRef.current.rotation.x = THREE.MathUtils.damp(
        flapRef.current.rotation.x,
        targetOpen,
        6,
        delta
      );
    }

    if (cardRef.current) {
      const targetCardY = cracked ? 0.62 : 0;
      cardRef.current.position.y = THREE.MathUtils.damp(
        cardRef.current.position.y,
        targetCardY,
        5.5,
        delta
      );
    }

    if (sealRef.current) {
      const s = cracked ? 0.01 : 1 + holdProgress * 0.14 + (hovered ? 0.05 : 0);
      sealRef.current.scale.setScalar(
        THREE.MathUtils.damp(sealRef.current.scale.x, s, 8, delta)
      );
    }
  });

  return (
    <>
      <Float
        speed={reduced ? 0 : 1.4}
        rotationIntensity={reduced ? 0 : 0.06}
        floatIntensity={reduced ? 0 : 0.12}
      >
        <group
          ref={rootRef}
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
          {/* Ivory Cotton Envelope Body */}
          <RoundedBox
            args={[2.42, 1.56, 0.09]}
            radius={0.04}
            smoothness={4}
            castShadow
            receiveShadow
          >
            <meshPhysicalMaterial
              color="#FFFFFF"
              roughness={0.52}
              sheen={0.45}
              clearcoat={0.08}
            />
          </RoundedBox>

          {/* Subtle Gold Foil Rim */}
          <RoundedBox args={[2.45, 1.59, 0.05]} radius={0.045} smoothness={4}>
            <meshStandardMaterial
              color="#ECC35D"
              emissive="#8F6314"
              emissiveIntensity={0.2}
              metalness={0.58}
              roughness={0.22}
            />
          </RoundedBox>

          {/* Inner Golden Match Card that Slides Up on Break */}
          <mesh ref={cardRef} position={[0, 0, 0.015]}>
            <boxGeometry args={[2.12, 1.28, 0.03]} />
            <meshPhysicalMaterial
              color="#FBF1D4"
              emissive="#D49B27"
              emissiveIntensity={cracked ? 0.35 : 0}
              roughness={0.35}
              metalness={0.2}
            />
          </mesh>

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
            <group ref={sealRef} position={[0, -0.78, 0.055]}>
              <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.28, 0.3, 0.06, 40]} />
                <meshPhysicalMaterial
                  color="#9E1621"
                  roughness={0.16}
                  clearcoat={0.95}
                  clearcoatRoughness={0.1}
                  emissive="#9E1621"
                  emissiveIntensity={holdProgress * 0.65}
                />
              </mesh>
              <mesh position={[0, 0, 0.035]}>
                <torusGeometry args={[0.19, 0.018, 16, 40]} />
                <meshStandardMaterial
                  color="#F9E08D"
                  emissive="#B8831A"
                  emissiveIntensity={0.24}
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
                  emissiveIntensity={0.28}
                  metalness={0.55}
                  roughness={0.18}
                />
              </mesh>
            </group>
          </group>
        </group>
      </Float>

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
  const reduced = usePrefersReducedMotion();
  const [webglReady, setWebglReady] = useState(false);

  useEffect(() => {
    setWebglReady(canUseWebGL());
  }, []);

  if (!webglReady) {
    return <>{fallback}</>;
  }

  return (
    <div
      className="relative w-full max-w-[440px] h-[270px] sm:h-[300px] select-none"
      style={{ touchAction: "pan-y" }}
    >
      <WebGLErrorBoundary fallback={fallback}>
        <Canvas
          shadows="percentage"
          dpr={[1, 2]}
          camera={{ position: [0, 0.25, 5.4], fov: 26 }}
          gl={{
            alpha: true,
            antialias: true,
            powerPreference: "high-performance",
          }}
        >
          <ambientLight intensity={0.5} />
          <directionalLight
            position={[-4, 6, 5]}
            intensity={2.0}
            color="#FFF7E8"
            castShadow
          />
          <directionalLight
            position={[4, 2, -4]}
            intensity={1.0}
            color="#CFE6FC"
          />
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
        </Canvas>
      </WebGLErrorBoundary>
    </div>
  );
}
