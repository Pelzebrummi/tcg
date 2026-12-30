import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  DateField,
  type DateFieldProps,
  Field,
  Fields,
  MoneyField,
  SearchField,
  Segmented,
  Select,
  Stepper,
  TextField,
} from './fields.tsx';

const StepperForm = ({
  start = 1,
  max,
  onChange,
}: {
  start?: number;
  max?: number;
  onChange?: (n: number) => void;
}) => {
  const [count, setCount] = useState(start);
  return (
    <Fields>
      <Field label="Stückzahl">
        <Stepper
          value={count}
          max={max}
          onChange={(next) => {
            setCount(next);
            onChange?.(next);
          }}
        />
      </Field>
    </Fields>
  );
};
const number = () => screen.getByLabelText<HTMLInputElement>('Stückzahl');

describe('stepper', () => {
  afterEach(() => vi.useRealTimers());

  test('counts every one of several fast taps', () => {
    render(<StepperForm />);
    const plus = screen.getByRole('button', { name: 'Eins mehr' });
    act(() => {
      for (let i = 0; i < 5; i++) plus.click();
    });
    expect(number().value).toBe('6');
  });

  test('stops at the limits', () => {
    render(<StepperForm start={2} max={3} />);
    fireEvent.click(screen.getByRole('button', { name: 'Eins mehr' }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Eins mehr' }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Eins weniger' }));
    fireEvent.click(screen.getByRole('button', { name: 'Eins weniger' }));
    expect(number().value).toBe('1');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Eins weniger' }).disabled).toBe(true);
  });

  test('repeats while a button is held and stops when it is released', () => {
    vi.useFakeTimers();
    render(<StepperForm />);
    const plus = screen.getByRole('button', { name: 'Eins mehr' });
    fireEvent.pointerDown(plus);
    act(() => vi.advanceTimersByTime(420 + 4 * 90));
    fireEvent.pointerUp(plus);
    // The browser reports the release as a click as well.
    fireEvent.click(plus, { detail: 1 });
    act(() => vi.advanceTimersByTime(2000));
    expect(number().value).toBe('6');
    fireEvent.pointerDown(plus);
    fireEvent.pointerUp(plus);
    fireEvent.click(plus, { detail: 1 });
    expect(number().value).toBe('7');
  });

  test('stops repeating at the limit, where the button no longer notices that it is released', () => {
    vi.useFakeTimers();
    render(<StepperForm max={3} />);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Eins mehr' }));
    act(() => vi.advanceTimersByTime(2000));
    expect(number().value).toBe('3');
    fireEvent.change(number(), { target: { value: '1' } });
    fireEvent.blur(number());
    act(() => vi.advanceTimersByTime(2000));
    expect(number().value).toBe('1');
  });

  test('takes a typed number and corrects impossible ones', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<StepperForm start={4} max={999} onChange={onChange} />);
    await user.clear(number());
    await user.type(number(), '60{Enter}');
    expect(onChange).toHaveBeenLastCalledWith(60);
    await user.clear(number());
    await user.type(number(), '0{Enter}');
    expect(number().value).toBe('1');
    await user.clear(number());
    await user.tab();
    expect(number().value).toBe('1');
  });

  test('takes a typed number in whatever way the field is left', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { unmount } = render(<StepperForm start={4} onChange={onChange} />);
    const retype = async (text: string) => {
      await user.clear(number());
      await user.type(number(), text);
    };
    await retype('12');
    expect(onChange).not.toHaveBeenCalled();
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    visibility.mockRestore();
    expect(onChange.mock.lastCall).toEqual([12]);
    await retype('7');
    unmount();
    expect(onChange.mock.calls).toEqual([[12], [7]]);
  });

  test('the arrow keys count on from what was typed', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<StepperForm start={3} onChange={onChange} />);
    await user.clear(number());
    await user.type(number(), '7{ArrowUp}');
    expect(number().value).toBe('8');
    await user.keyboard('{ArrowDown}{ArrowDown}');
    await user.tab();
    expect(number().value).toBe('6');
    expect(onChange.mock.calls).toEqual([[8], [7], [6]]);
  });

  test('Escape takes back what was typed, and the arrow keys belong to the page again', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<StepperForm start={3} onChange={onChange} />);
    await user.clear(number());
    await user.type(number(), '7{Escape}{ArrowUp}');
    expect(number().value).toBe('3');
    expect(onChange).not.toHaveBeenCalled();
  });
});

test.each([
  ['Stückzahl', <StepperForm key="n" start={3} />],
  ['Bezahlt', <MoneyField key="m" label="Bezahlt" value={1250} onChange={() => {}} />],
])('a tap selects all of "%s", so that typing replaces it', async (label, form) => {
  render(form);
  const field = screen.getByLabelText<HTMLInputElement>(label);
  act(() => field.focus());
  // In Safari the tap that has led to the field takes the selection back.
  field.setSelectionRange(0, 0);
  await waitFor(() => expect([field.selectionStart, field.selectionEnd]).toEqual([0, field.value.length]));
});

