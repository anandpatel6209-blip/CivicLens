import { useEffect } from 'react';
import { X } from 'lucide-react';

export default function ImageLightbox({ image, onClose }) {
  useEffect(() => {
    if (!image) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [image, onClose]);

  if (!image) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-3xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close preview"
          className="absolute top-3 right-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-slate-900/75 text-white hover:bg-slate-900 transition"
        >
          <X className="h-5 w-5" />
        </button>

        <img
          src={image.image_url}
          alt={image.caption || 'Civic issue evidence'}
          className="max-h-[76vh] w-full object-contain bg-slate-900"
        />

        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs text-slate-600 bg-white">
          <span className="font-semibold text-slate-900">
            {image.caption || image.image_type_display}
          </span>
          {image.uploaded_by_name && (
            <span>
              Uploaded by <strong>{image.uploaded_by_name}</strong>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
