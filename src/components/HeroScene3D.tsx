"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";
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
import { usePrefersReducedMotion } from "./KineticText";
import { WebGLErrorBoundary, canUseWebGL } from "./WebGLErrorBoundary";

interface HeroScene3DProps {
  onInteract?: () => void;
  fallback: React.ReactNode;
}

const SPARKLE_SEEDS = Array.from({ length: 28 }, (_, i) => {
  const angle = (i / 28) * Math.PI * 2;
  const radius = 1.45 + ((i * 7) % 10) * 0.11;
  const y = (((i * 13) % 17) - 8) * 0.14;
  const speed = 0.22 + ((i * 3) % 5) * 0.06;
  const scale = 0.02 + ((i * 5) % 4) * 0.008;
  return { angle, radius, y, speed, scale };
});

/**
 * Custom GLSL Frost-Gold Aura Shader Ring sitting gently beneath the 3D gift stage.
 * Uses pure clamped inputs to guarantee zero NaN pixels in the HDR bloom composer.
 */
function FrostAuraShaderPlane({ hovered }: { hovered: boolean }) {
  const matRef = useRef<THREE.ShaderMaterial>(null);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uHover: { value: 0 },
      uGold: { value: new THREE.Color("#D49B27") },
      uIce: { value: new THREE.Color("#D6E6F4") },
    }),
    []
  );

  useFrame((state, delta) => {
    if (!matRef.current) return;
    matRef.current.uniforms.uTime.value = state.clock.elapsedTime;
    matRef.current.uniforms.uHover.value = THREE.MathUtils.damp(
      matRef.current.uniforms.uHover.value,
      hovered ? 1 : 0,
      5,
      delta
    );
  });

  return (
    <mesh position={[0, -1.24, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[4.4, 4.4, 1, 1]} />
      <shaderMaterial
        ref={matRef}
        transparent
        depthWrite={false}
        uniforms={uniforms}
        vertexShader={`
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `}
        fragmentShader={`
          uniform float uTime;
          uniform float uHover;
          uniform vec3 uGold;
          uniform vec3 uIce;
          varying vec2 vUv;
          void main() {
            vec2 p = (vUv - 0.5) * 2.0;
            float r = length(p);
            float ring1 = smoothstep(0.06, 0.0, abs(r - (0.58 + sin(uTime * 1.1) * 0.02)));
            float ring2 = smoothstep(0.08, 0.0, abs(r - (0.82 + cos(uTime * 0.8) * 0.02)));
            float centerGlow = smoothstep(0.92, 0.0, r) * 0.28;
            float radialMask = smoothstep(1.0, 0.25, r);
            vec3 col = mix(uIce, uGold, clamp(ring1 * 0.85 + uHover * 0.35, 0.0, 1.0));
            float alpha = (ring1 * (0.28 + uHover * 0.25) + ring2 * 0.16 + centerGlow) * radialMask;
            gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.65));
          }
        `}
      />
    </mesh>
  );
}

function SparkleDustField({ active }: { active: boolean }) {
  const groupRef = useRef<THREE.Group>(null);

  useFrame((state, delta) => {
    if (!groupRef.current) return;
    groupRef.current.rotation.y += delta * (active ? 0.32 : 0.12);
    groupRef.current.position.y = Math.sin(state.clock.elapsedTime * 0.9) * 0.06;
  });

  return (
    <group ref={groupRef}>
      <Instances limit={SPARKLE_SEEDS.length}>
        <octahedronGeometry args={[1, 0]} />
        <meshStandardMaterial
          color="#F6CE73"
          emissive="#F6CE73"
          emissiveIntensity={1.6}
          roughness={0.2}
          metalness={0.8}
        />
        {SPARKLE_SEEDS.map((s, idx) => (
          <Instance
            key={idx}
            position={[
              Math.cos(s.angle) * s.radius,
              s.y,
              Math.sin(s.angle) * s.radius,
            ]}
            scale={s.scale}
          />
        ))}
      </Instances>
    </group>
  );
}

