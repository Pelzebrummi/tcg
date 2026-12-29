import type { KeyboardEvent } from 'react';

/** For onKeyDown of a form: Enter goes to the next empty line, and only sends the form when there is none. */
export const goToNextField = (event: KeyboardEvent<HTMLFormElement>): void => {
  if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return;
  const inputs = [...event.currentTarget.querySelectorAll('input')];
  const next = inputs.slice(inputs.indexOf(event.target) + 1).find(({ value }) => value === '');
  if (!next) return;
  event.preventDefault();
  next.focus();
};

/** Puts the cursor into the first line of a form that needs a correction. */
export const goToProblem = (form: HTMLFormElement | null): void => {
  const field = form?.querySelector<HTMLInputElement>('[aria-invalid="true"]');
  field?.focus();
  field?.select();
};
