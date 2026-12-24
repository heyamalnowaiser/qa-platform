/** Only what the Android job uses of "sharp". The package itself is installed by that job alone, never on a normal computer. */
declare module 'sharp' {
  interface Block {
    input: { create: { width: number; height: number; channels: 4; background: string } };
    left: number;
    top: number;
  }
  interface Sharp {
    metadata(): Promise<{ width?: number; height?: number }>;
    composite(blocks: Block[]): Sharp;
    resize(size: { width: number }): Sharp;
    png(): Sharp;
    webp(options: { quality: number }): Sharp;
    toBuffer(): Promise<Buffer>;
  }
  export default function sharp(input: Buffer): Sharp;
}
