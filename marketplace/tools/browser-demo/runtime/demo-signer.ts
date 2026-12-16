/**
 * Browser demo signer. Upload (PUT) links stay signed API URLs, which the app frame routes
 * to the in-page API. Read (GET) links become data: URLs, because an <img> or <video> tag
 * cannot go through that route.
 */
import { UrlSigner as RealSigner } from '../../../apps/api/src/lib/signed-urls?real';
import { sniffMime } from '../../../apps/api/src/providers/storage/sniff';
import { objects } from './memory-storage';
import { Buffer } from 'buffer';

const cache = new Map<string, string>();

export class UrlSigner extends RealSigner {
  override sign(op: 'get' | 'put', id: string, ttlSeconds: number) {
    const signed = super.sign(op, id, ttlSeconds);
    if (op !== 'get') return signed;
    let url = cache.get(id);
    if (!url) {
      const key = [...objects.keys()].find((k) => k.split('/').pop()!.startsWith(id));
      if (!key) return signed;
      const data = Buffer.from(objects.get(key)!);
      url = `data:${sniffMime(data.subarray(0, 64)) ?? 'application/octet-stream'};base64,${data.toString('base64')}`;
      cache.set(id, url);
    }
    return { url, expiresAt: signed.expiresAt };
  }
}
