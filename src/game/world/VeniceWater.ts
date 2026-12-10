import * as THREE from 'three';

export interface VeniceWaterMaterialHandle {
  material: THREE.ShaderMaterial;
  update(elapsedSec: number): void;
  dispose(): void;
}

export interface VeniceWaterOptions {
  deepColor?: number;
  shallowColor?: number;
  skyColor?: number;
  sunColor?: number;
  opacity?: number;
  isFountain?: boolean;
  isLagoon?: boolean;
  lowPower?: boolean;
}

const VERTEX_SHADER = /* glsl */ `
uniform float uTime;
uniform float uIsFountain;
uniform float uIsLagoon;

varying vec3 vWorldPos;
varying vec2 vUv;
varying float vFogDepth;

void main() {
  vUv = uv;

  vec4 worldPos = modelMatrix * vec4(position, 1.0);

  // Subtle world-space wave bob so adjacent water tiles remain completely seamless.
  float canalWave =
    sin(worldPos.x * 1.15 + uTime * 1.65) * cos(worldPos.z * 0.95 - uTime * 1.25) * 0.65 +
    sin((worldPos.x + worldPos.z) * 1.85 - uTime * 2.15) * 0.35;

  float radialDist = length(uv - vec2(0.5));
  float fountainWave = sin(radialDist * 26.0 - uTime * 4.4) * (1.0 - smoothstep(0.05, 0.55, radialDist));

  float amplitude = mix(0.015, 0.04, uIsLagoon);
  amplitude = mix(amplitude, 0.008, uIsFountain);

  float waveSignal = mix(canalWave, fountainWave, uIsFountain);
  worldPos.y += waveSignal * amplitude;

  vWorldPos = worldPos.xyz;

  vec4 mvPosition = viewMatrix * worldPos;
  vFogDepth = -mvPosition.z;

  gl_Position = projectionMatrix * mvPosition;
}
`;

const FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform vec3 uSkyColor;
uniform vec3 uSunColor;
uniform float uOpacity;
uniform float uIsFountain;
uniform float uIsLagoon;
uniform float uLowPower;
uniform vec3 uFogColor;
uniform float uFogDensity;

varying vec3 vWorldPos;
varying vec2 vUv;
varying float vFogDepth;

float causticWeb(vec2 p, float t) {
  vec2 uv1 = vec2(p.x * 0.85 + p.y * 0.52, -p.x * 0.52 + p.y * 0.85);
  vec2 uv2 = vec2(p.x * 0.60 - p.y * 0.80,  p.x * 0.80 + p.y * 0.60);

  float a = sin(uv1.x * 2.35 + t * 1.35 + sin(uv1.y * 1.95 - t * 1.05));
  float b = cos(uv1.y * 2.45 - t * 1.15 + cos(uv1.x * 2.10 + t * 0.95));
  float c = sin(uv2.x * 3.15 - t * 1.55 + cos(uv2.y * 2.65 + t * 1.25));
  float d = cos(uv2.y * 2.85 + t * 1.25 + sin(uv2.x * 2.40 - t * 1.45));

  float w1 = 1.0 - abs(a + b) * 0.5;
  float w2 = 1.0 - abs(c + d) * 0.5;
  return pow(clamp(w1 * w2, 0.0, 1.0), 3.4);
}

