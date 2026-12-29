import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Field, Fields, MoneyField, Segmented, Select, Stepper } from './fields.tsx';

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
    expect(number().value).toBe('6');
    act(() => vi.advanceTimersByTime(2000));
    expect(number().value).toBe('6');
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
});

const MoneyForm = ({
  onChange,
  onValid,
}: {
  onChange: (n: number | null) => void;
  onValid?: (ok: boolean) => void;
}) => {
  const [value, setValue] = useState<number | null>(null);
  return (
    <>
      <Field label="Bezahlt">
        <MoneyField
          value={value}
          onValid={onValid}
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

  test('follows a value that is set from outside', async () => {
    render(<MoneyForm onChange={() => {}} />);
    fireEvent.click(screen.getByText('Vorschlag'));
    expect(screen.getByLabelText<HTMLInputElement>('Bezahlt').value).toBe('5,00');
  });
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
