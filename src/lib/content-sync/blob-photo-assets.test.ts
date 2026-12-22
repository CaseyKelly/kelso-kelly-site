import { beforeEach, describe, expect, it, vi } from 'vitest';
import { del, put } from '@vercel/blob';
import { downloadFile } from '@/lib/google-drive';
import { optimizeImage, UnsupportedFormatError } from '@/lib/image-optimizer';
import { blobPhotoAssets } from './blob-photo-assets';

vi.mock('@vercel/blob', () => ({ put: vi.fn(), del: vi.fn() }));
vi.mock('@/lib/google-drive', () => ({ downloadFile: vi.fn() }));
vi.mock('@/lib/image-optimizer', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/image-optimizer')>()),
  optimizeImage: vi.fn(),
}));

const photo = { key: 'file-1', filename: 'live.heic', mimeType: 'image/heic', title: 'Live', orderIndex: 0 };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(downloadFile).mockResolvedValue(Buffer.from('original'));
});

describe('blobPhotoAssets', () => {
  it('downloads, optimizes and uploads a photo, overwriting an earlier upload', async () => {
    const image = { buffer: Buffer.from('small'), width: 800, height: 600, format: 'webp', size: 5 };
    vi.mocked(optimizeImage).mockResolvedValue(image);
    vi.mocked(put).mockResolvedValue({ url: 'https://blob.test/file-1.webp' } as Awaited<ReturnType<typeof put>>);

    expect(await blobPhotoAssets.store(photo)).toEqual({
      url: 'https://blob.test/file-1.webp',
      width: 800,
      height: 600,
    });

    expect(downloadFile).toHaveBeenCalledWith('file-1');
    expect(optimizeImage).toHaveBeenCalledWith(
      Buffer.from('original'),
      { maxWidth: 1920, quality: 85, format: 'webp' },
      { filename: 'live.heic', mimeType: 'image/heic' }
    );
    expect(put).toHaveBeenCalledWith('photos/file-1.webp', image.buffer, {
      access: 'public',
      contentType: 'image/webp',
      allowOverwrite: true,
    });
  });

  it('reports a file that cannot be decoded as unsupported', async () => {
    vi.mocked(optimizeImage).mockRejectedValue(new UnsupportedFormatError('HEIC'));
    expect(await blobPhotoAssets.store(photo)).toBe('unsupported');
    expect(put).not.toHaveBeenCalled();
  });

  it('rejects on any other failure', async () => {
    vi.mocked(optimizeImage).mockRejectedValue(new Error('sharp exploded'));
    await expect(blobPhotoAssets.store(photo)).rejects.toThrow('sharp exploded');
  });

  it('deletes an image by URL', async () => {
    await blobPhotoAssets.remove('https://blob.test/file-1.webp');
    expect(del).toHaveBeenCalledWith('https://blob.test/file-1.webp');
  });
});
