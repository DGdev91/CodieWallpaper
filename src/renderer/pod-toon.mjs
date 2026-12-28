// Toon material of the character, close to the rendering of the Pod: its app draws the
// models with Godot and godot-vrm, whose shader is MToon 0.x, while three-vrm follows
// MToon 1.0. Port of mtoon_common.gdshaderinc to three.js.
//
// Source: https://github.com/V-Sekai/godot-vrm (addons/Godot-MToon-Shader), MIT License
// Copyright (c) 2020-2022 V-Sekai Contributors
// Copyright (c) 2018 Masataka SUMI
// (full text in THIRD_PARTY_NOTICES.txt)
//
// Main differences with MToon 1.0: the ambient light multiplies the lit colour, never the
// shade one; the rim and the matcap are emitted, whatever the light; the normal always
// faces the camera. Cast shadows are left out: hardly visible, and the model would be
// drawn twice.
import * as THREE from 'three';

const pixel = v => { const t = new THREE.DataTexture(new Uint8Array([v, v, v, 255]), 1, 1); t.needsUpdate = true; return t; };
const WHITE = pixel(255), BLACK = pixel(0);

// Unit of the scene lights. With the default lighting (ambient 0.9, key 1.6) a fully lit
// area shows exactly the colour of its texture: bright like the Pod, and whites keep their
// detail. three-vrm divides by PI (0.32), hence greyish skins and whites.
export const EXPOSURE = 0.49;

const vertexShader = /* glsl */ `
#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>

uniform mat3 mainUvTransform;
uniform float outlineWidth;      // _OutlineWidth
uniform float outlineWidthMode;  // _OutlineWidthMode: 1 world, 2 screen
uniform sampler2D outlineWidthTexture;

varying vec2 vUv;
varying vec3 vViewPosition;
varying vec3 vNormal;

void main() {
  vUv = (mainUvTransform * vec3(uv, 1.0)).xy;

  #include <morphinstance_vertex>
  #include <beginnormal_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  vNormal = normalize(transformedNormal);

  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>

  vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
#ifdef IS_OUTLINE
  float outlineTex = textureLod(outlineWidthTexture, vUv, 0.0).r;
  float worldNormalLength = 1.0 / length(mat3(transpose(modelMatrix)) * objectNormal);
  vec3 outlineOffset = 0.01 * outlineWidth * outlineTex * worldNormalLength * objectNormal;
  vec3 conventional = (modelViewMatrix * vec4(transformed + outlineOffset, 1.0)).xyz;
  if (outlineWidthMode < 1.5) {
    mvPosition = vec4(conventional, 1.0);
  } else {
    vec4 clipPos = projectionMatrix * mvPosition;
    float aspect = abs(projectionMatrix[0][0] / projectionMatrix[1][1]);
    vec3 viewNormal = normalMatrix * objectNormal;
    vec2 projectedNormal = normalize((mat3(projectionMatrix) * viewNormal).xy);
    projectedNormal *= min(clipPos.w, 1.0); // _OutlineScaledMaxDistance
    projectedNormal.x *= aspect;
    // No offset where the normal faces the camera.
    clipPos.xy += 0.01 * outlineWidth * outlineTex * projectedNormal * clamp(1.0 - abs(normalize(viewNormal).z), 0.0, 1.0);
    mvPosition = vec4((inverse(projectionMatrix) * clipPos).xy, conventional.z, 1.0);
  }
#endif

  gl_Position = projectionMatrix * mvPosition;
  vViewPosition = -mvPosition.xyz;
}
`;

