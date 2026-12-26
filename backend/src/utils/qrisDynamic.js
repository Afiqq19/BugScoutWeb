async function getQrModules() {
  try {
    const [{ default: jsQR }, { default: QRCode }, { PNG }, { default: jpeg }] = await Promise.all([
      import('jsqr'),
      import('qrcode'),
      import('pngjs'),
      import('jpeg-js'),
    ]);
    return { jsQR, QRCode, PNG, jpeg };
  } catch (err) {
    console.warn('[QRIS Dynamic] Paket qrcode/jsqr belum terpasang di container:', err.message);
    return null;
  }
}

/**
 * Hitung CRC-16/CCITT-FALSE sesuai standar EMVCo / QRIS Bank Indonesia
 */
export function crc16Ccitt(input) {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i += 1) {
    crc ^= input.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function parseEmvTlv(payload) {
  const entries = [];
  let idx = 0;
  while (idx + 4 <= payload.length) {
    const tag = payload.slice(idx, idx + 2);
    const lenStr = payload.slice(idx + 2, idx + 4);
    const len = Number(lenStr);
    if (!/^\d{2}$/.test(lenStr) || idx + 4 + len > payload.length) {
      return null;
    }
    const value = payload.slice(idx + 4, idx + 4 + len);
    entries.push({ tag, value });
    idx += 4 + len;
  }
  return idx === payload.length ? entries : null;
}

export function isValidQrisPayload(payload) {
  const raw = String(payload || '').trim();
  if (!raw.startsWith('000201')) return false;
  const parsed = parseEmvTlv(raw);
  return Boolean(parsed && parsed.some((e) => e.tag === '58'));
}

/**
 * Mengubah string QRIS Statis sesuai formatMode:
 * - 'dynamic_010212'      : Tag 01=12 + Tag 54=nominal + CRC baru
 * - 'static_with_amount'  : Tag 01=11 (tetap statis) + Tag 54=nominal + CRC baru
 * - 'static_clean_barcode': Payload QRIS statis asli tanpa modifikasi nominal
 */
export function buildDynamicQrisPayload(staticPayload, amountRupiah, formatMode = 'dynamic_010212') {
  const raw = String(staticPayload || '').trim();
  if (formatMode === 'static_clean_barcode') {
    return raw;
  }
  const parsed = parseEmvTlv(raw);
  if (!parsed) {
    throw new Error('Payload QRIS tidak valid untuk konversi nominal otomatis.');
  }

  const cleanAmount = Math.max(1, Math.round(Number(amountRupiah || 0)));
  const amountStr = String(cleanAmount);

  const filtered = [];
  let insertedAmount = false;

  for (const item of parsed) {
    if (item.tag === '63') continue; // CRC dihitung ulang di akhir
    if (item.tag === '54') continue; // Ganti nominal lama
    if (item.tag === '01') {
      filtered.push({ tag: '01', value: formatMode === 'static_with_amount' ? '11' : '12' });
      continue;
    }
    if (item.tag === '58' && !insertedAmount) {
      filtered.push({ tag: '54', value: amountStr });
      insertedAmount = true;
    }
    filtered.push(item);
  }

  if (!insertedAmount) {
    filtered.push({ tag: '54', value: amountStr });
  }

  const body = filtered
    .map((e) => `${e.tag}${String(e.value.length).padStart(2, '0')}${e.value}`)
    .join('');

  const withCrcPrefix = `${body}6304`;
  return `${withCrcPrefix}${crc16Ccitt(withCrcPrefix)}`;
}

function tryJsQr(jsQR, rgba, width, height) {
  const decoded = jsQR(rgba, width, height, { inversionAttempts: 'attemptBoth' });
  return decoded?.data ? String(decoded.data).trim() : null;
}

function downscaleRgba(rgba, width, height, maxDim) {
  const ratio = Math.min(maxDim / width, maxDim / height);
  if (ratio >= 1) return null;
  const nw = Math.max(120, Math.round(width * ratio));
  const nh = Math.max(120, Math.round(height * ratio));
  const out = new Uint8ClampedArray(nw * nh * 4);
  for (let y = 0; y < nh; y += 1) {
    const sy = Math.min(height - 1, Math.floor(y / ratio));
    for (let x = 0; x < nw; x += 1) {
      const sx = Math.min(width - 1, Math.floor(x / ratio));
      const si = (sy * width + sx) * 4;
      const di = (y * nw + x) * 4;
      out[di] = rgba[si];
      out[di + 1] = rgba[si + 1];
      out[di + 2] = rgba[si + 2];
      out[di + 3] = rgba[si + 3];
    }
  }
  return { data: out, width: nw, height: nh };
}

/**
 * Mengekstrak string QRIS EMVCo dari gambar PNG/JPG (baik poster lengkap maupun barcode crop).
 */
export async function decodeQrisFromImageBuffer(buffer, mimeHint = '') {
  if (!buffer || buffer.length < 16) return null;
  const mods = await getQrModules();
  if (!mods) return null;
  const { jsQR, PNG, jpeg } = mods;

  let width = 0;
  let height = 0;
  let rgba = null;

  const isPng =
    mimeHint.includes('png') ||
    (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47);

  if (isPng) {
    const png = PNG.sync.read(buffer);
    width = png.width;
    height = png.height;
    rgba = new Uint8ClampedArray(png.data);
  } else {
    const jpg = jpeg.decode(buffer, { useTArray: true });
    width = jpg.width;
    height = jpg.height;
    rgba = new Uint8ClampedArray(jpg.data);
  }

  let result = tryJsQr(jsQR, rgba, width, height);
  if (!result && (width > 900 || height > 900)) {
    const scaled = downscaleRgba(rgba, width, height, 800);
    if (scaled) result = tryJsQr(jsQR, scaled.data, scaled.width, scaled.height);
  }
  if (!result && (width > 600 || height > 600)) {
    const scaled2 = downscaleRgba(rgba, width, height, 520);
    if (scaled2) result = tryJsQr(jsQR, scaled2.data, scaled2.width, scaled2.height);
  }

  return result && isValidQrisPayload(result) ? result : null;
}

export async function decodeQrisFromDataUrl(dataUrl) {
  const m = String(dataUrl || '').trim().match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/i);
  if (!m) return null;
  const mime = m[1].toLowerCase();
  if (mime === 'image/webp') return null;
  const buf = Buffer.from(m[2], 'base64');
  return decodeQrisFromImageBuffer(buf, mime);
}

