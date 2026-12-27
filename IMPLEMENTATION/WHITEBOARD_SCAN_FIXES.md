# Whiteboard and Scan Corrections

This revision refines the whiteboard tools and makes workspace image/PDF scanning work with the `scan("filename")` command.

## Recognition classification

- OCR output is classified as either `equation` or `note` before insertion.
- Plain words and labels are inserted as `#` comments, so they are not evaluated as mathematical expressions.
- Geometric primitive detection checks straight strokes in any direction, including diagonal lines, and closed outlines. A primitive-like group that OCR turns into a lone digit or variable remains a note unless the OCR output contains a clear mathematical operator or function structure.
- Explicit expressions such as `x+2=5`, `a-b`, and `f(x)` remain equations.

This is a practical heuristic around the OCR model, not a guarantee that every ambiguous handwritten symbol can be interpreted perfectly. Ambiguous non-geometric input should be reviewed by the user.

## Whiteboard tools

- Compact icon controls are used for math pen, notes pen, eraser, pan, and geometric shapes.
- A fixed Paint-inspired 24-color palette replaces the complex color control.
- Brush width is adjustable from 1 to 40 px with a live tip preview.
- Brush styles include Pen, Brush, Pencil, Marker, Highlighter, Calligraphy 1/2, Airbrush, Oil, Crayon, Natural Pencil, and Watercolor.
- Stroke display uses smooth quadratic interpolation; the Smooth Stroke action applies Chaikin corner cutting to the stored points while retaining endpoints and pressure values.

## Scan workflow

- Newly imported image and PDF files are stored as data URLs plus MIME type, not decoded into text.
- `scan("file.png")` resolves a matching workspace asset and scans it directly.
- PDF pages are rendered with PDF.js; image files are decoded and segmented into writing bands before OCR.
- Scan Image or PDF is also available from the command palette.
- Old workspace entries imported by earlier versions may contain text instead of the original binary asset. For those entries, choose the original image/PDF once when prompted; the binary payload is then stored in the workspace and subsequent `scan(...)` calls can use it directly.
- Asset data is retained when a file is downloaded or the workspace is exported as a ZIP.

## Validation

Run `npm run test:whiteboard` to validate classification, diagonal geometry detection, brush persistence, and stroke smoothing. Run `npm run build` to produce the app bundle after installing dependencies.
