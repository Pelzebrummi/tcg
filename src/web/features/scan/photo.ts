/** A photo on its way to the server. */
export interface Photo {
  /** A small version for the screen, as a data address. */
  preview: string;
  /** What is sent. The camera takes a moment for it. */
  jpeg: Promise<Blob>;
}

export interface Size {
  width: number;
  height: number;
}
export interface Area extends Size {
  x: number;
  y: number;
}

/** The recognition gains nothing from more pixels than this along the longer side. */
const LONGEST = 2400;
const PREVIEW = 800;

export const whole = ({ width, height }: Size): Area => ({ x: 0, y: 0, width, height });

/** Draws a part of a picture, made smaller where it is longer than allowed. */
export const draw = (source: CanvasImageSource, area: Area, longest = LONGEST): HTMLCanvasElement => {
  const scale = Math.min(1, longest / Math.max(area.width, area.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(area.width * scale);
  canvas.height = Math.round(area.height * scale);
  const context = canvas.getContext('2d', { alpha: false })!;
  // Transparent parts of a PNG would become black.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height);
  return canvas;
};

/** iOS allows all canvases together only so much memory and collects unused ones late. */
export const release = (canvas: HTMLCanvasElement): void => {
  canvas.width = 0;
  canvas.height = 0;
};

/** The canvas is empty afterwards. */
export const encode = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => {
    const done = (blob: Blob | null) => {
      release(canvas);
      if (blob) resolve(blob);
      else reject(new Error('The picture could not be encoded'));
    };
    canvas.toBlob(done, 'image/jpeg', 0.88);
  });

export const previewOf = (canvas: HTMLCanvasElement): string => {
  const small = draw(canvas, whole(canvas), PREVIEW);
  const address = small.toDataURL('image/jpeg', 0.75);
  release(small);
  return address;
};

/** Turns a picture file of any kind into a photo. Fails when the browser cannot read it. */
export const photoOfFile = async (file: Blob): Promise<Photo> => {
  const bitmap = await createImageBitmap(file);
  const canvas = draw(bitmap, whole(bitmap));
  bitmap.close();
  return { preview: previewOf(canvas), jpeg: encode(canvas) };
};
