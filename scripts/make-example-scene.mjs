// Crée les scènes d'exemple et les exporte dans examples/scenes (.codiescene).
// Les arrière-plans ont été générés localement (ComfyUI, Qwen-Image) pour l'application.
//   node scripts/make-example-scene.mjs <dossier des images> [dossier des scènes]
import path from 'node:path';
import { SceneStore } from '../src/main/scenes.mjs';
import { appHome } from '../src/shared/device.mjs';

const images = process.argv[2];
const store = new SceneStore(process.argv[3] ?? path.join(appHome(), 'scenes'));
const out = name => path.resolve('examples/scenes', `${name}.codiescene`);
const replace = name => { for (const x of store.list()) if (x.name === name) store.remove(x.id); };
const img = (id, file, extra = {}) => ({ id, type: 'image', name: extra.name ?? id, src: store.addAsset(currentId, path.join(images, file)), fit: 'cover', scale: 1.05, parallax: 0.06, ...extra });
let currentId;

function make(file, scene, build) {
  replace(scene.name);
  currentId = store.create(scene);
  const s = store.get(currentId);
  store.save(currentId, { ...s, ...build() });
  // Export vers examples/scenes seulement si demandé (EXPORT=1).
  console.log(currentId, process.env.EXPORT ? store.exportTo(currentId, out(file)) : '');
}

// 1. Sans image : dégradés seulement.
make('coucher-de-soleil', { name: 'Exemple : coucher de soleil', author: 'Codie Wallpaper',
  description: 'Ciel dégradé, halo de soleil, brume au premier plan et vignette. Deux positions : debout à droite, puis mains dans le dos à gauche.' }, () => ({
  layers: [
    { id: 'sky', type: 'gradient', name: 'Ciel', colors: ['#2a1b4d', '#c2457a', '#ff9a4d', '#ffd59a'], angle: 180 },
    { id: 'sun', type: 'gradient', name: 'Halo du soleil', colors: ['#fff2c2ff', '#ffb36b88', '#ff7a5900'], radial: true, x: -0.35, y: -0.25, scale: 0.9, blend: 'screen', parallax: 0.15 },
    { id: 'ground', type: 'gradient', name: 'Collines', colors: ['#00000000', '#00000000', '#1c1030ee', '#0d0818'], angle: 180, y: -0.15, parallax: 0.3 },
    { id: 'character', type: 'character', name: 'Personnage' },
    { id: 'mist', type: 'gradient', name: 'Brume', colors: ['#ffffff00', '#ffd9c400', '#ffd9c428', '#ffe8dc50'], angle: 180, opacity: 0.8, blend: 'screen', parallax: 0.6 },
    { id: 'vignette', type: 'gradient', name: 'Vignette', colors: ['#00000000', '#00000000', '#000000aa'], radial: true, scale: 1.6, blend: 'multiply' },
  ],
  character: { cycle: 'sequence', transition: 1.4, greet: true, spots: [
    { id: 'right', name: 'Debout à droite', x: 0.4, y: -0.05, zoom: 1.1, rotation: -12, duration: 45, pose: { type: 'idle' } },
    { id: 'left', name: 'Mains dans le dos', x: -0.45, y: 0.05, zoom: 1.6, rotation: 18, duration: 30, pose: { type: 'builtin', id: 'handsBehindBack', hold: 2.4 } },
  ] },
  lighting: { ambient: { color: '#ffc6a8', intensity: 0.55 }, key: { color: '#ffb07a', intensity: 1.15, azimuth: -60, elevation: 12 }, rim: { color: '#ffd27a', intensity: 0.9, azimuth: 150, elevation: 15 } },
}));

