// Profile photos of care recipients
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from './firebase';
import { spacePath } from './space';

export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export function photoError(file) {
  if (!PHOTO_TYPES.includes(file.type)) return 'Unsupported format. Use JPG, PNG, WebP, or GIF.';
  if (file.size > 20 * 1024 * 1024) return 'File is too large. Maximum size is 20 MB.';
  return '';
}

function resizeImage(file, maxPx, quality) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (val) => { if (!settled) { settled = true; resolve(val); } };
    // Fall back to original file after 8 seconds if canvas stalls
    const timer = setTimeout(() => done(file), 8000);
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      clearTimeout(timer);
      try {
        const scale = Math.min(1, maxPx / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        canvas.toBlob(b => done(b || file), 'image/jpeg', quality);
      } catch { done(file); }
    };
    img.onerror = () => { clearTimeout(timer); done(file); };
    img.src = url;
  });
}

/** Saves the photo and returns its address. */
export async function uploadRecipientPhoto(uid, orgId, recipientId, file) {
  const blob = await resizeImage(file, 600, 0.85);
  const fileRef = ref(storage, `${spacePath(uid, orgId)}/photos/${recipientId}`);
  await uploadBytes(fileRef, blob, { contentType: blob !== file ? 'image/jpeg' : file.type });
  return getDownloadURL(fileRef);
}
