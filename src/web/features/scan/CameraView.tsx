import { useEffect } from 'react';
import { cx } from '../../ui/cx.ts';
import css from './CameraView.module.css';
import { setOnScreen, setVideo } from './camera.ts';

/**
 * The picture of the camera, behind the scan screen. The shell keeps it for as long as the app runs: iOS can show a
 * frozen picture in a <video> that is made anew, and the camera has to start in the tap that opens the screen.
 */
export const CameraView = ({ isShown }: { isShown: boolean }) => {
  useEffect(() => {
    if (!isShown) return;
    setOnScreen(true);
    return () => setOnScreen(false);
  }, [isShown]);
  return (
    <div className={cx(css.view, isShown && css.shown)} aria-hidden>
      <video ref={setVideo} playsInline muted autoPlay tabIndex={-1} disablePictureInPicture />
    </div>
  );
};
