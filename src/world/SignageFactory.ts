import * as THREE from 'three';
import type { RendererManager } from '../rendering/RendererManager';

export interface SignSpec {
  width: number;
  height: number;
  header: string;
  title: string;
  lines: string[];
  accent?: string;
  bg?: string;
  blueprint?: boolean;
}

/**
 * Generates weathered industrial signage and incomplete architectural blueprint boards
 * on offscreen canvases for crisp environmental storytelling with zero network overhead.
 */
export function createWeatheredSignMesh(
  spec: SignSpec,
  rendererManager: RendererManager,
): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = Math.round((512 * spec.height) / spec.width);
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const w = canvas.width;
    const h = canvas.height;
    const bg = spec.bg ?? (spec.blueprint ? '#1b2c3d' : '#26292d');
    const accent = spec.accent ?? (spec.blueprint ? '#86c5e5' : '#d89f36');

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    if (spec.blueprint) {
      // Architectural blueprint grid & impossible vertical elevation sketch
      ctx.strokeStyle = 'rgba(134, 197, 229, 0.14)';
      ctx.lineWidth = 1;
      for (let x = 24; x < w; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 24; y < h; y += 24) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      // Elevation diagram of THE STACK on the right side
      ctx.strokeStyle = 'rgba(216, 236, 250, 0.45)';
      ctx.lineWidth = 2;
      const sx = w * 0.74;
      ctx.strokeRect(sx - 38, h * 0.68, 76, h * 0.24);
      ctx.strokeRect(sx - 28, h * 0.44, 56, h * 0.24);
      ctx.strokeRect(sx - 34, h * 0.22, 68, h * 0.22);
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(sx - 22, h * 0.22);
      ctx.lineTo(sx - 22, h * 0.04);
      ctx.moveTo(sx + 22, h * 0.22);
      ctx.lineTo(sx + 22, h * 0.04);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Subtle weathered streaks & grime
    for (let i = 0; i < 42; i++) {
      const gx = ((i * 73) % 100) * 0.01 * w;
      const gy = ((i * 41) % 100) * 0.01 * h;
      const gw = 16 + ((i * 19) % 48);
      const gh = 6 + ((i * 29) % 26);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(92, 58, 36, 0.12)' : 'rgba(0, 0, 0, 0.14)';
      ctx.fillRect(gx, gy, gw, gh);
    }

    // Industrial border & hazard top bar
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    ctx.fillStyle = accent;
    ctx.fillRect(10, 10, w - 20, 34);

    // Header text
    ctx.fillStyle = '#121518';
    ctx.font = 'bold 18px monospace';
    ctx.fillText(spec.header, 22, 33);

    // Main title
    ctx.fillStyle = '#eef1f4';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(spec.title, 24, 82);

    // Divider
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(24, 96, spec.blueprint ? w * 0.56 : w - 48, 2);

    // Body lines
    ctx.fillStyle = spec.blueprint ? '#b8d8eb' : '#c6ccd4';
    ctx.font = '16px monospace';
    let yPos = 128;
    for (const line of spec.lines) {
      ctx.fillText(line, 24, yPos);
      yPos += 26;
    }

    // Corner rivets
    ctx.fillStyle = '#6f747a';
    for (const [rx, ry] of [
      [22, h - 22],
      [w - 22, h - 22],
    ]) {
      ctx.beginPath();
      ctx.arc(rx, ry, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  rendererManager.registerManagedTexture(tex);

  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    color: '#d8d8d8',
    roughness: 0.72,
    metalness: 0.22,
  });
  rendererManager.registerManagedMaterial(mat);

  const mesh = new THREE.Mesh(new THREE.BoxGeometry(spec.width, spec.height, 0.08), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
