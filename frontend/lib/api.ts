export const API = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001").replace(/\/$/, "");

// Uploaded images are stored as paths; old rows hold absolute URLs
export const imageUrl = (url: string) => (url.startsWith("http") ? url : `${API}${url}`);