/**
 * Menghasilkan gambar QR barcode bersih (kotak barcode saja, putih bersih) untuk nominal tertentu.
 */
export async function renderQrBarcodeDataUrl(payload) {
  const mods = await getQrModules();
  if (!mods) return '';
  return mods.QRCode.toDataURL(payload, {
    width: 460,
    margin: 4,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });
}

export async function generateDynamicQrisBarcode({
  staticPayload,
  rawQrisImageDataUrl,
  amount,
  formatMode = 'dynamic_010212',
}) {
  let payload = staticPayload && isValidQrisPayload(staticPayload) ? staticPayload : null;
  if (!payload && rawQrisImageDataUrl) {
    payload = await decodeQrisFromDataUrl(rawQrisImageDataUrl);
  }
  if (!payload) return { isDynamic: false, barcodeImage: rawQrisImageDataUrl || '', payload: null };

  const targetPayload = buildDynamicQrisPayload(payload, amount, formatMode);
  const barcodeImage = await renderQrBarcodeDataUrl(targetPayload);
  return {
    isDynamic: Boolean(barcodeImage) && formatMode !== 'static_clean_barcode',
    barcodeImage: barcodeImage || rawQrisImageDataUrl || '',
    payload: targetPayload,
    extractedStaticPayload: payload,
  };
}
