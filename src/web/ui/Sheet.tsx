import { Drawer } from '@base-ui/react/drawer';
import { XIcon } from '@phosphor-icons/react/X';
import { type ReactNode, useEffect, useId, useState } from 'react';
import type { useSheet } from '../app/router.ts';
import { useWide } from '../app/screen.ts';
import { holdUpdates } from '../app/update.ts';
import { Button, IconButton } from './Button.tsx';
import { cx } from './cx.ts';
import css from './Sheet.module.css';

type SheetControl<T> = ReturnType<typeof useSheet<T>>;

export interface SheetProps<T> {
  /** From useSheet(). Opening adds a step to the browser history, so the back gesture closes the sheet. */
  sheet: SheetControl<T>;
  title: string;
  /** Stays visible below the content, for the main button. */
  footer?: ReactNode;
  /** panel: beside the content on the desktop. dialog: in the middle, for short questions. */
  shape?: 'panel' | 'dialog';
  /** The sheet always takes the whole height on the phone, for example when its content changes while typing. */
  tall?: boolean;
  children: ReactNode | ((data: T) => ReactNode);
}

/** A component of its own, so the content is only worked out while the sheet is on screen. */
const Content = <T,>({ render, data }: { render: (data: T) => ReactNode; data: T }) => render(data);

/** Slides up from the bottom on the phone and can be dragged down. */
export const Sheet = <T,>({ sheet, title, footer, shape = 'panel', tall, children }: SheetProps<T>) => {
  const wide = useWide();
  // The history answers a moment later. Until then the sheet must not jump back under the finger.
  const [isClosing, setClosing] = useState(false);
  const [data, setData] = useState(sheet.data);
  if (!sheet.isOpen && isClosing) setClosing(false);
  if (sheet.isOpen && sheet.data !== data) setData(sheet.data);
  const isOpen = sheet.isOpen && !isClosing;

  useEffect(() => (isOpen ? holdUpdates() : undefined), [isOpen]);

  const sideways = wide && shape === 'panel';
  return (
    <Drawer.Root
      open={isOpen}
      onOpenChange={(next) => {
        if (next) return;
        setClosing(true);
        sheet.close();
      }}
      swipeDirection={sideways ? 'right' : 'down'}
    >
      <Drawer.VirtualKeyboardProvider>
        <Drawer.Portal>
          <Drawer.Backdrop className={css.backdrop} />
          <Drawer.Viewport className={cx(css.viewport, wide && (sideways ? css.atSide : css.atCentre))}>
            <Drawer.Popup className={cx(css.popup, tall && css.tall)}>
              {!wide && <div className={css.grabber} aria-hidden />}
              <header className={css.head}>
                <Drawer.Title className={css.title}>{title}</Drawer.Title>
                <Drawer.Close
                  render={<IconButton label="Schließen" icon={<XIcon size={15} weight="bold" />} filled />}
                />
              </header>
              <Drawer.Content className={css.body}>
                {typeof children === 'function' ? <Content render={children} data={data as T} /> : children}
              </Drawer.Content>
              {footer && <footer className={css.foot}>{footer}</footer>}
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.VirtualKeyboardProvider>
    </Drawer.Root>
  );
};

export interface ConfirmSheetProps<T> {
  sheet: SheetControl<T>;
  /** The question, for example "Konto von Anna löschen?" */
  title: string;
  /** What will happen, if the question does not say it all. */
  text?: string;
  /** Verb on the button, the same as in the question: "Löschen". */
  confirm: string;
  danger?: boolean;
  onConfirm: (data: T) => void;
}

/** Asks before something that cannot be undone. Everything else happens at once and offers "Rückgängig". */
export const ConfirmSheet = <T,>({ sheet, title, text, confirm, danger, onConfirm }: ConfirmSheetProps<T>) => {
  const textId = useId();
  return (
    <Sheet sheet={sheet} title={title} shape="dialog">
      {(data) => (
        <div className={css.question}>
          {text && <p id={textId}>{text}</p>}
          <Button
            kind={danger ? 'danger' : 'primary'}
            wide
            aria-describedby={text ? textId : undefined}
            onClick={() => {
              sheet.close();
              onConfirm(data);
            }}
          >
            {confirm}
          </Button>
          <Button wide onClick={sheet.close}>
            Abbrechen
          </Button>
        </div>
      )}
    </Sheet>
  );
};
