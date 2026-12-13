const DEFAULT_MAX_DIMENSION = 1440;
const DEFAULT_QUALITY = 0.78;
const DEFAULT_SKIP_BELOW_BYTES = 250 * 1024;

type CompressOptions = {
    maxDimension?: number;
    quality?: number;
    skipBelowBytes?: number;
};

function renameToJpeg(name: string): string {
    const trimmed = name.trim();
    if (!trimmed) {
        return 'photo.jpg';
    }
    return trimmed.replace(/\.[^.]+$/, '') + '.jpg';
}

function loadHtmlImage(file: File): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const image = new Image();
        image.onload = () => {
            URL.revokeObjectURL(url);
            resolve(image);
        };
        image.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('Gagal membaca gambar'));
        };
        image.src = url;
    });
}

function canvasToBlob(
    canvas: HTMLCanvasElement,
    quality: number,
): Promise<Blob | null> {
    return new Promise((resolve) => {
        canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
    });
}

export async function compressImageFile(
    file: File,
    options: CompressOptions = {},
): Promise<File> {
    const maxDimension = options.maxDimension ?? DEFAULT_MAX_DIMENSION;
    const quality = options.quality ?? DEFAULT_QUALITY;
    const skipBelowBytes = options.skipBelowBytes ?? DEFAULT_SKIP_BELOW_BYTES;

    if (
        typeof window === 'undefined' ||
        typeof document === 'undefined' ||
        !file.type.startsWith('image/') ||
        file.size <= skipBelowBytes
    ) {
        return file;
    }

    let bitmap: ImageBitmap | null = null;
    try {
        let source: CanvasImageSource;
        let width: number;
        let height: number;

        if (typeof createImageBitmap === 'function') {
            bitmap = await createImageBitmap(file);
            source = bitmap;
            width = bitmap.width;
            height = bitmap.height;
        } else {
            const img = await loadHtmlImage(file);
            source = img;
            width = img.naturalWidth || img.width;
            height = img.naturalHeight || img.height;
        }

        if (!width || !height) {
            return file;
        }

        const scale = Math.min(1, maxDimension / Math.max(width, height));
        const targetWidth = Math.max(1, Math.round(width * scale));
        const targetHeight = Math.max(1, Math.round(height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
            return file;
        }

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetWidth, targetHeight);
        ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

        const blob = await canvasToBlob(canvas, quality);
        if (!blob || blob.size >= file.size) {
            return file;
        }

        return new File([blob], renameToJpeg(file.name), {
            type: 'image/jpeg',
            lastModified: Date.now(),
        });
    } catch {
        return file;
    } finally {
        bitmap?.close?.();
    }
}

export async function compressImageFiles(
    files: File[],
    options?: CompressOptions,
): Promise<File[]> {
    return Promise.all(files.map((file) => compressImageFile(file, options)));
}
