// Génère des arrière-plans avec ComfyUI (Qwen-Image) en local.
//   node scripts/comfy-generate.mjs <dossier de sortie> <nom>="<prompt>" [...]
// ComfyUI doit tourner sur http://127.0.0.1:8188.
import fs from 'node:fs';
import path from 'node:path';

const HOST = process.env.COMFY || 'http://127.0.0.1:8188';
const [outDir, ...jobs] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });

const NEGATIVE = 'people, person, girl, boy, character, human, face, text, watermark, logo, signature, blurry, lowres, deformed, cropped';

function workflow(prompt, seed, { width = 1664, height = 928, lora = 0.7 } = {}) {
  return {
    1: { class_type: 'UNETLoader', inputs: { unet_name: 'qwen_image_fp8_e4m3fn.safetensors', weight_dtype: 'default' } },
    2: { class_type: 'CLIPLoader', inputs: { clip_name: 'qwen_2.5_vl_7b_fp8_scaled.safetensors', type: 'qwen_image', device: 'default' } },
    3: { class_type: 'VAELoader', inputs: { vae_name: 'qwen_image_vae.safetensors' } },
    4: { class_type: 'LoraLoaderModelOnly', inputs: { model: ['1', 0], lora_name: 'illustration-1.0-qwen-image.safetensors', strength_model: lora } },
    5: { class_type: 'ModelSamplingAuraFlow', inputs: { model: ['4', 0], shift: 3.1 } },
    6: { class_type: 'CLIPTextEncode', inputs: { clip: ['2', 0], text: prompt } },
    7: { class_type: 'CLIPTextEncode', inputs: { clip: ['2', 0], text: NEGATIVE } },
    8: { class_type: 'EmptySD3LatentImage', inputs: { width, height, batch_size: 1 } },
    9: { class_type: 'KSampler', inputs: { model: ['5', 0], positive: ['6', 0], negative: ['7', 0], latent_image: ['8', 0], seed, steps: 28, cfg: 2.5, sampler_name: 'euler', scheduler: 'simple', denoise: 1 } },
    10: { class_type: 'VAEDecode', inputs: { samples: ['9', 0], vae: ['3', 0] } },
    11: { class_type: 'SaveImage', inputs: { images: ['10', 0], filename_prefix: 'codie-wallpaper' } },
  };
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
for (const job of jobs) {
  // nom[@LxH][!] = prompt ; « ! » désactive le style illustration (LoRA).
  const i = job.indexOf('=');
  const m = /^([\w-]+)(?:@(\d+)x(\d+))?(!)?$/.exec(job.slice(0, i));
  const name = m[1], prompt = job.slice(i + 1);
  const size = m[2] ? { width: Number(m[2]), height: Number(m[3]) } : {};
  const seed = Math.floor(Math.random() * 2 ** 31);
  const r = await fetch(`${HOST}/prompt`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt: workflow(prompt, seed, { ...size, lora: m[4] ? 0 : 0.7 }) }) });
  const { prompt_id: id, error, node_errors: ne } = await r.json();
  if (!id) { console.error(name, error, JSON.stringify(ne).slice(0, 400)); continue; }
  const t0 = Date.now();
  let out = null;
  while (!out && Date.now() - t0 < 15 * 60000) {
    await sleep(3000);
    const h = await (await fetch(`${HOST}/history/${id}`)).json();
    const entry = h[id];
    if (entry?.status?.status_str === 'error') { console.error(name, 'erreur', JSON.stringify(entry.status.messages).slice(0, 400)); break; }
    out = entry?.outputs?.['11']?.images?.[0];
  }
  if (!out) continue;
  const img = await fetch(`${HOST}/view?filename=${encodeURIComponent(out.filename)}&subfolder=${encodeURIComponent(out.subfolder)}&type=${out.type}`);
  const dest = path.join(outDir, `${name}.png`);
  fs.writeFileSync(dest, Buffer.from(await img.arrayBuffer()));
  console.log(`${dest} (${Math.round((Date.now() - t0) / 1000)} s, graine ${seed})`);
}
