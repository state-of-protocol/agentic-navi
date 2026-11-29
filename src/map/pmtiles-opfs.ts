import type { RangeResponse, Source } from 'pmtiles';

/** Sumber PMTiles yang membaca julat bait terus daripada fail OPFS (tiada salinan penuh dalam RAM). */
export class OpfsSource implements Source {
  constructor(private file: File, private key: string) {}
  getKey() {
    return this.key;
  }
  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    const data = await this.file.slice(offset, offset + length).arrayBuffer();
    return { data };
  }
}
