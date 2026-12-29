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
      size: 161027236,
      sha256: 'c321eee25b81ff2dde0b6fdb055d8c79ca1a6c6b28501ec8cc672eead264825a',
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
      size: 20803,
      sha256: '9a988af3c2e991d7e7b33c1cae002ffe34081e9e2b51b5982fb2c86a8f1bac13',
    },
  ],
};
