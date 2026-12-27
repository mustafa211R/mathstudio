# MathStudio v24 — Image Analysis Lab

## Overview

The Image Lab now includes a separate **Analysis Lab** workspace while retaining the existing image editor, matrix view, ROI tools, convolution walkthrough, upload/resize controls, and matrix import/export features.

The analysis engine is implemented in browser JavaScript and a dedicated Web Worker (`public/image-analysis.worker.js`). Image display and overlays use Canvas 2D; the 3D surface uses WebGL when available and a Canvas 2D fallback when WebGL cannot be created. The design leaves a clear seam for a future WebAssembly implementation, but no WASM module is bundled in this version.

## Comparative noise-removal experiment

The experiment presents the clean reference, a synthetically corrupted input, and five results side by side:

| Algorithm | Current implementation |
|---|---|
| Gaussian | Separable 5×5 Gaussian, sigma = 1.15 |
| Median | Per-channel 3×3 median |
| Bilateral | 5×5 spatial/range-weighted filter |
| Wiener | Adaptive 5×5 local mean/variance filter using the user-supplied noise variance |
| Non-local Means | Fast approximation: local 3×3 patch-mean similarity over a 5×5 search neighborhood; it is **not** a full patch-distance NLM implementation |

Noise generation supports additive Gaussian, impulse (salt-and-pepper), and multiplicative speckle noise. The source image is treated as the clean ground truth, noise is added inside the active ROI (or the full image when no ROI is active), and the five filters are evaluated against that same clean reference.

### Reported metrics

- **MSE**: mean squared error over RGB samples in the evaluation region.
- **PSNR**: `10 log10(255² / MSE)` dB; infinite when MSE is zero.
- **SSIM**: local structural similarity. This implementation averages 8×8 local windows on a 4-pixel stride, using population variance/covariance and the standard 8-bit constants `C1 = 6.5025` and `C2 = 58.5225`. It is a compact block-window implementation rather than a Gaussian-windowed reference implementation.
- **Execution time**: measured with `performance.now()` around each filter operation in the worker; it excludes image upload and canvas presentation.

All five results are progressively returned to the UI. Worker progress events update the live status/progress indicator. The user can stop an active experiment, which terminates its worker.

## Other analysis tools

### 3D Image Surface

Displays image luminance as surface height and sampled source colors as surface color. Density and height controls adjust the mesh. Drag to rotate and use the mouse wheel to zoom. WebGL is preferred; Canvas 2D is used as a compatibility fallback.

### Pixel Inspector

Shows image coordinates and RGB values at the pointer position. Clicking locks a sample. The numeric readout also includes HSV, HSL, YCbCr (BT.601), and CIE Lab values (sRGB, D65 reference white).

### Color Space Laboratory

Converts the source into RGB, HSV, HSL, YCbCr, or Lab. `All` packs normalized target-space channels into an RGB preview; selecting one component displays that component as grayscale. Numerical values remain available in Pixel Inspector.

### Image Registration

Loads a second image, resamples it to the current source dimensions, and estimates a translation by normalized cross-correlation (coarse search followed by local refinement). It presents the aligned reference and an absolute-difference view, with translation, NCC, and ROI-aware MSE. Current registration is **translation-only**; rotation, scale, perspective, and non-rigid registration are not included.

### Object Detection

Uses a configurable bright/dark threshold and 4-connected component extraction to report candidate bounding boxes, area, and mean luminance. It is a classical image-analysis detector, not a semantic object-recognition model: it does not label a region as a car, person, or other learned category.

### Segmentation Lab

Provides RGB K-means clustering (2–8 clusters) and threshold-based connected components. It visualizes the segmented result and reports cluster counts/centers or connected-region measurements. K-means uses seeded-by-random-pixel initial centers, so cluster numbering can vary between runs.

## Workspace panels

- **Image Workspace**: multi-result comparison cards and aligned/segmented preview canvases.
- **Algorithm Explorer**: selects an algorithm and displays its formula and notes.
- **Live Visualization**: worker progress and current operation status.
- **Mathematical Inspector**: metric definitions, equations, and the latest computed values.
- **Experiment Console**: experiment start/completion and result log.
- **Performance Analyzer**: a bar chart of recent measured execution times.

## Performance and ROI behavior

Heavy denoising, segmentation, registration, and color conversion tasks run in a dedicated Web Worker. The main thread remains available for interaction and painting results as they arrive. Gaussian uses separable passes; Wiener uses summed-area tables for local mean/variance; the worker transfers result buffers instead of cloning their pixel data.

When an ROI is active, denoising and its quality metrics, segmentation, object extraction, and color-space conversion operate within that region; pixels outside the ROI are preserved in the output. Registration searches and computes its reported MSE over the ROI, while the aligned/difference previews remain full-frame. The 3D surface and pixel inspector can inspect the full image.

The analysis worker currently converts the source into a floating-point 0–255 working buffer. This keeps fractional precision when the input originates from 16-bit data, but the denoising metrics use an 8-bit display scale (MAX = 255), not a native 16-bit MAX = 65535 scale.

## Limitations and next steps

1. Non-local Means is a fast local-statistics approximation, not an exhaustive textbook NLM implementation.
2. Object detection is threshold/connected-component based. A semantic detector would require an optional trained model (for example, an ONNX model) and a runtime.
3. Registration handles translation only.
4. WebGL availability depends on the browser/device; the Canvas fallback is intended for compatibility.
5. There is no WebAssembly binary in this release. WASM can later replace worker kernels without changing the workspace contract.
6. Very large images require more CPU time and memory even though the UI remains responsive. Runtime depends on image dimensions, ROI size, browser, and device.

## Files

- `public/image-lab.html` — Image Lab and Analysis Lab interface.
- `public/image-analysis.worker.js` — worker algorithms and metric calculations.
- `IMPLEMENTATION/IMAGE_ANALYSIS_LAB.md` — this guide.
- `scripts/test-image-analysis-worker.mjs` — repeatable worker-level smoke tests.

## Verification performed for this package

- Worker smoke tests pass for all five denoisers and finite MSE/PSNR/SSIM/timing outputs, translation recovery at small and larger odd shifts, K-means segmentation, threshold components, and Lab component conversion.
- Chromium UI test on a synthetic 112×84 RGB image completed all five denoising rows, Pixel Inspector sampling, Lab/a* conversion, translation registration (`Δx = 3`, `Δy = 2`, `NCC = 1.0000`), object candidate extraction, and K-means segmentation. No page exceptions or browser console errors were recorded.
- In the available headless Chromium, WebGL could not be created; the Canvas 2D 3D-surface fallback was exercised. The WebGL shader/render path is included but was not verified on a GPU-enabled browser in this environment.
- A full Vite rebuild was not completed because dependencies could not be installed in offline mode (`esbuild` was not present in the local npm cache). The updated public Image Lab and worker were copied into `dist/` so the packaged built app loads the new static assets; run `npm ci` followed by `npm run build` in a network-enabled development environment for a clean rebuild.
