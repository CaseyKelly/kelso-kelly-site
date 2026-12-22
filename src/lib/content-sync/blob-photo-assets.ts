import { del, put } from '@vercel/blob';
import { downloadFile } from '@/lib/google-drive';
import type { PhotoAssets } from './types';

/** Production adapter: Drive download → Sharp → Vercel Blob */
export const blobPhotoAssets: PhotoAssets = {
  async store(photo) {
    // Loaded lazily so routes that only sync shows or videos never load sharp
    // and its native libvips binary.
    const { optimizeImage, UnsupportedFormatError } = await import('@/lib/image-optimizer');

    const original = await downloadFile(photo.key);
    try {
      const image = await optimizeImage(
        original,
        { maxWidth: 1920, quality: 85, format: 'webp' },
        { filename: photo.filename, mimeType: photo.mimeType }
      );
      const blob = await put(`photos/${photo.key}.${image.format}`, image.buffer, {
        access: 'public',
        contentType: `image/${image.format}`,
        // An earlier run may have uploaded this image and then failed to save its row
        allowOverwrite: true,
      });
      return { url: blob.url, width: image.width, height: image.height };
    } catch (error) {
      if (error instanceof UnsupportedFormatError) {
        console.warn(`Could not decode ${photo.filename}; try re-exporting it as JPEG or PNG:`, error.message);
        return 'unsupported';
      }
      throw error;
    }
  },

  async remove(url) {
    await del(url);
  },
};
