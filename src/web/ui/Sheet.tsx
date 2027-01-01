import { Drawer } from '@base-ui/react/drawer';
import { CaretLeftIcon } from '@phosphor-icons/react/CaretLeft';
import { XIcon } from '@phosphor-icons/react/X';
import { createContext, type ReactNode, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { isSwiped, type useSheet } from '../app/router.ts';
import { useWide } from '../app/screen.ts';
import { holdUpdates } from '../app/update.ts';
import { Button, IconButton } from './Button.tsx';
import { cx } from './cx.ts';
import css from './Sheet.module.css';

export type SheetControl<T> = ReturnType<typeof useSheet<T>>;

export interface SheetProps<T> {
  /** From useSheet(). Opening adds a step to the browser history, so the back gesture closes the sheet. */
  sheet: SheetControl<T>;
  title: string | ((data: T) => string);
  /**
   * panel: beside the content on the desktop. dialog: in the middle, for short questions. large: in the middle and
   * almost as large as the window, for something one has to look at closely.
   */
  shape?: 'panel' | 'dialog' | 'large';
  /** The sheet always takes the whole height on the phone, for example when its content changes while typing. */
  tall?: boolean;
  children: ReactNode | ((data: T) => ReactNode);
}

const FooterPlace = createContext<HTMLElement | null>(null);

/** Stays visible below the content of a sheet, for the main button. Goes anywhere inside the sheet. */
export const SheetFooter = ({ children }: { children: ReactNode }) => {
  const place = useContext(FooterPlace);
  return place && createPortal(children, place);
};

const CloseSheet = createContext<(before?: () => void) => void>(() => {});

/**
 * For a form that closes its sheet when the server has answered. The function calls `before` and closes the sheet. It
 * does nothing if the sheet was closed in the meantime, also when the same sheet has been opened again since.
 */
export const useCloseSheet = () => useContext(CloseSheet);

/** A component of its own, so the content is only worked out while the sheet is on screen. */
const Content = <T,>({ render, data }: { render: (data: T) => ReactNode; data: T }) => render(data);

interface PagesProps<T> extends Pick<SheetProps<T>, 'sheet' | 'title' | 'children'> {
  /** False as soon as the sheet slides out. */
  isOpen: boolean;
  onClose: () => void;
}

/** Everything on the sheet. Exists only while the sheet is on screen, so nothing is left over from the last time. */
const Pages = <T,>({ sheet, title, isOpen, onClose, children }: PagesProps<T>) => {
  const [footer, setFooter] = useState<HTMLElement | null>(null);
  const body = useRef<HTMLDivElement>(null);
  /** Scroll position of every page, so that going back ends where one was. */
  const tops = useRef<number[]>([]);
  // While the sheet slides out it has no level and no data any more, but must keep its looks.
  const [page, setPage] = useState({ level: sheet.level, data: sheet.data as T, motion: '' });
  if (sheet.isOpen && (sheet.level !== page.level || sheet.data !== page.data)) {
    const change = isSwiped() ? '' : sheet.level > page.level ? 'deeper' : 'back';
    const motion = sheet.level === page.level ? page.motion : change;
    setPage({ level: sheet.level, data: sheet.data as T, motion });
  }
  useLayoutEffect(() => {
    tops.current.length = page.level;
    body.current?.scrollTo(0, tops.current[page.level - 1] ?? 0);
  }, [page.level]);

  const isHere = useRef(false);
  useLayoutEffect(() => {
    isHere.current = isOpen;
    return () => {
      isHere.current = false;
    };
  }, [isOpen]);
  const close = (before?: () => void) => {
    if (!isHere.current) return;
    before?.();
    onClose();
  };

  return (
    <>
      <header className={css.head}>
        {page.level > 1 && (
          <IconButton label="Zurück" icon={<CaretLeftIcon size={20} weight="bold" />} onClick={sheet.back} />
        )}
        <Drawer.Title className={css.title}>{typeof title === 'function' ? title(page.data) : title}</Drawer.Title>
        <Drawer.Close render={<IconButton label="Schließen" icon={<XIcon size={15} weight="bold" />} filled />} />
      </header>
      <Drawer.Content
        ref={body}
        className={css.body}
        onScroll={(event) => {
          tops.current[page.level - 1] = event.currentTarget.scrollTop;
        }}
      >
        <FooterPlace value={footer}>
          <CloseSheet value={close}>
            <div key={page.level} className={css.page} data-motion={page.motion}>
              {typeof children === 'function' ? <Content render={children} data={page.data} /> : children}
            </div>
          </CloseSheet>
        </FooterPlace>
      </Drawer.Content>
      <footer ref={setFooter} className={css.foot} />
    </>
  );
};

/** Where the focus goes when a sheet closes: back to what had it before, unless somebody has already moved it on. */
const focusAfter = (before: Element | null) => {
  const { activeElement: now, body } = document;
  if (now && now !== body && !now.closest('[role=dialog]')) return false;
  return before instanceof HTMLElement && before !== body && before.isConnected ? before : true;
};

/** Slides up from the bottom on the phone and can be dragged down. */
export const Sheet = <T,>({ sheet, title, shape = 'panel', tall, children }: SheetProps<T>) => {
  const wide = useWide();
  // The history answers a moment later. Until then the sheet must not jump back under the finger.
  const [isClosing, setClosing] = useState(false);
  if (!sheet.isOpen && isClosing) setClosing(false);
  const isOpen = sheet.isOpen && !isClosing;
  const close = () => {
    setClosing(true);
    sheet.close();
  };
  // Base UI looks for the focus too late when a field of the sheet takes it at once with autoFocus.
  const [last, setLast] = useState({ isOpen: false, before: null as Element | null, times: 0 });
  if (isOpen !== last.isOpen) {
    setLast(isOpen ? { isOpen, before: document.activeElement, times: last.times + 1 } : { ...last, isOpen });
  }

  const openedAt = useRef(0);
  useEffect(() => {
    if (!isOpen) return;
    openedAt.current = performance.now();
    return holdUpdates();
  }, [isOpen]);

  const sideways = wide && shape === 'panel';
  return (
    <Drawer.Root
      open={isOpen}
      onOpenChange={(next, { reason }) => {
        if (next) return;
        // The second click of a double click on what opened the sheet lands beside it.
        if (reason === 'outside-press' && performance.now() - openedAt.current < 500) return;
        close();
      }}
      swipeDirection={sideways ? 'right' : 'down'}
    >
      <Drawer.VirtualKeyboardProvider>
        <Drawer.Portal>
          {/* A question above a sheet dims the sheet, too. */}
          <Drawer.Backdrop className={css.backdrop} forceRender />
          <Drawer.Viewport
            className={cx(
              css.viewport,
              wide && (sideways ? css.atSide : css.atCentre),
              wide && shape === 'large' && css.large,
            )}
          >
            <Drawer.Popup className={cx(css.popup, tall && css.tall)} finalFocus={() => focusAfter(last.before)}>
              {!wide && <div className={css.grabber} aria-hidden />}
              {/* Opened again while it still slides out, the sheet must not go on with what was there before. */}
              <Pages key={last.times} sheet={sheet} title={title} isOpen={isOpen} onClose={close}>
                {children}
              </Pages>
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
