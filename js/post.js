// Post-processing: HDR render with MSAA, soft bloom on bright things
// (lights, stars, flames, rainbows), then tone mapping. Can be switched
// off at runtime for slower devices, falling back to a direct render.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export class Post {
  constructor(renderer, { samples = 4, enabled = true } = {}) {
    this.renderer = renderer;
    this.enabled = enabled && renderer.capabilities.isWebGL2;
    this.composer = new EffectComposer(renderer);
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) rt.samples = samples;
    this.renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.45, 2.2);
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }
  setSize(w, h, pixelRatio) {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
  }
  render(scene, camera) {
    if (!this.enabled) { this.renderer.render(scene, camera); return; }
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
    this.composer.render();
  }
}
