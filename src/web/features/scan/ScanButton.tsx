import { CameraIcon } from '@phosphor-icons/react/Camera';
import { router } from '../../app/router.ts';
import { useWide } from '../../app/screen.ts';
import { Button } from '../../ui/Button.tsx';
import { startWithTab } from './camera.ts';

/** Leads to the scan screen. On the phone the camera starts in the same tap. */
export const ScanButton = () => {
  const wide = useWide();
  const open = () => {
    if (!wide) startWithTab();
    router.tab('/scannen');
  };
  return (
    <Button kind="primary" icon={<CameraIcon size={20} weight="fill" />} onClick={open}>
      Karte scannen
    </Button>
  );
};
