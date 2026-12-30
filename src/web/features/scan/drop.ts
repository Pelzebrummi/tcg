import { useEffect, useRef, useState } from 'react';

/** Files that are dropped anywhere on the window or pasted. Tells whether some are being held above it. */
export const useDroppedFiles = (onFiles: (files: File[]) => void): boolean => {
  const [isAbove, setAbove] = useState(false);
  const latest = useRef(onFiles);
  useEffect(() => {
    latest.current = onFiles;
  });
  useEffect(() => {
    const take = (data: DataTransfer | null) => {
      const files = [...(data?.files ?? [])];
      if (files.length > 0) latest.current(files);
      return files.length > 0;
    };
    const onOver = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      // Without this the browser would open the file instead of the app.
      event.preventDefault();
      setAbove(true);
    };
    const onLeave = (event: DragEvent) => {
      if (event.relatedTarget === null) setAbove(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      setAbove(false);
      take(event.dataTransfer);
    };
    const onPaste = (event: ClipboardEvent) => {
      const { target, clipboardData } = event;
      const isInField = target instanceof Element && target.matches('input, textarea');
      // A cell copied in Excel is both a text and a picture. The field wants the text.
      if (isInField && clipboardData?.types.includes('text/plain')) return;
      if (take(clipboardData)) event.preventDefault();
    };
    addEventListener('dragover', onOver);
    addEventListener('dragleave', onLeave);
    addEventListener('drop', onDrop);
    addEventListener('paste', onPaste);
    return () => {
      removeEventListener('dragover', onOver);
      removeEventListener('dragleave', onLeave);
      removeEventListener('drop', onDrop);
      removeEventListener('paste', onPaste);
    };
  }, []);
  return isAbove;
};