// 2. Chambre douillette, nuit de pluie.
make('chambre-nuit-pluie', { name: 'Chambre douillette, nuit de pluie', author: 'Codie Wallpaper',
  description: 'Une chambre éclairée par une lampe de chevet, la pluie sur la ville derrière la fenêtre. Lumière chaude de la lampe, contre-jour bleuté de la fenêtre.' }, () => ({
  layers: [
    img('room', 'bedroom.jpg', { name: 'Chambre' }),
    { id: 'lamp', type: 'gradient', name: 'Lueur de la lampe', colors: ['#ffc27acc', '#ff9f4a44', '#ff8a3000'], radial: true, x: -0.37, y: 0.1, scale: 0.7, blend: 'screen', parallax: 0.06 },
    { id: 'character', type: 'character', name: 'Personnage' },
    { id: 'glow', type: 'gradient', name: 'Halo chaud (avant-plan)', colors: ['#ffb26b30', '#ffb26b00'], radial: true, x: -0.6, y: -0.2, scale: 1.6, blend: 'screen', parallax: 0.25 },
    { id: 'vignette', type: 'gradient', name: 'Vignette', colors: ['#00000000', '#00000000', '#0a0a2a99'], radial: true, scale: 1.7, blend: 'multiply' },
  ],
  character: { cycle: 'sequence', transition: 1.2, greet: true, spots: [
    { id: 'window', name: 'Près de la fenêtre', x: 0.08, y: -0.08, zoom: 0.95, rotation: -10, duration: 60, pose: { type: 'idle' } },
    { id: 'close', name: 'Près de toi', x: 0.45, y: 0, zoom: 1.9, rotation: -20, tilt: 6, duration: 40, pose: { type: 'calm' } },
  ] },
  lighting: { ambient: { color: '#8a93d6', intensity: 0.5 }, key: { color: '#ffb46e', intensity: 1.3, azimuth: -65, elevation: 10 }, rim: { color: '#7fa8ff', intensity: 1.1, azimuth: 165, elevation: 25 } },
}));

// 3. Toit de l'école au coucher du soleil.
make('toit-coucher-soleil', { name: 'Toit de l’école au coucher du soleil', author: 'Codie Wallpaper',
  description: 'Le soleil se couche derrière la ville. Contre-jour doré, ciel rose et brume de chaleur au premier plan.' }, () => ({
  layers: [
    img('roof', 'rooftop.jpg', { name: 'Toit' }),
    { id: 'sun', type: 'gradient', name: 'Éblouissement', colors: ['#fff1c8aa', '#ffc58044', '#ff9a5a00'], radial: true, x: -0.42, y: -0.18, scale: 1.1, blend: 'screen', parallax: 0.1 },
    { id: 'character', type: 'character', name: 'Personnage' },
    { id: 'haze', type: 'gradient', name: 'Brume dorée', colors: ['#ffd9a000', '#ffd9a000', '#ffcc9033'], angle: 180, blend: 'screen', parallax: 0.4 },
  ],
  character: { cycle: 'fixed', transition: 1, greet: true, spots: [
    { id: 'fence', name: 'Devant la clôture', x: 0.3, y: -0.03, zoom: 1.05, rotation: -25, tilt: -4, duration: 60, pose: { type: 'idle' } },
  ] },
  lighting: { ambient: { color: '#ffb7a0', intensity: 0.6 }, key: { color: '#ffd2a8', intensity: 0.9, azimuth: 40, elevation: 20 }, rim: { color: '#ffb35c', intensity: 1.8, azimuth: -160, elevation: 10 } },
}));

// 4. Ruelle néon sous la pluie.
make('ruelle-neon', { name: 'Ruelle néon sous la pluie', author: 'Codie Wallpaper',
  description: 'Une ruelle mouillée, éclairée par des enseignes roses et cyan. Lumière néon de chaque côté, vue légèrement en contre-plongée.' }, () => ({
  layers: [
    img('alley', 'neon.jpg', { name: 'Ruelle' }),
    { id: 'character', type: 'character', name: 'Personnage' },
    { id: 'pink', type: 'gradient', name: 'Reflet rose', colors: ['#ff4fb540', '#ff4fb500'], radial: true, x: 0.7, y: 0.2, scale: 1.3, blend: 'screen', parallax: 0.3 },
    { id: 'vignette', type: 'gradient', name: 'Vignette', colors: ['#00000000', '#00000000', '#000814bb'], radial: true, scale: 1.6, blend: 'multiply' },
  ],
  character: { cycle: 'fixed', transition: 1, greet: true, spots: [
    { id: 'street', name: 'Au milieu de la ruelle', x: -0.05, y: -0.1, zoom: 1.0, rotation: 8, tilt: -8, duration: 60, pose: { type: 'idle' } },
  ] },
  lighting: { ambient: { color: '#5fb8c9', intensity: 0.45 }, key: { color: '#ff6fc8', intensity: 1.4, azimuth: 70, elevation: 15 }, rim: { color: '#45e0ff', intensity: 1.6, azimuth: -120, elevation: 10 } },
}));
