import { analyse, N } from './engine.js';

self.onmessage = ({ data }) => {
  let art = null;
  try {
    art = analyse(new Uint8ClampedArray(data.buffer), N);
  } catch {
    art = null;
  }
  self.postMessage({ id: data.id, art });
};