function AtelierGiftStage({
  onInteract,
  reduced,
}: {
  onInteract?: () => void;
  reduced: boolean;
}) {
  const stageGroupRef = useRef<THREE.Group>(null);
  const lidGroupRef = useRef<THREE.Group>(null);
  const innerGlowRef = useRef<THREE.MeshStandardMaterial>(null);
  const innerLightRef = useRef<THREE.PointLight>(null);
  const envelopeGroupRef = useRef<THREE.Group>(null);
  const crystalRef = useRef<THREE.Mesh>(null);
  const goldPrismRef = useRef<THREE.Mesh>(null);

  const [hovered, setHovered] = useState(false);
  const [opened, setOpened] = useState(false);

  useEffect(() => {
    document.body.style.cursor = hovered ? "pointer" : "auto";
    return () => {
      document.body.style.cursor = "auto";
    };
  }, [hovered]);

  useFrame((state, delta) => {
    if (reduced) return;
    const t = state.clock.elapsedTime;

    if (stageGroupRef.current) {
      // Gentle pointer-reactive spring tilt + organic levitation
      const targetRotY = state.pointer.x * 0.24 - 0.32;
      const targetRotX = -state.pointer.y * 0.12 + 0.16;
      stageGroupRef.current.rotation.y = THREE.MathUtils.damp(
        stageGroupRef.current.rotation.y,
        targetRotY,
        4.2,
        delta
      );
      stageGroupRef.current.rotation.x = THREE.MathUtils.damp(
        stageGroupRef.current.rotation.x,
        targetRotX,
        4.2,
        delta
      );
    }

    if (lidGroupRef.current) {
      const targetLidY = opened ? 0.44 : hovered ? 0.1 : 0;
      const targetLidRotZ = opened ? -0.18 : hovered ? -0.04 : 0;
      const targetLidRotX = opened ? -0.14 : 0;
      lidGroupRef.current.position.y = THREE.MathUtils.damp(
        lidGroupRef.current.position.y,
        0.54 + targetLidY,
        6.5,
        delta
      );
      lidGroupRef.current.rotation.z = THREE.MathUtils.damp(
        lidGroupRef.current.rotation.z,
        targetLidRotZ,
        6.5,
        delta
      );
      lidGroupRef.current.rotation.x = THREE.MathUtils.damp(
        lidGroupRef.current.rotation.x,
        targetLidRotX,
        6.5,
        delta
      );
    }

    if (innerGlowRef.current) {
      const targetEmissive = opened ? 1.8 : hovered ? 0.9 : 0.25;
      innerGlowRef.current.emissiveIntensity = THREE.MathUtils.damp(
        innerGlowRef.current.emissiveIntensity,
        targetEmissive,
        5.5,
        delta
      );
    }

    if (innerLightRef.current) {
      const targetPower = opened ? 3.5 : hovered ? 1.4 : 0.3;
      innerLightRef.current.intensity = THREE.MathUtils.damp(
        innerLightRef.current.intensity,
        targetPower,
        5.5,
        delta
      );
    }

    if (envelopeGroupRef.current) {
      envelopeGroupRef.current.position.y = -0.14 + Math.sin(t * 1.4 + 0.8) * 0.05;
      envelopeGroupRef.current.rotation.z =
        0.16 + Math.cos(t * 1.1) * 0.025 + (hovered ? 0.04 : 0);
    }

    if (crystalRef.current) {
      crystalRef.current.rotation.y = t * 0.35;
      crystalRef.current.rotation.x = Math.sin(t * 0.5) * 0.22;
    }
    if (goldPrismRef.current) {
      goldPrismRef.current.rotation.y = -t * 0.28;
    }
  });

  function handleGiftClick() {
    setOpened((v) => !v);
    onInteract?.();
  }

  return (
    <>
      <group ref={stageGroupRef} rotation={[0.16, -0.32, 0]}>
        {/* Main Luxury Pine-and-Ivory Wrapped Gift Parcel */}
        <Float
          speed={reduced ? 0 : 1.5}
          rotationIntensity={reduced ? 0 : 0.08}
          floatIntensity={reduced ? 0 : 0.16}
        >
          <group
            position={[-0.25, -0.05, 0]}
            onClick={(e) => {
              e.stopPropagation();
              handleGiftClick();
            }}
            onPointerOver={(e) => {
              e.stopPropagation();
              setHovered(true);
            }}
            onPointerOut={() => setHovered(false)}
          >
            {/* Gift Box Base (Ivory Cotton Paper Finish) */}
            <RoundedBox
              args={[1.36, 1.02, 1.36]}
              radius={0.07}
              smoothness={6}
              position={[0, 0, 0]}
              castShadow
              receiveShadow
            >
              <meshPhysicalMaterial
                color="#FAF7F0"
                roughness={0.56}
                metalness={0.04}
                sheen={0.5}
                sheenColor="#FFFFFF"
                clearcoat={0.08}
              />
            </RoundedBox>

            {/* Warm Glowing Golden Surprise Core Inside Box + Real Interior Light */}
            <pointLight
              ref={innerLightRef}
              position={[0, 0.65, 0]}
              color="#FFD573"
              intensity={opened ? 3.5 : 0.3}
              distance={2.8}
            />
            <mesh position={[0, 0.44, 0]}>
              <boxGeometry args={[1.14, 0.18, 1.14]} />
              <meshStandardMaterial
                ref={innerGlowRef}
                color="#FFE599"
                emissive="#F6B93B"
                emissiveIntensity={opened ? 1.8 : 0.25}
                roughness={0.3}
              />
            </mesh>

            {/* Vertical Crimson Satin Ribbon Cross-Bands on Base */}
            <RoundedBox
              args={[1.385, 1.025, 0.22]}
              radius={0.02}
              smoothness={4}
              castShadow
            >
              <meshPhysicalMaterial
                color="#9E1621"
                roughness={0.28}
                metalness={0.08}
                sheen={0.75}
                sheenColor="#E6646E"
                clearcoat={0.45}
              />
            </RoundedBox>
            <RoundedBox
              args={[0.22, 1.025, 1.385]}
              radius={0.02}
              smoothness={4}
              castShadow
            >
              <meshPhysicalMaterial
                color="#9E1621"
                roughness={0.28}
                metalness={0.08}
                sheen={0.75}
                sheenColor="#E6646E"
                clearcoat={0.45}
              />
            </RoundedBox>

            {/* Articulated Deep Alpine Pine Velvet Lid + Satin Bow */}
            <group ref={lidGroupRef} position={[0, 0.54, 0]}>
              <RoundedBox
                args={[1.46, 0.26, 1.46]}
                radius={0.06}
                smoothness={6}
                castShadow
                receiveShadow
              >
                <meshPhysicalMaterial
                  color="#163B2C"
                  roughness={0.46}
                  metalness={0.05}
                  sheen={0.9}
                  sheenColor="#4A856D"
                />
              </RoundedBox>

              {/* Lid Ribbon Bands */}
              <RoundedBox
                args={[1.48, 0.275, 0.22]}
                radius={0.02}
                smoothness={4}
              >
                <meshPhysicalMaterial
                  color="#9E1621"
                  roughness={0.26}
                  sheen={0.75}
                  sheenColor="#E6646E"
                  clearcoat={0.5}
                />
              </RoundedBox>
              <RoundedBox
                args={[0.22, 0.275, 1.48]}
                radius={0.02}
                smoothness={4}
              >
                <meshPhysicalMaterial
                  color="#9E1621"
                  roughness={0.26}
                  sheen={0.75}
                  sheenColor="#E6646E"
                  clearcoat={0.5}
                />
              </RoundedBox>

              {/* Sculpted 4-Loop Satin Bow + Brass Center Ring */}
              <group position={[0, 0.22, 0]}>
                {[0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2].map((rot, idx) => (
                  <mesh
                    key={idx}
                    rotation={[0.38, rot, 0.25]}
                    position={[Math.sin(rot) * 0.2, 0.04, Math.cos(rot) * 0.2]}
                    castShadow
                  >
                    <torusGeometry args={[0.19, 0.052, 16, 40]} />
                    <meshPhysicalMaterial
                      color="#BA1E2C"
                      roughness={0.24}
                      sheen={0.8}
                      sheenColor="#FF9CA4"
                      clearcoat={0.55}
                    />
                  </mesh>
                ))}
                <mesh castShadow>
                  <sphereGeometry args={[0.11, 24, 24]} />
                  <meshPhysicalMaterial
                    color="#D49B27"
                    roughness={0.22}
                    metalness={0.9}
                  />
                </mesh>
              </group>
            </group>
          </group>
        </Float>

        {/* Companion Wax-Sealed Correspondence Folio */}
        <group
          ref={envelopeGroupRef}
          position={[1.08, -0.14, 0.56]}
          rotation={[-0.14, -0.35, 0.16]}
          onClick={(e) => {
            e.stopPropagation();
            handleGiftClick();
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            setHovered(true);
          }}
          onPointerOut={() => setHovered(false)}
        >
          <RoundedBox
            args={[1.18, 0.82, 0.06]}
            radius={0.03}
            smoothness={4}
            castShadow
            receiveShadow
          >
            <meshPhysicalMaterial
              color="#FFFFFF"
              roughness={0.5}
              sheen={0.4}
              clearcoat={0.1}
            />
          </RoundedBox>
          {/* Gold Border Trim */}
          <RoundedBox args={[1.2, 0.84, 0.035]} radius={0.035} smoothness={4}>
            <meshStandardMaterial color="#D49B27" metalness={0.85} roughness={0.25} />
          </RoundedBox>
          {/* Glossy Crimson Wax Seal Medallion */}
          <mesh position={[0, 0.02, 0.045]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.19, 0.21, 0.045, 36]} />
            <meshPhysicalMaterial
              color="#9E1621"
              roughness={0.18}
              clearcoat={0.95}
              clearcoatRoughness={0.12}
            />
          </mesh>
          {/* Embossed Gold Crest Ring on Wax Seal */}
          <mesh position={[0, 0.02, 0.072]}>
            <torusGeometry args={[0.12, 0.015, 16, 36]} />
            <meshStandardMaterial color="#F7DB8E" metalness={0.92} roughness={0.18} />
          </mesh>
        </group>

        {/* Optical Crystal Prism Cube (Left Foreground Refraction) */}
        <Float speed={reduced ? 0 : 2.1} floatIntensity={reduced ? 0 : 0.28}>
          <mesh ref={crystalRef} position={[-1.36, 0.62, 0.65]} castShadow>
            <octahedronGeometry args={[0.3, 0]} />
            <meshPhysicalMaterial
              color="#EAF5FF"
              transmission={0.9}
              ior={1.52}
              thickness={0.75}
              roughness={0.06}
              iridescence={0.45}
              attenuationColor="#CFE5F5"
              attenuationDistance={1.4}
            />
          </mesh>
        </Float>

        {/* Brushed Gold Ornament Sphere (Right Upper Accent) */}
        <Float speed={reduced ? 0 : 1.8} floatIntensity={reduced ? 0 : 0.22}>
          <mesh ref={goldPrismRef} position={[1.28, 0.82, -0.32]} castShadow>
            <icosahedronGeometry args={[0.24, 1]} />
            <meshPhysicalMaterial
              color="#DFAA3B"
              metalness={0.92}
              roughness={0.16}
              clearcoat={0.4}
            />
          </mesh>
        </Float>

        <SparkleDustField active={hovered || opened} />
      </group>

      <FrostAuraShaderPlane hovered={hovered || opened} />
      <ContactShadows
        position={[0, -1.25, 0]}
        opacity={0.36}
        scale={7.2}
        blur={2.5}
        far={3.5}
        frames={reduced ? 1 : 2}
        color="#0D2018"
      />
    </>
  );
}

