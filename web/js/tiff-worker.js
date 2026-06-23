importScripts('/web/js/utif.js');

onmessage = function (e) {
  const { id, buffer } = e.data;
  try {
    const ifds = UTIF.decode(buffer);
    const first = ifds[0];
    UTIF.decodeImage(buffer, first, ifds);
    const rgba = UTIF.toRGBA8(first);
    const { width, height } = first;

    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    const imageData = new ImageData(new Uint8ClampedArray(rgba.buffer), width, height);
    ctx.putImageData(imageData, 0, 0);

    canvas.convertToBlob({ type: 'image/webp' }).then((blob) => {
      postMessage({ id, blob });
    }).catch((err) => {
      postMessage({ id, error: String(err) });
    });
  } catch (err) {
    postMessage({ id, error: String(err) });
  }
};
