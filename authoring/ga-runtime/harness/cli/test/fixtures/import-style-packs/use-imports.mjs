import { MeshoptDecoder } from './meshopt_decoder.mjs';

const assets = new URL('assets/', document.baseURI);
const pack = `style-${document.documentElement.dataset.pack}`;
const response = await fetch(new URL('manifest.json', assets));
if (!response.ok) throw new Error('asset manifest is unavailable');
const manifest = await response.json();

export function entryFor(source, kind) {
  const sourcePath = `${pack}/${source}`;
  const bundle = manifest.imports.find((entry) => entry.sourceAsset === sourcePath);
  return manifest.assets.find((entry) => entry.kind === kind && entry.parentAsset === bundle?.id && bundle?.id);
}

export async function loadModel(loader, file) {
  const imported = entryFor(file, 'model');
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(new URL(imported?.path ?? `${pack}/${file}`, assets).href);
  if (imported) {
    const res = await fetch(new URL(imported.parts, assets));
    if (!res.ok) throw new Error('model metadata is unavailable');
    const report = await res.json();
    const markers = {};
    gltf.scene.traverse((node) => {
      const marker = node.userData.gaAsset;
      if (marker) markers[`${marker.type}/${marker.name}`] = node;
    });
    window.importedModels ??= {};
    window.importedModels[file] = { gltf, markers, report };
  }
  return gltf.scene;
}

export function soundUrl(file) {
  const imported = entryFor(file.split('/').at(-1), 'audio');
  return new URL(imported?.path ?? file.replace(/^assets\//, ''), assets).href;
}