test('Enter keeps a search text at hand on the desktop, and puts the keyboard of a phone away', async () => {
  const user = userEvent.setup();
  render(<SearchField value="mew" onChange={() => {}} placeholder="Suchen" />);
  const field = screen.getByRole('searchbox');
  await user.type(field, '{Enter}');
  expect(document.activeElement).toBe(field);
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
  await user.type(field, '{Enter}');
  expect(document.activeElement).toBe(document.body);
});

const Bought = (props: DateFieldProps) => (
  <Field label="Gekauft am">
    <DateField max="2026-12-29" {...props} />
  </Field>
);

const MoneyForm = ({
  onChange,
  ...rest
}: {
  onChange: (n: number | null) => void;
  onValid?: (ok: boolean) => void;
  withoutZero?: boolean;
}) => {
  const [value, setValue] = useState<number | null>(null);
  return (
    <>
      <Field label="Bezahlt">
        <MoneyField
          {...rest}
          value={value}
          onChange={(next) => {
            setValue(next);
            onChange(next);
          }}
        />
      </Field>
      <button type="button" onClick={() => setValue(500)}>
        Vorschlag
      </button>
    </>
  );
};

describe('amount', () => {
  test('is read with comma or dot and tidied when leaving the field', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<MoneyForm onChange={onChange} />);
    const field = screen.getByLabelText<HTMLInputElement>('Bezahlt');
    await user.type(field, '12.5');
    expect(field.value).toBe('12.5');
    expect(onChange).toHaveBeenLastCalledWith(1250);
    await user.tab();
    expect(field.value).toBe('12,50');
    await user.clear(field);
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  test('says what is wrong and keeps the last valid value', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onValid = vi.fn();
    render(<MoneyForm onChange={onChange} onValid={onValid} />);
    const field = screen.getByLabelText<HTMLInputElement>('Bezahlt');
    await user.type(field, '12x');
    expect(onValid).toHaveBeenLastCalledWith(false);
    expect(screen.queryByRole('alert')).toBe(null);
    await user.tab();
    expect(screen.getByRole('alert').textContent).toContain('12,50');
    expect(onChange).toHaveBeenLastCalledWith(1200);
  });

  test('below one euro can also be typed where 0 is none', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<MoneyForm withoutZero onChange={onChange} />);
    const field = screen.getByLabelText<HTMLInputElement>('Bezahlt');
    await user.type(field, '0,50');
    expect(field.value).toBe('0,50');
    expect(onChange).toHaveBeenLastCalledWith(50);
    await user.clear(field);
    await user.type(field, '0{Tab}');
    expect(field.value).toBe('');
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  test('follows a value that is set from outside', async () => {
    render(<MoneyForm onChange={() => {}} />);
    fireEvent.click(screen.getByText('Vorschlag'));
    expect(screen.getByLabelText<HTMLInputElement>('Bezahlt').value).toBe('5,00');
  });
});

test('a year of two digits is one of the last hundred years', async () => {
  const onChange = vi.fn();
  const field = () => screen.getByLabelText('Gekauft am');
  const { rerender } = render(<Bought value="0026-05-12" onChange={onChange} />);
  fireEvent.blur(field());
  expect(onChange).toHaveBeenLastCalledWith('2026-05-12');
  rerender(<Bought value="0099-05-12" onChange={onChange} />);
  fireEvent.blur(field());
  expect(onChange).toHaveBeenLastCalledWith('1999-05-12');
});

test('"Fertig" on the keyboard puts it away, except where it sends a form', async () => {
  const user = userEvent.setup();
  const fields = (
    <>
      <TextField aria-label="Lagerort" value="" onChange={() => {}} />
      <MoneyField label="Bezahlt" value={null} onChange={() => {}} />
    </>
  );
  const { rerender } = render(fields);
  for (const name of ['Lagerort', 'Bezahlt']) {
    await user.type(screen.getByRole('textbox', { name }), '{Enter}');
    expect(document.activeElement).toBe(document.body);
  }
  rerender(<form>{fields}</form>);
  await user.type(screen.getByRole('textbox', { name: 'Lagerort' }), '{Enter}');
  expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Lagerort' }));
});

test('choices work with label, keyboard and mouse', async () => {
  const user = userEvent.setup();
  const pick = vi.fn();
  render(
    <>
      <Field label="Zustand" note="Wie im Handel.">
        <Select
          value="NM"
          onChange={pick}
          options={[
            { value: 'NM', label: 'Near Mint' },
            { value: 'EX', label: 'Excellent' },
          ]}
        />
      </Field>
      <Segmented
        label="Ansicht"
        value="list"
        onChange={pick}
        options={[
          { value: 'list', label: 'Liste' },
          { value: 'grid', label: 'Bilder' },
        ]}
      />
    </>,
  );
  const select = screen.getByLabelText<HTMLSelectElement>('Zustand');
  expect(document.getElementById(select.getAttribute('aria-describedby')!)?.textContent).toBe('Wie im Handel.');
  await user.selectOptions(select, 'EX');
  expect(pick).toHaveBeenLastCalledWith('EX');
  await user.click(screen.getByLabelText('Bilder'));
  expect(pick).toHaveBeenLastCalledWith('grid');
});
