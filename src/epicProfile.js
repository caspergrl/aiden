// ─── Epic patient profile (name + photo thumbnail) ────────────────────────────
// Reads the FHIR Patient resource for a connected MyChart account and returns a
// display name and a small square JPEG thumbnail (data URL, ~64px) that is safe
// to store in Firestore alongside the connection metadata. Never throws: a
// missing name or photo just comes back as ''.
// Kept in sync with the copy in the other app (aiden-project / aiden-web).

// Connecting to Epic only reaches their test system until they approve Aiden, so
// it's hidden. Set VITE_SHOW_EPIC=true in .env to work on it.
export const SHOW_EPIC = import.meta.env.VITE_SHOW_EPIC === 'true';

const THUMB_PX = 64;

function pickName(names = []) {
  const n = names.find(x => x.use === 'usual')
         || names.find(x => x.use === 'official')
         || names[0];
  if (!n) return '';
  if (n.text) return n.text.trim();
  return [...(n.given || []), n.family].filter(Boolean).join(' ').trim();
}

function blobToThumb(blob) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.width, img.height);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = THUMB_PX;
      canvas.getContext('2d').drawImage(
        img,
        (img.width - side) / 2, (img.height - side) / 2, side, side,
        0, 0, THUMB_PX, THUMB_PX,
      );
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(''); };
    img.src = url;
  });
}

async function photoToThumb(photo, accessToken) {
  if (!photo) return '';
  try {
    let blob;
    if (photo.data) {
      const bin = atob(photo.data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      blob = new Blob([bytes], { type: photo.contentType || 'image/jpeg' });
    } else if (photo.url) {
      const resp = await fetch(photo.url, { headers: { Authorization: `Bearer ${accessToken}` } });
      if (!resp.ok) return '';
      blob = await resp.blob();
    } else {
      return '';
    }
    return await blobToThumb(blob);
  } catch {
    return '';
  }
}

export async function fetchEpicPatientProfile(fhirBase, accessToken, patientId) {
  if (!patientId || !accessToken) return { patientName: '', patientPhoto: '' };
  try {
    const resp = await fetch(`${fhirBase}/Patient/${encodeURIComponent(patientId)}`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/fhir+json' },
    });
    if (!resp.ok) return { patientName: '', patientPhoto: '' };
    const patient = await resp.json();
    const photo = (patient.photo || []).find(p => p.data || p.url);
    return {
      patientName:  pickName(patient.name),
      patientPhoto: await photoToThumb(photo, accessToken),
    };
  } catch {
    return { patientName: '', patientPhoto: '' };
  }
}

export function epicInitials(name = '') {
  return name.split(/\s+/).filter(Boolean).map(p => p[0]).join('').slice(0, 2).toUpperCase();
}
