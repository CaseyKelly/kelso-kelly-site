import type { ContentSource, PhotoAsset, PhotoAssets, PhotoItem, SourceItem } from './types';

/** In-memory Source for tests: set `items` to what Google should list, or `error` to make the listing fail */
export class FakeSource<Item extends SourceItem> implements ContentSource<Item> {
  items: Item[] = [];
  error: Error | null = null;
  listCalls = 0;

  async list(): Promise<Item[]> {
    this.listCalls++;
    if (this.error) throw this.error;
    return this.items;
  }
}

/** In-memory photo assets for tests */
export class FakePhotoAssets implements PhotoAssets {
  /** URLs currently hosted */
  readonly hosted = new Set<string>();
  /** Photo keys store() was asked for, in order */
  readonly storeCalls: string[] = [];
  readonly unsupported = new Set<string>();
  readonly failing = new Set<string>();
  failRemovals = false;
  /** Runs during each store(), e.g. to move the clock */
  onStore: () => void = () => {};

  async store(photo: PhotoItem): Promise<PhotoAsset | 'unsupported'> {
    this.storeCalls.push(photo.key);
    this.onStore();
    if (this.failing.has(photo.key)) throw new Error(`Could not process ${photo.key}`);
    if (this.unsupported.has(photo.key)) return 'unsupported';
    const url = `https://blob.test/${photo.key}.webp`;
    this.hosted.add(url);
    return { url, width: 800, height: 600 };
  }

  async remove(url: string): Promise<void> {
    if (this.failRemovals) throw new Error('Blob store down');
    this.hosted.delete(url);
  }
}
