let pen: CanvasRenderingContext2D | null = null;
const letters = new Map<string, number>();

const measure = (letter: string): number => {
  if (!pen) {
    pen = document.createElement('canvas').getContext('2d');
    if (!pen) return 1;
    pen.font = `100px ${getComputedStyle(document.body).fontFamily}`;
  }
  return pen.measureText(letter).width;
};

/** How wide a text is in the font of the app compared with others. Quick enough for every text of the collection. */
export const widthOf = (text: string): number => {
  let width = 0;
  for (const letter of text) {
    const known = letters.get(letter) ?? measure(letter);
    letters.set(letter, known);
    width += known;
  }
  return width;
};
