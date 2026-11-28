// Global next/image loader: Cloudinary resizes and picks the best format (f_auto). "q_auto:eco" is a little lighter than plain
// q_auto (about a quarter smaller files) and still looks clean on food photos at phone sizes.
export default function cloudinaryLoader({ src, width, quality }: { src: string; width: number; quality?: number }) {
  return src.replace("/upload/", `/upload/f_auto,q_${quality ?? "auto:eco"},w_${width},c_limit/`);
}
