// Loads MediaPipe (hand tracking). Uses the copy bundled in /vendor/mediapipe when it exists (fast, no outside servers),
// otherwise falls back to jsDelivr and Google, exactly like before.
const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21', LOCAL = './vendor/mediapipe';
let local = true, mod;
try { mod = await import(LOCAL + '/vision_bundle.mjs'); } catch (e) { local = false; mod = await import(CDN + '/vision_bundle.mjs'); }
export const { GestureRecognizer, FilesetResolver, DrawingUtils } = mod;
export const WASM = local ? LOCAL + '/wasm' : CDN + '/wasm';
let model = 'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task';
try { const r = await fetch(LOCAL + '/gesture_recognizer.task', { method: 'HEAD' }); if (r.ok && !/text\/html/.test(r.headers.get('content-type') || '')) model = LOCAL + '/gesture_recognizer.task'; } catch (e) {}
export const MODEL = model;
export const BUNDLED = { library: local, model: model.startsWith('./') };
