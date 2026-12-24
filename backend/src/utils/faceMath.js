/**
 * Utilitas Biometrik Wajah (128-dimensi face descriptor)
 * Validasi vektor & perhitungan Euclidean Distance di sisi server.
 */

export const FACE_DESCRIPTOR_LENGTH = 128;
export const FACE_MATCH_THRESHOLD = 0.48; // Semakin kecil = semakin ketat (standar face-api: 0.45 - 0.50)
export const MAX_AUTH_ATTEMPTS = 3;
export const LOCKOUT_DURATION_MS = 5 * 60 * 1000; // 5 menit

export function normalizeFaceDescriptor(raw) {
  if (!Array.isArray(raw) || raw.length !== FACE_DESCRIPTOR_LENGTH) {
    throw new Error(`Descriptor wajah harus berupa array tepat ${FACE_DESCRIPTOR_LENGTH} angka.`);
  }
  const vec = raw.map((n) => Number(n));
  if (vec.some((n) => !Number.isFinite(n))) {
    throw new Error('Descriptor wajah mengandung nilai tidak valid.');
  }
  return vec;
}

export function euclideanDistance(vecA, vecB) {
  if (vecA.length !== vecB.length) {
    throw new Error('Dimensi descriptor wajah tidak cocok.');
  }
  let sum = 0;
  for (let i = 0; i < vecA.length; i += 1) {
    const diff = vecA[i] - vecB[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

export function compareFaceDescriptors(storedDescriptor, probeDescriptor) {
  const a = normalizeFaceDescriptor(storedDescriptor);
  const b = normalizeFaceDescriptor(probeDescriptor);
  const distance = euclideanDistance(a, b);
  const matched = distance <= FACE_MATCH_THRESHOLD;
  const confidence = Math.max(0, Math.min(100, Math.round((1 - distance) * 100)));
  return { matched, distance: Number(distance.toFixed(4)), confidence };
}
