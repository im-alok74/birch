// Cloudinary media for the home page (cloud name efgleg53, folder birch/). Replace the files in Cloudinary to change them.
const BASE = "https://res.cloudinary.com/efgleg53";

/** Looping, muted background video, kept small for the free Cloudinary plan: first 15 seconds only (eo_15), 720 px wide, low quality, no sound (ac_none). f_auto picks mp4 or webm per browser. */
export const HERO_VIDEO = `${BASE}/video/upload/eo_15,w_720,q_auto:low,ac_none,f_auto:video/v1794064283/birch/hero/hero-video`;
/** First frame, shown while the video loads and for people who prefer reduced motion. */
export const HERO_POSTER = `${BASE}/video/upload/so_1,w_1024,f_auto,q_auto/v1794064283/birch/hero/hero-video.jpg`;
/** Framed photo beside the headline. */
export const HERO_PHOTO = `${BASE}/image/upload/v1794064248/birch/gallery/entrance-night.jpg`;
