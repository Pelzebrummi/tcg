import type { Manifest } from './engine/files.ts';

/** Where the files for recognising cards are published. A new version gets a new address. */
export const RELEASE_ADDRESS = 'https://github.com/Pelzebrummi/tcg/releases/download/scan-v1/';

/** The manifest.json that tools/scan-data/build.ts wrote for that version. */
export const RELEASE: Manifest = {
  format: 1,
  date: '2026-12-29',
  files: [
    {
      name: 'gallery.bin',
      size: 160717339,
      sha256: '0ad0501f583fbc05bba020f58516b46e8184a8a13db557448685febe4b8109d5',
    },
    {
      name: 'matcher.onnx',
      size: 87362908,
      sha256: '34e5363274cb620b5552ac07283ef0e102ed222d4f70e97520d400f751a8e177',
    },
    {
      name: 'det.onnx',
      size: 9880512,
      sha256: 'd73e0058b7a8086bbd57f3d10b8bcd4ff95363f67e06e2762b5e814fe9c9410e',
    },
    {
      name: 'rec.onnx',
      size: 21159378,
      sha256: '5435fd747c9e0efe15a96d0b378d5bd157e9492ed8fd80edf08f30d02fa24634',
    },
    {
      name: 'chars.json',
      size: 112373,
      sha256: 'b50d01361bea9087ccb896a6381c1a8334e2af14ae0f1036571bd06cdc3832bf',
    },
    {
      name: 'licences.txt',
      size: 20116,
      sha256: '8bb9e204f7054e7220b55eea9827915d7b6da62dccbc1b945b5a011cd2142efd',
    },
  ],
};
