// Profile photo, kept in this browser.
// shortcut: stored in localStorage (one device only); move to Supabase Storage + a profiles.avatar_url column to sync across devices.
const keyFor = (userId) => `omni-avatar:${userId}`;
export const AVATAR_EVENT = "omni-avatar-change";

export function getAvatar(userId) {
  try {
    return (userId && localStorage.getItem(keyFor(userId))) || null;
  } catch {
    return null;
  }
}

export function setAvatar(userId, dataUrl) {
  try {
    if (dataUrl) localStorage.setItem(keyFor(userId), dataUrl);
    else localStorage.removeItem(keyFor(userId));
  } catch {
    // storage full or blocked: the photo just isn't kept
  }
  window.dispatchEvent(new Event(AVATAR_EVENT));
}

// Shrinks a picked image to a 160px square JPEG so it stays small.
export function resizeImage(file, size = 160) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.width, img.height);
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      canvas
        .getContext("2d")
        .drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file isn't an image we can read."));
    };
    img.src = url;
  });
}
