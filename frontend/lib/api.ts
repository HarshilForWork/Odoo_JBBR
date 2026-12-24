// In production the API is served from the same domain as the site
export const API = (
  process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "production" ? "" : "http://localhost:5001")
).replace(/\/$/, "");

// Vercel rejects request bodies over 4.5MB, so all images in one post share this budget
export const MAX_UPLOAD = 4 * 1024 * 1024;

// Uploaded images are stored as paths; old rows hold absolute URLs
export const imageUrl = (url: string) => (url.startsWith("http") ? url : `${API}${url}`);