void main() {
  vec2 p = vWorldPos.xz;
  float t = uTime;

  vec3 toCam = cameraPosition - vWorldPos;
  float viewDist = length(toCam);
  vec3 V = toCam / max(viewDist, 0.0001);

  if (uLowPower > 0.5) {
    float waveDetail = 1.0 - smoothstep(32.0, 175.0, viewDist);
    float freqScale = mix(1.0, 0.34, uIsLagoon);
    float p1 = (p.x * 0.821 + p.y * 0.571) * (1.35 * freqScale) + t * mix(1.45, 0.82, uIsLagoon);
    float p2 = (-p.x * 0.639 + p.y * 0.769) * (2.15 * freqScale) - t * mix(1.85, 1.05, uIsLagoon);
    float a1 = 0.074 * mix(0.24, 1.0, waveDetail);
    float a2 = 0.082 * mix(0.16, 1.0, waveDetail);
    vec2 grad = vec2(0.821, 0.571) * (cos(p1) * a1) + vec2(-0.639, 0.769) * (cos(p2) * a2);
    if (uIsLagoon > 0.5) {
      grad *= mix(0.18, 0.52, waveDetail);
    }

    vec2 fDelta = vUv - vec2(0.5);
    float fDist = length(fDelta);
    float fMask = 1.0 - smoothstep(0.04, 0.52, fDist);
    if (uIsFountain > 0.5) {
      vec2 fDir = fDist > 0.0001 ? (fDelta / fDist) : vec2(0.0, 1.0);
      grad += fDir * (cos(fDist * 38.0 - t * 4.8) * 0.16 * fMask);
    }

    vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));
    float invNdotV = 1.0 - max(dot(N, V), 0.0);
    float fresnel = invNdotV * invNdotV * invNdotV;

    float depthMix = clamp(0.52 + 0.25 * sin(p.x * 0.18 + p.y * 0.14) + (grad.x + grad.y) * 0.35, 0.0, 1.0);
    vec3 waterBody = mix(uDeepColor, uShallowColor, depthMix);
    if (uIsLagoon < 0.5) {
      float shimmer = max(0.0, sin(p.x * 1.4 + t * 1.5) * cos(p.y * 1.3 - t * 1.2));
      waterBody += mix(uShallowColor, vec3(0.76, 0.98, 0.92), 0.55) * (shimmer * shimmer) * 0.18;
    }

    vec3 skyReflect = mix(uSkyColor, uSunColor, 0.24);
    vec3 color = mix(waterBody, skyReflect, clamp(fresnel * 0.85, 0.0, 0.88));

    vec3 H = normalize(vec3(-0.52, 0.72, 0.42) + V);
    float s = max(dot(N, H), 0.0);
    float s2 = s * s;
    float s4 = s2 * s2;
    float s8 = s4 * s4;
    float s16 = s8 * s8;
    float s32 = s16 * s16;
    color += uSunColor * (s32 * mix(0.4, 1.35, waveDetail) + s8 * 0.16);

    if (uIsFountain > 0.5) {
      float rings = sin(fDist * 38.0 - t * 4.8) * 0.5 + 0.5;
      float r2 = rings * rings;
      float froth = clamp(r2 * r2 * fMask * 0.4 + (1.0 - smoothstep(0.015, 0.16, fDist)) * 0.62, 0.0, 1.0);
      color = mix(color, vec3(0.92, 0.98, 0.96), froth * 0.72);
    } else if (uIsLagoon < 0.5) {
      float edgeDist = abs(vUv.x - 0.5);
      float shoreBand = smoothstep(0.415, 0.495, edgeDist);
      color = mix(color, vec3(0.84, 0.96, 0.92), shoreBand * 0.42);
    }

    float d = max(vFogDepth, 0.0);
    float fogFactor = clamp(d * uFogDensity * 1.25, 0.0, 1.0);
    if (uIsLagoon > 0.5) {
      float edgeExtent = max(abs(vWorldPos.x), abs(vWorldPos.z));
      fogFactor = max(fogFactor, smoothstep(85.0, 225.0, max(viewDist, edgeExtent)) * 0.96);
    }
    color = mix(color, uFogColor, fogFactor);

    float alpha = uOpacity;
    if (uIsLagoon > 0.5) {
      float edgeExtent = max(abs(vWorldPos.x), abs(vWorldPos.z));
      alpha *= (1.0 - smoothstep(185.0, 238.0, edgeExtent));
    }
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 1.0));
    return;
  }

  float waveDetail = 1.0 - smoothstep(32.0, 185.0, viewDist);
  float midDetail = 1.0 - smoothstep(26.0, 130.0, viewDist);
  float fineDetail = 1.0 - smoothstep(16.0, 82.0, viewDist);

  // Overlapping directional waves + fine shimmer ripples (analytical derivatives, distance-attenuated)
  vec2 d1 = vec2(0.821, 0.571);
  vec2 d2 = vec2(-0.639, 0.769);
  vec2 d3 = vec2(0.280, -0.960);
  vec2 d4 = vec2(-0.912, -0.410);

  float freqScale = mix(1.0, 0.34, uIsLagoon);
  float p1 = dot(p, d1) * (1.35 * freqScale) + t * mix(1.45, 0.82, uIsLagoon);
  float p2 = dot(p, d2) * (2.15 * freqScale) - t * mix(1.85, 1.05, uIsLagoon);

  float a1 = 0.055 * 1.35 * mix(0.24, 1.0, waveDetail);
  float a2 = 0.038 * 2.15 * mix(0.16, 1.0, waveDetail);

  vec2 grad =
    d1 * (cos(p1) * a1) +
    d2 * (cos(p2) * a2);

  if (uLowPower < 0.5 && midDetail > 0.02) {
    float p3 = dot(p, d3) * (3.40 * freqScale) + t * mix(2.35, 1.25, uIsLagoon);
    float a3 = 0.022 * 3.40 * midDetail;
    grad += d3 * (cos(p3) * a3);
    if (fineDetail > 0.02) {
      float p4 = dot(p, d4) * (7.20 * freqScale) - t * mix(3.15, 1.60, uIsLagoon);
      float a4 = 0.012 * 7.20 * fineDetail * mix(1.0, 0.65, uIsLagoon);
      grad += d4 * (cos(p4) * a4);
    }
  }

  if (uIsLagoon > 0.5) {
    grad *= mix(0.18, 0.55, waveDetail);
  }

  // Fountain concentric radial ripples in UV space
  vec2 fDelta = vUv - vec2(0.5);
  float fDist = length(fDelta);
  float fMask = 1.0 - smoothstep(0.04, 0.52, fDist);
  if (uIsFountain > 0.5) {
    vec2 fDir = fDist > 0.0001 ? (fDelta / fDist) : vec2(0.0, 1.0);
    float ringSlope = cos(fDist * 38.0 - t * 4.8) * 0.16 * fMask;
    grad += fDir * ringSlope;
  }

  vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));

  // Fresnel: grazing angles catch sunlit Venetian sky & warm gold; steep angles look into teal water
  float ndotv = max(dot(N, V), 0.0);
  float fresnel = pow(1.0 - ndotv, 3.2);

  // Subtle canal depth variation from wave crest & world position
  float depthMix = clamp(
    0.52 + 0.28 * sin(p.x * 0.18 + p.y * 0.14) + (grad.x + grad.y) * 0.35,
    0.0,
    1.0
  );
  vec3 waterBody = mix(uDeepColor, uShallowColor, depthMix);

  // Animated underwater caustics (skipped far in lagoon and simplified on software WebGL)
  if (uLowPower < 0.5 && waveDetail > 0.04) {
    float caustics = causticWeb(p * 0.65, t);
    float causticStrength = mix(0.32, 0.14, uIsLagoon);
    causticStrength = mix(causticStrength, 0.38, uIsFountain);
    causticStrength *= mix(0.20, 1.0, waveDetail);
    waterBody += mix(uShallowColor, vec3(0.76, 0.98, 0.92), 0.65) * caustics * causticStrength;
  } else if (uIsLagoon < 0.5) {
    float quickShimmer = max(0.0, sin(p.x * 1.4 + t * 1.5) * cos(p.y * 1.3 - t * 1.2));
    waterBody += mix(uShallowColor, vec3(0.76, 0.98, 0.92), 0.55) * (quickShimmer * quickShimmer) * 0.16;
  }

  // Sky + warm golden horizon reflection at grazing angles
  vec3 skyReflect = mix(uSkyColor, uSunColor, 0.24);
  vec3 color = mix(waterBody, skyReflect, clamp(fresnel * 0.85, 0.0, 0.88));

  // Crisp golden Blinn-Phong sun specular glints (softened in distance to eliminate moire)
  vec3 L = normalize(vec3(-0.52, 0.72, 0.42));
  vec3 H = normalize(L + V);
  float ndoth = max(dot(N, H), 0.0);
  float sunPower = mix(32.0, 96.0, waveDetail);
  float sunGlint = pow(ndoth, sunPower) * mix(0.38, 1.45, waveDetail);
  float sunSheen = pow(ndoth, 18.0) * mix(0.22, 0.14, waveDetail);
  color += uSunColor * (sunGlint + sunSheen);

  // Fountain concentric rings + frothy center splash ring
  if (uIsFountain > 0.5) {
    float rings = sin(fDist * 38.0 - t * 4.8) * 0.5 + 0.5;
    float ringCrest = pow(rings, 4.0) * fMask;
    float centerSplash = (1.0 - smoothstep(0.015, 0.16, fDist)) * (0.65 + 0.35 * sin(t * 8.5 + fDist * 36.0));
    float splashRing = 1.0 - smoothstep(0.0, 0.036, abs(fDist - 0.115 - 0.014 * sin(t * 5.2)));
    float froth = clamp(ringCrest * 0.36 + centerSplash * 0.62 + splashRing * 0.55, 0.0, 1.0);
    vec3 foamTint = mix(vec3(0.75, 0.96, 0.95), vec3(1.0, 0.99, 0.95), 0.65);
    color = mix(color, foamTint, froth * 0.72);
  }

  // Subtle shoreline / canal-edge foam along canal banks (abs(vUv.x - 0.5))
  float isCanal = (1.0 - uIsFountain) * (1.0 - uIsLagoon);
  if (isCanal > 0.5) {
    float edgeDist = abs(vUv.x - 0.5);
    float shoreBand = smoothstep(0.415, 0.495, edgeDist);
    float foamNoise = 0.55 + 0.45 * sin(p.y * 3.8 + t * 1.7) * cos(p.y * 7.1 - t * 2.3);
    float shoreFoam = shoreBand * smoothstep(0.25, 0.95, foamNoise) * 0.52;
    vec3 edgeFoamColor = vec3(0.84, 0.96, 0.92);
    color = mix(color, edgeFoamColor, shoreFoam);
  }

  // Scene fog & smooth outer-lagoon golden horizon haze merge
  float d = max(vFogDepth, 0.0);
  float fogFactor = 1.0 - exp(-d * d * uFogDensity * uFogDensity);
  if (uIsLagoon > 0.5) {
    float edgeExtent = max(abs(vWorldPos.x), abs(vWorldPos.z));
    float horizonFog = smoothstep(85.0, 225.0, max(viewDist, edgeExtent));
    fogFactor = max(fogFactor, horizonFog * 0.96);
  }
  fogFactor = clamp(fogFactor, 0.0, 1.0);
  color = mix(color, uFogColor, fogFactor);

  float alpha = uOpacity;
  if (uIsLagoon > 0.5) {
    float edgeExtent = max(abs(vWorldPos.x), abs(vWorldPos.z));
    float outerEdgeFade = 1.0 - smoothstep(185.0, 238.0, edgeExtent);
    float horizonFade = 1.0 - smoothstep(75.0, 240.0, viewDist);
    alpha *= mix(0.68, 1.0, horizonFade) * outerEdgeFade;
  }

  gl_FragColor = vec4(color, clamp(alpha, 0.0, 1.0));
}
`;

export function createVeniceWaterMaterial(
  options?: VeniceWaterOptions
): VeniceWaterMaterialHandle {
  const isFountain = Boolean(options?.isFountain);
  const isLagoon = Boolean(options?.isLagoon);

  const defaultOpacity = isFountain ? 0.80 : isLagoon ? 0.92 : 0.84;

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDeepColor: { value: new THREE.Color(options?.deepColor ?? 0x0b525b) },
      uShallowColor: { value: new THREE.Color(options?.shallowColor ?? 0x1ea896) },
      uSkyColor: { value: new THREE.Color(options?.skyColor ?? 0x7ec8e3) },
      uSunColor: { value: new THREE.Color(options?.sunColor ?? 0xfff1d0) },
      uOpacity: { value: options?.opacity ?? defaultOpacity },
      uIsFountain: { value: isFountain ? 1.0 : 0.0 },
      uIsLagoon: { value: isLagoon ? 1.0 : 0.0 },
      uLowPower: { value: options?.lowPower ? 1.0 : 0.0 },
      uFogColor: { value: new THREE.Color(0xf4e4c1) },
      uFogDensity: { value: 0.0036 },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  return {
    material,
    update(elapsedSec: number): void {
      material.uniforms.uTime.value = elapsedSec;
    },
    dispose(): void {
      material.dispose();
    },
  };
}
