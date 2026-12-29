import { type ReactNode, useCallback, useRef } from 'react';
import { useWide } from '../../app/screen.ts';
import { holdUpdates } from '../../app/update.ts';

export interface PhotoPickerProps {
  /** camera: the camera app of the device, which needs neither HTTPS nor a permission. */
  source: 'camera' | 'library';
  onPick: (files: File[]) => void;
  /** Gets a function that must be called directly in the handler of a tap. */
  children: (open: () => void) => ReactNode;
}

/** Fetches photos from the device: a new one, or several that are already there. */
export const PhotoPicker = ({ source, onPick, children }: PhotoPickerProps) => {
  const wide = useWide();
  const input = useRef<HTMLInputElement>(null);
  const release = useRef<() => void>(undefined);
  const settle = useCallback(() => release.current?.(), []);
  const follow = useCallback(
    (element: HTMLInputElement) => {
      input.current = element;
      // React does not pass this event on.
      element.addEventListener('cancel', settle);
      return () => element.removeEventListener('cancel', settle);
    },
    [settle],
  );
  const open = () => {
    settle();
    // Coming back from the camera app is a return to the app. A new version loaded then would lose the photo.
    release.current = holdUpdates();
    input.current!.click();
  };
  return (
    <>
      {children(open)}
      <input
        ref={follow}
        type="file"
        className="visually-hidden"
        tabIndex={-1}
        aria-hidden
        // Asked for JPEG, an iPhone converts its own format, which other browsers could not read.
        accept={wide ? 'image/*' : 'image/jpeg'}
        {...(source === 'camera' ? { capture: 'environment' as const } : { multiple: true })}
        onChange={(event) => {
          const files = [...(event.currentTarget.files ?? [])];
          // Otherwise choosing the same file again would not count as a change.
          event.currentTarget.value = '';
          onPick(files);
          settle();
        }}
      />
    </>
  );
};
