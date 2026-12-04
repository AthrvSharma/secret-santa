"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import {
  ContactShadows,
  Environment,
  Float,
  Lightformer,
  OrbitControls,
} from "@react-three/drei";
import { RingMember } from "../DispatchVisuals";
import { CanvasShell } from "./CanvasShell";
import { useDeviceCapability } from "./useDeviceCapability";

interface DerangementStage3DProps {
  members: RingMember[];
  pairs: Record<string, string>;
  activeId?: string;
  excludedPair?: [string, string] | null;
  progress?: number;
  progressRef?: React.RefObject<number>;
  onSelectMember?: (id: string) => void;
  fallback: React.ReactNode;
}

function createMedallionTexture(
  name: string,
  bgColor: string,
  isActive: boolean,
  isRecipient: boolean
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    const fill = isActive ? "#9E1621" : isRecipient ? "#163B2C" : "#FAF7F0";
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, 256, 256);

    // Subtle concentric ring border
    ctx.strokeStyle = isActive || isRecipient ? "rgba(248, 222, 136, 0.72)" : "rgba(16, 30, 25, 0.14)";
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(128, 128, 110, 0, Math.PI * 2);
    ctx.stroke();

    // Small top dot in member accent color when neutral
    if (!isActive && !isRecipient) {
      ctx.fillStyle = bgColor;
      ctx.beginPath();
      ctx.arc(128, 60, 14, 0, Math.PI * 2);
      ctx.fill();
    }

    const first = name.split(" ")[0] ?? name;
    ctx.fillStyle = isActive || isRecipient ? "#FFFFFF" : "#101E19";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "700 44px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.fillText(first, 128, isActive || isRecipient ? 116 : 132);

    ctx.fillStyle = isActive
      ? "#F9E08D"
      : isRecipient
      ? "#B8E0CE"
      : "#52665F";
    ctx.font = "600 22px 'JetBrains Mono', monospace";
    const tag = isActive ? "SANTA" : isRecipient ? "GIFTEE" : "PLAYER";
    ctx.fillText(tag, 128, isActive || isRecipient ? 168 : 176);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function MemberNode3D({
  member,
  position,
  isActive,
  isRecipient,
  onSelect,
  reduced,
  index,
}: {
  member: RingMember;
  position: [number, number, number];
  isActive: boolean;
  isRecipient: boolean;
  onSelect?: (id: string) => void;
  reduced: boolean;
  index: number;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);

  const faceTex = useMemo(
    () => createMedallionTexture(member.name, member.color, isActive, isRecipient),
    [member.name, member.color, isActive, isRecipient]
  );

  useEffect(() => {
    return () => {
      faceTex.dispose();
    };
  }, [faceTex]);

  useEffect(() => {
    document.body.style.cursor = hovered ? "pointer" : "auto";
    return () => {
      document.body.style.cursor = "auto";
    };
  }, [hovered]);

  useFrame((state, delta) => {
    const t = reduced ? 0 : state.clock.elapsedTime;
    if (groupRef.current) {
      const targetScale = isActive ? 1.18 : isRecipient ? 1.12 : hovered ? 1.08 : 1;
      const s = THREE.MathUtils.damp(groupRef.current.scale.x, targetScale, 8, delta);
      groupRef.current.scale.setScalar(s);
      groupRef.current.position.y =
        position[1] + (reduced ? 0 : Math.sin(t * 1.5 + index * 1.3) * 0.045);
    }
    if (ringRef.current && !reduced) {
      ringRef.current.rotation.z = t * (isActive ? 0.9 : 0.35);
    }
  });

  return (
    <group
      ref={groupRef}
      position={position}
      onClick={(e) => {
        e.stopPropagation();
        onSelect?.(member.id);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
    >
      {/* Brushed Brass Medallion Bezel */}
      <mesh castShadow receiveShadow rotation={[0.32, 0, 0]}>
        <cylinderGeometry args={[0.37, 0.39, 0.08, 36]} />
        <meshStandardMaterial
          color={isActive ? "#F3CE68" : isRecipient ? "#4A856D" : "#D49B27"}
          emissive={isActive ? "#B8831A" : "#000000"}
          emissiveIntensity={isActive ? 0.25 : 0}
          metalness={0.82}
          roughness={0.22}
        />
      </mesh>

      {/* Enamel Face Plate */}
      <mesh rotation={[-Math.PI / 2 + 0.32, 0, 0]} position={[0, 0.044, 0.014]}>
        <circleGeometry args={[0.34, 36]} />
        <meshStandardMaterial map={faceTex} roughness={0.35} metalness={0.05} />
      </mesh>

      {/* Active / Recipient Outer Halo Ring */}
      {isActive || isRecipient ? (
        <mesh ref={ringRef} rotation={[-Math.PI / 2 + 0.32, 0, 0]} position={[0, 0.01, 0]}>
          <torusGeometry args={[0.45, 0.016, 12, 42]} />
          <meshStandardMaterial
            color={isActive ? "#F8DE88" : "#67B693"}
            emissive={isActive ? "#D49B27" : "#255943"}
            emissiveIntensity={0.65}
            metalness={0.8}
            roughness={0.2}
          />
        </mesh>
      ) : null}
    </group>
  );
}

function CycleStageContent({
  members,
  pairs,
  activeId,
  excludedPair,
  progress,
  progressRef,
  onSelectMember,
  reduced,
}: Omit<DerangementStage3DProps, "fallback"> & { reduced: boolean }) {
  const rootRef = useRef<THREE.Group>(null);
  const compassRingRef = useRef<THREE.Mesh>(null);
  const packetRef = useRef<THREE.Mesh>(null);
  const shieldRef = useRef<THREE.Mesh>(null);

  const count = members.length;
  const radius = 1.32;

  const nodePositions = useMemo(() => {
    return members.map((m, i) => {
      const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
      return {
        ...m,
        pos: [Math.cos(angle) * radius, 0.08, Math.sin(angle) * radius] as [
          number,
          number,
          number
        ],
      };
    });
  }, [members, count]);

  const byId = useMemo(
    () => new Map(nodePositions.map((n) => [n.id, n])),
    [nodePositions]
  );

  const edgeCurves = useMemo(() => {
    return nodePositions
      .map((from) => {
        const targetId = pairs[from.id];
        const to = byId.get(targetId);
        if (!to) return null;

        const start = new THREE.Vector3(...from.pos);
        const end = new THREE.Vector3(...to.pos);
        const mid = start.clone().lerp(end, 0.5);
        // Arch gently inward and upward in 3D space
        mid.multiplyScalar(0.56);
        mid.y += !activeId || from.id === activeId ? 0.42 : 0.24;

        const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
        const isHighlighted = !activeId || from.id === activeId;
        const geo = new THREE.TubeGeometry(
          curve,
          40,
          isHighlighted ? 0.032 : 0.016,
          10,
          false
        );
        return { fromId: from.id, toId: to.id, curve, geo, isHighlighted };
      })
      .filter((e): e is NonNullable<typeof e> => Boolean(e));
  }, [nodePositions, pairs, byId, activeId]);

  const activeCurve = useMemo(() => {
    if (!edgeCurves.length) return null;
    return edgeCurves.find((e) => e.fromId === activeId) ?? edgeCurves[0];
  }, [edgeCurves, activeId]);

  const exclusionData = useMemo(() => {
    if (!excludedPair) return null;
    const a = byId.get(excludedPair[0]);
    const b = byId.get(excludedPair[1]);
    if (!a || !b) return null;
    const p1 = new THREE.Vector3(...a.pos);
    const p2 = new THREE.Vector3(...b.pos);
    const mid = p1.clone().lerp(p2, 0.5);
    mid.y += 0.92;
    const curve = new THREE.QuadraticBezierCurve3(p1, mid, p2);
    const geo = new THREE.TubeGeometry(curve, 36, 0.015, 8, false);
    const peak = curve.getPoint(0.5);
    return { geo, peak };
  }, [byId, excludedPair]);

  useEffect(() => {
    return () => {
      edgeCurves.forEach((e) => e.geo.dispose());
    };
  }, [edgeCurves]);

  useEffect(() => {
    return () => {
      exclusionData?.geo.dispose();
    };
  }, [exclusionData]);

  useFrame((state, delta) => {
    const t = reduced ? 0 : state.clock.elapsedTime;
    const rawProg = progressRef?.current ?? progress ?? 1;
    const clampedProg = Math.max(0.25, Math.min(1, rawProg));

    if (rootRef.current) {
      const targetScale = 0.86 + clampedProg * 0.14;
      const curScale = THREE.MathUtils.damp(
        rootRef.current.scale.x,
        targetScale,
        6,
        delta
      );
      rootRef.current.scale.setScalar(curScale);

      if (!reduced) {
        const targetRotY = state.pointer.x * 0.18 + Math.sin(t * 0.25) * 0.08;
        const targetRotX = -state.pointer.y * 0.08 + 0.36;
        rootRef.current.rotation.y = THREE.MathUtils.damp(
          rootRef.current.rotation.y,
          targetRotY,
          4,
          delta
        );
        rootRef.current.rotation.x = THREE.MathUtils.damp(
          rootRef.current.rotation.x,
          targetRotX,
          4,
          delta
        );
      }
    }

    if (compassRingRef.current && !reduced) {
      compassRingRef.current.rotation.z = -t * 0.14;
    }

    if (packetRef.current && activeCurve) {
      const u = reduced ? 0.5 : (t * 0.42) % 1;
      const pt = activeCurve.curve.getPointAt(u);
      packetRef.current.position.copy(pt);
      packetRef.current.rotation.y = t * 2.5;
      packetRef.current.rotation.x = t * 1.8;
    }

    if (shieldRef.current && !reduced) {
      shieldRef.current.rotation.y = t * 0.9;
      shieldRef.current.rotation.z = Math.sin(t * 1.4) * 0.12;
    }
  });

  return (
    <>
      <group ref={rootRef} rotation={[0.38, 0, 0]} position={[0, 0.14, 0]}>
        {/* Drafting Compass Outer Brass Ring */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
          <torusGeometry args={[radius, 0.016, 12, 72]} />
          <meshStandardMaterial color="#C4891C" metalness={0.8} roughness={0.28} />
        </mesh>

        {/* Rotating Inner Filigree Hub */}
        <mesh ref={compassRingRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 0]}>
          <torusGeometry args={[0.62, 0.012, 10, 48]} />
          <meshStandardMaterial color="#255943" metalness={0.55} roughness={0.35} />
        </mesh>

        {/* Central One-Way Secrecy Core */}
        <Float speed={reduced ? 0 : 2.0} floatIntensity={reduced ? 0 : 0.1}>
          <mesh position={[0, 0.16, 0]} castShadow>
            <octahedronGeometry args={[0.2, 0]} />
            <meshPhysicalMaterial
              color="#163B2C"
              emissive="#255943"
              emissiveIntensity={0.45}
              metalness={0.35}
              roughness={0.2}
              clearcoat={0.9}
            />
          </mesh>
        </Float>

        {/* Directed 3D Bezier Pairing Tubes */}
        {edgeCurves.map((edge) => (
          <mesh key={`${edge.fromId}-${edge.toId}`} geometry={edge.geo} castShadow>
            <meshPhysicalMaterial
              color={edge.isHighlighted ? "#BA1E2C" : "#255943"}
              emissive={edge.isHighlighted ? "#9E1621" : "#163B2C"}
              emissiveIntensity={edge.isHighlighted ? 0.55 : 0.1}
              roughness={0.26}
              metalness={0.22}
              transparent={!edge.isHighlighted}
              opacity={edge.isHighlighted ? 1 : 0.34}
              clearcoat={edge.isHighlighted ? 0.7 : 0.1}
            />
          </mesh>
        ))}

        {/* Traveling Gift Packet Crystal along Active Pairing Arc */}
        {activeCurve ? (
          <mesh ref={packetRef} castShadow>
            <octahedronGeometry args={[0.085, 0]} />
            <meshStandardMaterial
              color="#FCE69E"
              emissive="#F6B93B"
              emissiveIntensity={1.2}
              metalness={0.85}
              roughness={0.18}
            />
          </mesh>
        ) : null}

        {/* Optional Blocked Exclusion Barrier */}
        {exclusionData ? (
          <group>
            <mesh geometry={exclusionData.geo}>
              <meshStandardMaterial
                color="#D49B27"
                emissive="#C4891C"
                emissiveIntensity={0.38}
                metalness={0.75}
                roughness={0.25}
                transparent
                opacity={0.78}
              />
            </mesh>
            <mesh
              ref={shieldRef}
              position={[
                exclusionData.peak.x,
                exclusionData.peak.y,
                exclusionData.peak.z,
              ]}
              castShadow
            >
              <icosahedronGeometry args={[0.13, 0]} />
              <meshPhysicalMaterial
                color="#FBF1D4"
                emissive="#C4891C"
                emissiveIntensity={0.4}
                metalness={0.65}
                roughness={0.2}
              />
            </mesh>
          </group>
        ) : null}

        {/* Interactive Member Medallion Nodes */}
        {nodePositions.map((node, idx) => {
          const isActive = activeId === node.id;
          const isRecipient = Boolean(activeId && pairs[activeId] === node.id);
          return (
            <MemberNode3D
              key={node.id}
              member={node}
              position={node.pos}
              isActive={isActive}
              isRecipient={isRecipient}
              onSelect={onSelectMember}
              reduced={reduced}
              index={idx}
            />
          );
        })}
      </group>

      <ContactShadows
        position={[0, -0.82, 0]}
        opacity={0.26}
        scale={5.5}
        blur={2.4}
        far={2.6}
        frames={reduced ? 1 : 2}
        color="#0D2018"
      />
    </>
  );
}

export function DerangementStage3D({
  members,
  pairs,
  activeId,
  excludedPair = null,
  progress = 1,
  progressRef,
  onSelectMember,
  fallback,
}: DerangementStage3DProps) {
  const { reduced } = useDeviceCapability();

  return (
    <div className="w-full flex flex-col items-center gap-2">
      <CanvasShell
        className="w-full h-[310px] sm:h-[345px]"
        camera={{ position: [0, 1.75, 6.25], fov: 32 }}
        allowOnLowCapability={false}
        fallback={fallback}
        ariaLabel="Interactive 3D Secret Santa cycle graph"
      >
        <ambientLight intensity={0.55} />
        <directionalLight position={[-3, 6, 4]} intensity={1.9} color="#FFF7E8" castShadow />
        <directionalLight position={[4, 2, -4]} intensity={0.95} color="#CFE8FF" />

        <Environment resolution={128}>
          <Lightformer
            form="rect"
            intensity={2.1}
            color="#FFF5DF"
            position={[-4, 5, 4]}
            scale={[8, 5, 1]}
            target={[0, 0, 0]}
          />
          <Lightformer
            form="rect"
            intensity={1.8}
            color="#D4ECFF"
            position={[5, 3, -4]}
            scale={[5, 6, 1]}
            target={[0, 0, 0]}
          />
        </Environment>

        <CycleStageContent
          members={members}
          pairs={pairs}
          activeId={activeId}
          excludedPair={excludedPair}
          progress={progress}
          progressRef={progressRef}
          onSelectMember={onSelectMember}
          reduced={reduced}
        />

        <OrbitControls
          makeDefault
          enableZoom={false}
          enablePan={false}
          enableDamping
          dampingFactor={0.08}
          minPolarAngle={Math.PI / 5}
          maxPolarAngle={Math.PI / 2.25}
        />
      </CanvasShell>
      <div className="px-3 py-0.5 rounded-full bg-white/85 border border-light-outline-variant/80 font-mono text-[10.5px] text-frost-secondary whitespace-nowrap">
        Click medallion to inspect · Drag to orbit
      </div>
    </div>
  );
}