export function HeroScene3D({ onInteract, fallback }: HeroScene3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  const [webglReady, setWebglReady] = useState(false);
  const [inView, setInView] = useState(true);

  useEffect(() => {
    setWebglReady(canUseWebGL());
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.05 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  if (!webglReady) {
    return <>{fallback}</>;
  }

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[380px] sm:h-[460px] lg:h-[500px] select-none"
      style={{ touchAction: "pan-y" }}
    >
      <WebGLErrorBoundary fallback={fallback}>
        <Canvas
          shadows="percentage"
          dpr={[1, 2]}
          frameloop={inView && !reduced ? "always" : "demand"}
          camera={{ position: [0, 0.48, 6.75], fov: 28 }}
          gl={{
            alpha: true,
            antialias: true,
            powerPreference: "high-performance",
          }}
        >
          <ambientLight intensity={0.48} />
          <directionalLight
            position={[-4, 7, 5]}
            intensity={2.1}
            color="#FFF7E8"
            castShadow
          />
          <directionalLight
            position={[5, 2, -4]}
            intensity={1.1}
            color="#CBE4FA"
          />

          <Environment resolution={256}>
            <Lightformer
              form="rect"
              intensity={2.4}
              color="#FFF5DF"
              position={[-5, 5, 4]}
              scale={[8, 6, 1]}
              target={[0, 0, 0]}
            />
            <Lightformer
              form="rect"
              intensity={2.2}
              color="#CFE8FF"
              position={[6, 2, -5]}
              scale={[3, 8, 1]}
              target={[0, 0, 0]}
            />
            <Lightformer
              form="circle"
              intensity={1.6}
              color="#FFFFFF"
              position={[0, 7, 1]}
              scale={[5, 5, 1]}
              target={[0, 0, 0]}
            />
          </Environment>

          <AtelierGiftStage onInteract={onInteract} reduced={reduced} />

          <OrbitControls
            makeDefault
            enableZoom={false}
            enablePan={false}
            enableDamping
            dampingFactor={0.08}
            minPolarAngle={Math.PI / 3.2}
            maxPolarAngle={Math.PI / 1.95}
            minAzimuthAngle={-Math.PI / 2.6}
            maxAzimuthAngle={Math.PI / 2.6}
          />
        </Canvas>
      </WebGLErrorBoundary>

      <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 px-3.5 py-1 rounded-full bg-white/85 border border-light-outline-variant/80 text-[11.5px] font-medium text-frost-secondary shadow-xs whitespace-nowrap">
        Drag to rotate · Click parcel to peek
      </div>
    </div>
  );
}
