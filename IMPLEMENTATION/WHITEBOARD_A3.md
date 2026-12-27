# A3: offline handwriting math recognition
Model: Pix2Text-MFR (MIT, breezedeus/pix2text-mfr), ONNX, ~118 MB. Downloaded manually, installed with npm run setup:model (see MODEL_SETUP_AR.md). Runtime: onnxruntime-web (MIT).
Flow: math strokes -> 384x384 -> worker -> LaTeX -> toMs() (latexToMathExpr) -> review/accept -> editor.
Tests: npm run test:ocr (raw RGBA 384x384 files), tsc, vite build, headless browser drawing x+2=5 with external requests blocked (read as X + 2 = 5: check letter case).
Limits: one expression per page (all math ink); syntax check uses mathjs, not the MS engine; confidence is a rough average, not calibrated; no handwriting dataset accuracy measured; not tested on Android/stylus; Arabic text is not recognised.
