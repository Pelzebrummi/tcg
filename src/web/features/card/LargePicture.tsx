import { Dialog } from '@base-ui/react/dialog';
import { XIcon } from '@phosphor-icons/react/X';
import { type ReactNode, type RefObject, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { IconButton } from '../../ui/Button.tsx';
import type { SheetControl } from '../../ui/Sheet.tsx';
import { attachZoom } from './attachZoom.ts';
import css from './LargePicture.module.css';

interface RoomProps {
  name: string;
  isOpen: boolean;
  origin: RefObject<HTMLElement | null>;
  onClose: () => void;
  children: ReactNode;
}

const Room = ({ name, isOpen, origin, onClose, children }: RoomProps) => {
  const room = useRef<HTMLDivElement>(null);
  const place = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  const close = useEffectEvent(onClose);
  useEffect(() => attachZoom(room.current!, picture.current!, () => close()), []);

  // The card leaves its place on the page instead of being there twice. Transparent, it can still get the focus back.
  useLayoutEffect(() => {
    const small = origin.current;
    if (!small) return;
    small.style.opacity = '0';
    return () => {
      small.style.opacity = '';
    };
  }, [origin]);

  useLayoutEffect(() => {
    const element = place.current!;
    const small = origin.current?.getBoundingClientRect();
    // Its place is the middle of the room, no matter where a transition shows it at the moment.
    const { clientWidth, clientHeight } = room.current!;
    if (small?.width && element.offsetWidth) {
      const x = small.left + (small.width - clientWidth) / 2;
      const y = small.top + (small.height - clientHeight) / 2;
      element.style.setProperty('--from', `translate(${x}px, ${y}px) scale(${small.width / element.offsetWidth})`);
      // The browser has to lay it out there once, else there is nothing to move away from.
      element.getBoundingClientRect();
    }
    if (isOpen) return;
    picture.current!.style.transform = '';
    delete picture.current!.dataset.held;
  }, [isOpen, origin]);

  return (
    <Dialog.Popup ref={room} className={css.room}>
      <Dialog.Title className="visually-hidden">{name}</Dialog.Title>
      <div ref={place} className={css.place}>
        <div ref={picture} className={css.picture}>
          {children}
        </div>
      </div>
      <div className={css.close}>
        <Dialog.Close render={<IconButton label="Schließen" icon={<XIcon size={18} weight="bold" />} filled />} />
      </div>
    </Dialog.Popup>
  );
};

export interface LargePictureProps {
  /** From useSheet(), so that the back gesture closes the picture. */
  sheet: SheetControl<undefined>;
  name: string;
  /** The picture on the page. The large one grows out of it and returns to it. */
  origin: RefObject<HTMLElement | null>;
  children: ReactNode;
}

/** A picture over the whole screen that can be enlarged further with two fingers, a double tap or the wheel. */
export const LargePicture = ({ sheet, name, origin, children }: LargePictureProps) => {
  // The history answers a moment later. A second tap in between would leave the page.
  const [isClosing, setClosing] = useState(false);
  if (!sheet.isOpen && isClosing) setClosing(false);
  const isOpen = sheet.isOpen && !isClosing;
  const close = () => {
    if (!isOpen) return;
    setClosing(true);
    sheet.close();
  };
  return (
    <Dialog.Root open={isOpen} onOpenChange={(next) => next || close()}>
      <Dialog.Portal>
        <Dialog.Backdrop className={css.backdrop} />
        <Room name={name} isOpen={isOpen} origin={origin} onClose={close}>
          {children}
        </Room>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
