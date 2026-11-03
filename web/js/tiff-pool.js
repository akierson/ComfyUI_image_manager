(function () {
  const POOL_SIZE = 4;
  const workers = [];
  const pending = new Map();
  let nextId = 0;
  let nextWorker = 0;

  function getWorker() {
    if (workers.length < POOL_SIZE) {
      const w = new Worker('/image-manager/js/tiff-worker.js');
      w.onmessage = (e) => {
        const { id, blob, error } = e.data;
        const job = pending.get(id);
        if (!job) return;
        pending.delete(id);
        if (error) job.reject(new Error(error));
        else job.resolve(blob);
      };
      workers.push(w);
    }
    const w = workers[nextWorker % POOL_SIZE];
    nextWorker++;
    return w;
  }

  function decodeTiff(arrayBuffer) {
    return new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      const worker = getWorker();
      worker.postMessage({ id, buffer: arrayBuffer }, [arrayBuffer]);
    });
  }

  const FAILED = Symbol('tiff-decode-failed');
  const cache = new Map();

  function isTiff(bytes) {
    if (bytes.length < 4) return false;
    const isLE = bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00;
    const isBE = bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a;
    return isLE || isBE;
  }

  async function resolveImageSrc(uuid) {
    if (cache.has(uuid)) return cache.get(uuid);

    const promise = (async () => {
      const res = await fetch(`/image-manager/api/image/${uuid}`);
      const buffer = await res.arrayBuffer();
      const bytes = new Uint8Array(buffer);

      if (!isTiff(bytes)) {
        return URL.createObjectURL(new Blob([buffer]));
      }

      try {
        const blob = await decodeTiff(buffer);
        return URL.createObjectURL(blob);
      } catch (err) {
        return FAILED;
      }
    })();

    cache.set(uuid, promise);
    return promise;
  }

  function _applyResolvedSrc(el, result) {
    const isSvg = el.namespaceURI === 'http://www.w3.org/2000/svg';
    if (result === FAILED) {
      if (isSvg) el.setAttribute('href', '');
      else el.src = '';
      el.classList.add('im-decode-failed');
      el.setAttribute('title', 'Failed to decode image');
      return;
    }
    if (isSvg) el.setAttribute('href', result);
    else el.src = result;
  }

  const lazyObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const el = entry.target;
      lazyObserver.unobserve(el);
      const uuid = el.dataset.imUuid;
      resolveImageSrc(uuid).then(result => _applyResolvedSrc(el, result));
    }
  }, { rootMargin: '200px' });

  function observeLazyImage(el) {
    if (!el.dataset.imUuid) return;
    lazyObserver.observe(el);
  }

  function observeLazyImages(root) {
    (root || document).querySelectorAll('[data-im-uuid]').forEach(observeLazyImage);
  }

  window.decodeTiff = decodeTiff;
  window.resolveImageSrc = resolveImageSrc;
  window.TIFF_DECODE_FAILED = FAILED;
  window.observeLazyImage = observeLazyImage;
  window.observeLazyImages = observeLazyImages;
})();