const fragmentShader = /* glsl */ `
#include <common>
#include <lights_pars_begin>

uniform vec3 litColor;               // _Color.rgb
uniform float opacity;               // _Color.a
uniform sampler2D mainTexture;       // _MainTex
uniform vec3 shadeColor;             // _ShadeColor
uniform sampler2D shadeTexture;      // _ShadeTexture
uniform float shadeShift;            // _ShadeShift
uniform float shadeToony;            // _ShadeToony
uniform float indirectLightIntensity;// _IndirectLightIntensity
uniform sampler2D rimTexture;        // _RimTexture
uniform vec3 rimColor;               // _RimColor
uniform float rimLightingMix;        // _RimLightingMix
uniform float rimFresnelPower;       // _RimFresnelPower
uniform float rimLift;               // _RimLift
uniform vec3 matcapColor;            // _MatcapColor
uniform sampler2D matcapTexture;     // _SphereAdd
uniform vec3 emissionColor;          // _EmissionColor
uniform float emissionMultiplier;    // _EmissionMultiplier
uniform sampler2D emissionTexture;   // _EmissionMap
uniform vec3 outlineColor;           // _OutlineColor
uniform float outlineLightingMix;    // _OutlineLightingMix
uniform sampler2D uvAnimMaskTexture; // _UvAnimMaskTexture
uniform float uvAnimScrollX;         // already multiplied by the time
uniform float uvAnimScrollY;
uniform float uvAnimRotation;
uniform float alphaCutoff;           // _Cutoff
uniform float exposure;
#ifdef NORMAL_MAP
uniform sampler2D bumpTexture;       // _BumpMap
uniform vec2 bumpScale;              // _BumpScale
#endif

varying vec2 vUv;
varying vec3 vViewPosition;
varying vec3 vNormal;

const float EPS_COL = 0.00001;

#ifdef NORMAL_MAP
// Tangent frame from the screen derivatives: VRM meshes have no tangents.
mat3 tangentFrame(vec3 eyePos, vec3 surfNorm, vec2 uv) {
  vec3 q0 = dFdx(eyePos), q1 = dFdy(eyePos);
  vec2 st0 = dFdx(uv), st1 = dFdy(uv);
  vec3 q1perp = cross(q1, surfNorm), q0perp = cross(surfNorm, q0);
  vec3 T = q1perp * st0.x + q0perp * st1.x;
  vec3 B = q1perp * st0.y + q0perp * st1.y;
  float det = max(dot(T, T), dot(B, B));
  float s = det == 0.0 ? 0.0 : inversesqrt(det);
  return mat3(T * s, B * s, surfNorm);
}
#endif

void main() {
  // Animated UVs, with the conventions of VRM 1.0.
  vec2 mainUv = vUv;
  float uvMask = texture2D(uvAnimMaskTexture, mainUv).b;
  float angle = uvAnimRotation * uvMask;
  mainUv = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * (mainUv - 0.5) + 0.5;
  mainUv += vec2(uvAnimScrollX, uvAnimScrollY) * uvMask;

  vec4 mainTex = texture2D(mainTexture, mainUv);
  float alpha = opacity * mainTex.a;
#ifdef ALPHA_CUTOUT
  if (alpha < alphaCutoff) discard;
#endif

  vec3 lit = mainTex.rgb * litColor;
  vec3 shade = texture2D(shadeTexture, mainUv).rgb * shadeColor;

  vec3 viewView = normalize(vViewPosition);
  vec3 viewNormal = normalize(vNormal);
#ifdef NORMAL_MAP
  vec3 n = texture2D(bumpTexture, mainUv).xyz;
  n.xy = bumpScale * (n.xy * 2.0 - 1.0);
  n.z = sqrt(max(0.0, 1.0 - dot(n.xy, n.xy)));
  viewNormal = normalize(tangentFrame(-vViewPosition, viewNormal, mainUv) * n);
#endif
  viewNormal *= step(0.0, dot(viewView, viewNormal)) * 2.0 - 1.0;

  float comesFromUp = mix(0.8, 1.0, sin(indirectLightIntensity)); // LIGHT_COME_FROM_UP_RATIO
  vec3 rim = vec3(0.0);
  vec3 emission;
  vec3 fragmentAlbedo;

#ifdef IS_OUTLINE
  viewNormal = -viewNormal;
  #ifdef OUTLINE_MIXED
  emission = outlineColor * (1.0 - outlineLightingMix);
  lit *= outlineColor * outlineLightingMix;
  shade = lit;
  fragmentAlbedo = lit;
  #else
  emission = outlineColor;
  fragmentAlbedo = vec3(0.0);
  lit = shade = vec3(0.0);
  #endif
#else
  emission = texture2D(emissionTexture, mainUv).rgb * emissionColor * emissionMultiplier;
  rim = pow(clamp(1.0 - dot(viewNormal, viewView) + rimLift, 0.0, 1.0), max(rimFresnelPower, 0.001)) * rimColor;
  vec3 viewUp = normalize(vec3(0.0, 1.0, 0.0) - viewView * viewView.y);
  vec3 viewRight = normalize(cross(viewView, viewUp));
  vec2 matcapUv = vec2(-dot(viewRight, viewNormal), -dot(viewUp, viewNormal)) * 0.5 + 0.5;
  rim = (rim + matcapColor * texture2D(matcapTexture, matcapUv).rgb) * texture2D(rimTexture, mainUv).rgb;
  emission += rim * (1.0 - rimLightingMix);
  fragmentAlbedo = lit + rim * rimLightingMix;
#endif

  vec3 albedo = comesFromUp * fragmentAlbedo;
  fragmentAlbedo = max(fragmentAlbedo, vec3(0.0001));

  // light(), once per directional light.
  vec3 diffuseLight = vec3(0.0);
  vec3 specularLight = vec3(0.0);
  float minThreshold = shadeShift;
  float maxThreshold = mix(1.0, shadeShift, shadeToony);
#if NUM_DIR_LIGHTS > 0
  #pragma unroll_loop_start
  for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
    { // scope of one light: three.js unrolls the loop
      float lightIntensity = dot(viewNormal, directionalLights[ i ].direction);
      lightIntensity = clamp((lightIntensity - minThreshold) / max(EPS_COL, maxThreshold - minThreshold), 0.0, 1.0);
      vec3 lighting = directionalLights[ i ].color * exposure;
      diffuseLight += mix(shade, lit, lightIntensity) * lighting / fragmentAlbedo;
      specularLight += rim * lighting * rimLightingMix;
    }
  }
  #pragma unroll_loop_end
#endif

  // Godot: albedo × (diffuse light + ambient) + specular + emission.
  vec3 outColor = albedo * (diffuseLight + ambientLightColor * exposure) + specularLight + emission;

#ifdef ALPHA_BLEND
  gl_FragColor = vec4(outColor, alpha);
#else
  gl_FragColor = vec4(outColor, 1.0);
#endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// Toon band: inverse of the 0.x -> 1.0 migration of UniVRM (MToon10Migrator).
//   0.x: thresholds [shift, mix(1, shift, toony)] on N·L
//   1.0: linearstep(-1 + toony, 1 - toony, N·L + shift)
export function toonBand(toony, shift) {
  const min = -shift - (1 - toony), max = -shift + (1 - toony);
  return { shadeShift: min, shadeToony: (1 - max) / Math.max(1e-5, 1 - min) };
}
// 1.0: metres, or share of the screen height; 0.x: centimetres, or 0.005 of the height.
export function outline(mode, factor) {
  if (mode === 'screenCoordinates') return { mode: 2, width: factor * 200 };
  return mode === 'worldCoordinates' ? { mode: 1, width: factor * 100 } : { mode: 0, width: 0 };
}

// Equivalent of a three-vrm MToonMaterial. The uniforms are shared with it, not copied:
// expressions and vrm.update() still act on the original (blush, texture offsets…).
function podMaterial(m) {
  const u = m.uniforms, blend = m.transparent, cutout = !blend && m.alphaTest > 0;
  const line = outline(m.outlineWidthMode, m.outlineWidthFactor), band = toonBand(m.shadingToonyFactor, m.shadingShiftFactor);
  const defines = {};
  if (m.isOutline) defines.IS_OUTLINE = '';
  if (m.outlineLightingMixFactor > 0) defines.OUTLINE_MIXED = '';
  if (blend) defines.ALPHA_BLEND = '';
  if (cutout) defines.ALPHA_CUTOUT = '';
  if (m.normalMap) defines.NORMAL_MAP = '';
  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
    mainUvTransform: u.mapUvTransform, litColor: u.litFactor, opacity: u.opacity,
    mainTexture: { value: m.map ?? WHITE },
    shadeColor: u.shadeColorFactor, shadeTexture: { value: m.shadeMultiplyTexture ?? WHITE },
    shadeShift: { value: band.shadeShift }, shadeToony: { value: band.shadeToony },
    indirectLightIntensity: { value: 1 - m.giEqualizationFactor },
    bumpTexture: { value: m.normalMap }, bumpScale: u.normalScale,
    rimTexture: { value: m.rimMultiplyTexture ?? WHITE }, rimColor: u.parametricRimColorFactor,
    rimLightingMix: u.rimLightingMixFactor, rimFresnelPower: u.parametricRimFresnelPowerFactor, rimLift: u.parametricRimLiftFactor,
    matcapColor: u.matcapFactor, matcapTexture: { value: m.matcapTexture ?? BLACK },
    emissionColor: u.emissive, emissionMultiplier: u.emissiveIntensity, emissionTexture: { value: m.emissiveMap ?? WHITE },
    outlineWidth: { value: line.width }, outlineWidthMode: { value: line.mode },
    outlineWidthTexture: { value: m.outlineWidthMultiplyTexture ?? WHITE },
    outlineColor: u.outlineColorFactor, outlineLightingMix: u.outlineLightingMixFactor,
    uvAnimMaskTexture: { value: m.uvAnimationMaskTexture ?? WHITE },
    uvAnimScrollX: u.uvAnimationScrollXOffset, uvAnimScrollY: u.uvAnimationScrollYOffset, uvAnimRotation: u.uvAnimationRotationPhase,
    alphaCutoff: { value: m.alphaTest }, exposure: { value: EXPOSURE },
  };
  const out = new THREE.ShaderMaterial({
    name: m.name, uniforms, defines, vertexShader, fragmentShader, lights: true,
    transparent: blend, depthWrite: m.depthWrite, depthTest: m.depthTest, side: m.side,
  });
  out.userData = { ...m.userData, podToon: true };
  out.visible = m.visible && !(m.isOutline && !line.mode);
  return out;
}

// Replaces the MToon materials of a model, just after its loading. The other materials
// (unlit, PBR) stay as they are.
export function applyPodToon(vrm) {
  const done = new Map(); // a material shared by several meshes stays shared
  const swap = m => {
    if (!m?.isMToonMaterial) return m;
    if (!done.has(m)) done.set(m, podMaterial(m));
    return done.get(m);
  };
  vrm.scene.traverse(o => {
    if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
  });
  return done.size;
}
