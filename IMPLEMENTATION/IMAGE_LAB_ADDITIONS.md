# Image Lab — current implementation

The Image Lab window is implemented in `public/image-lab.html`; the built copy is `dist/image-lab.html`.

## Image formats and precision

- RGB images can be imported through the standard image picker. The editor keeps the source values in a 16-bit normalized internal representation and lets the user process at 8-bit or 16-bit precision.
- For browser-decoded PNG/JPEG files, the browser's canvas decoder normally provides 8-bit channel values. To preserve real 16-bit samples, use uncompressed 16-bit RAW, binary P5 PGM, or binary P6 PPM.
- RAW import supports 16-bit grayscale and interleaved RGB. The user supplies width, height, channel count, and byte order.
- Binary PGM/PPM import supports 8-bit and 16-bit samples; 16-bit Netpbm samples are read in big-endian order.
- The 16-bit image export writes P6 RGB PPM with a 65535 maximum sample value.

## Upload resizing and performance

- Images retain their uploaded dimensions by default instead of being forcibly reduced to 640 pixels.
- Optional upload resizing lets the user provide a target width and height, with an option to preserve the aspect ratio. High-quality browser resampling is used.
- To bound memory use, the Image Lab caps working images at 2.5 megapixels. If an uploaded or requested size exceeds the cap, dimensions are scaled down proportionally.
- The image is only re-mapped when crop, rotation, flip, or wave settings actually require a geometric transform. Median filtering reuses a typed-array work buffer and uses quick-select for the median, neighbourhood filters iterate only the selected ROI, and convolution processes pixels in animation batches.
- The matrix view renders the visible viewport rather than building a DOM element for every matrix value.

## Zoom

The image view includes zoom out, zoom in, and fit controls. Zoom ranges from 25% to 800% of the current fit-to-view scale. ROI pointer coordinates are calculated against the displayed canvas size, so selection remains aligned while zoomed.

## Region of interest

Enable the mouse-icon **Select ROI** tool and drag a rectangle over the image. The selection is shown over the image and as a yellow rectangle around the matching cells in the numeric matrix view. Switching to the matrix view scrolls to the beginning of the selected region when possible.

Color, brightness/contrast, gamma, saturation, grayscale, sepia, inversion, vignette, thresholding, noise, median, blur, sharpen, edge detection, and convolution operate only inside ROI. Values outside the ROI remain unchanged. Geometric operations (crop, rotation, flips, and wave remapping) remain image-wide because they change image coordinates or dimensions; this is disclosed in the ROI help text.

## Matrix export

The matrix toolbar can export the currently selected channel (Gray, R, G, or B) in three formats:

- **Excel:** a real `.xlsx` workbook. The selected ROI cells use a yellow fill in the worksheet. To avoid a long synchronous export and excessive memory use, XLSX export is capped at 250,000 cells.
- **TXT:** tab-delimited numeric values, with image dimensions, channel, and ROI metadata in a comment header.
- **HTML:** an HTML table; ROI cells are highlighted in yellow.

TXT and HTML exports yield between row batches to keep the page responsive. The working image limit remains 2.5 megapixels.

## Matrix import and image conversion

The matrix upload control accepts CSV, TSV, numeric TXT, HTML tables, `.xlsx` workbooks (first worksheet), and Excel 2003 SpreadsheetML XML. Legacy binary `.xls` files should be saved as `.xlsx` or CSV before importing.

The selected conversion mode is applied on upload:

- **RGB:** the matrix intensity is copied into the R, G, and B channels.
- **16-bit grayscale:** values are normalized over the input matrix range to 0–65535, then exported automatically as 16-bit PPM.
- **8-bit grayscale:** values are normalized to 0–255 and automatically exported as PNG.
- **Black & white:** values are split at the midpoint of the matrix's minimum and maximum, then automatically exported as PNG.

Matrix dimensions are limited to 2.5 megapixels. The generated image opens in the Image view after conversion.

## Convolution teaching view

The Convolution tab displays the original and output images side by side. It supports editable 3×3, 5×5, and 7×7 kernels with identity, box blur, Gaussian, sharpen, and Laplacian presets. The kernel window can be moved with X/Y fields, sliders, or previous/next controls.

For the selected position, the panel shows sampled RGB values, each multiplication by its kernel weight, the sum expression, and resulting values. **Apply this pixel** writes the displayed calculation to one output pixel. **Run convolution** progressively builds the output; pause/resume and reset are available. When ROI is active, pixels outside it remain unchanged.
