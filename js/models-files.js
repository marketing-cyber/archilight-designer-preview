// Which products have a real 3D model (.glb). No three.js here, so plain logic and tests can use it.
// Add decorative models by product id, downlights and track heads by handle.
import { GLB_HEADS } from './model-data.js';

export const GLB_FILES = Object.fromEntries(Object.entries(GLB_HEADS).map(([handle, m]) => [handle, m.file]));
