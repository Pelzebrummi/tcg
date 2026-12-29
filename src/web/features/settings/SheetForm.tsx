import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useAction } from '../../app/action.ts';
import { ApiFailure, messageOf } from '../../app/api.ts';
import { Button } from '../../ui/Button.tsx';
import { goToNextField, goToProblem } from '../../ui/form.ts';
import { SheetFooter } from '../../ui/Sheet.tsx';
import { toast } from '../../ui/Toaster.tsx';
import css from './settings.module.css';

/**
 * Sends the form of a sheet and closes it when that worked. A refusal stays on the form. Whoever closes the sheet
 * before the answer is there gets a message instead.
 */
export const useSubmit = (close: () => void) => {
  const [isBusy, run] = useAction();
  /** The last attempt. Null as long as nothing was sent, so that nobody is corrected while still filling in. */
  const [attempt, setAttempt] = useState<{ failure: unknown } | null>(null);
  const isOpen = useRef(false);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  const submit = (isComplete: boolean, work: () => Promise<unknown>, success: string) => {
    setAttempt({ failure: null });
    if (!isComplete) return;
    void run(async () => {
      try {
        await work();
      } catch (failure) {
        if (!isOpen.current) throw failure;
        setAttempt({ failure });
        return;
      }
      if (isOpen.current) close();
      toast(success);
    });
  };
  /** The message of a refusal with this code, for the field it is about. */
  const refusal = (code: string): string | null => {
    const failure = attempt?.failure;
    return failure instanceof ApiFailure && failure.code === code ? failure.message : null;
  };
  return { isBusy, attempt, submit, refusal };
};

export interface SheetFormProps {
  form: ReturnType<typeof useSubmit>;
  /** On the button that sends the form. */
  action: string;
  danger?: boolean;
  disabled?: boolean;
  /** A refusal is already shown at the field it is about. */
  isExplained?: boolean;
  onSubmit: () => void;
  children: ReactNode;
}

/** A form on a sheet. Its button stays visible above the keyboard. */
export const SheetForm = ({ form, action, danger, disabled, isExplained, onSubmit, children }: SheetFormProps) => {
  const { isBusy, attempt } = form;
  const id = useId();
  const element = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (attempt) goToProblem(element.current);
  }, [attempt]);
  return (
    <form
      ref={element}
      id={id}
      className={css.sheet}
      onKeyDown={goToNextField}
      onSubmit={(event) => {
        event.preventDefault();
        if (!disabled) onSubmit();
      }}
    >
      {children}
      <SheetFooter>
        {attempt?.failure && !isExplained ? (
          <p className={css.failure} role="alert">
            {messageOf(attempt.failure)}
          </p>
        ) : null}
        <Button type="submit" form={id} kind={danger ? 'danger' : 'primary'} wide busy={isBusy} disabled={disabled}>
          {action}
        </Button>
      </SheetFooter>
    </form>
  );
};
