# Pen tabs and scanning
- ✎ opens sketch.pen; pen("name") + Run opens/creates name.pen. Ink is stored as JSON in the workspace file.
- Canvas scrolls vertically; math ink is split into equations by vertical gaps. Insert writes to <name>.ms.
- scan("name") + Run asks for the image/PDF, reads it line by line, inserts below the command (the command becomes a comment).
- Uncertain results are inserted as comments. Math only: no Arabic/prose OCR, no multi-column layout.
- Advanced Mathematics window removed; its MS functions remain.
Tests: npm run test:whiteboard, test:ocr, headless browser run (handwritten 4, printed PNG/PDF, scrolling, reload).
