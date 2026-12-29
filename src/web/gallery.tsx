// Every building block of the interface on one page, for checking changes by eye: npm run dev, then /gallery.html.
// Not part of the built app.
import { CameraIcon } from '@phosphor-icons/react/Camera';
import { CardsIcon } from '@phosphor-icons/react/Cards';
import { PencilSimpleIcon } from '@phosphor-icons/react/PencilSimple';
import { PlusIcon } from '@phosphor-icons/react/Plus';
import { TrashIcon } from '@phosphor-icons/react/Trash';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Bootstrap } from '#shared/api.ts';
import { DEFAULT_FACTORS } from '#shared/conditions.ts';
import { addDays } from '#shared/days.ts';
import { formatMoney } from '#shared/money.ts';
import { BootstrapContext } from './app/queries.ts';
import { useSheet } from './app/router.ts';
import { Button, IconButton } from './ui/Button.tsx';
import { CardPicture } from './ui/CardPicture.tsx';
import { Chip, Chips } from './ui/Chip.tsx';
import { BarList } from './ui/chart/BarList.tsx';
import { HistoryChart } from './ui/chart/HistoryChart.tsx';
import {
  DateField,
  Field,
  Fields,
  MoneyField,
  SearchField,
  Segmented,
  Select,
  Stepper,
  Switch,
  TextArea,
  TextField,
} from './ui/fields.tsx';
import { LangBadge } from './ui/LangBadge.tsx';
import { List, Row } from './ui/List.tsx';
import { Paper, TabbedPaper } from './ui/Paper.tsx';
import { Amount, Change, PriceNote } from './ui/Price.tsx';
import { Screen } from './ui/Screen.tsx';
import { ConfirmSheet, Sheet, SheetFooter } from './ui/Sheet.tsx';
import { SwipeRow } from './ui/SwipeRow.tsx';
import { EmptyState } from './ui/states.tsx';
import { Toaster, toast } from './ui/Toaster.tsx';
import './ui/tokens.css';
import './ui/base.css';

const bootstrap: Bootstrap = {
  user: { id: 1, name: 'Testkonto', admin: true },
  settings: {
    preferredLang: {},
    defaultCondition: 'NM',
    keepPhotos: true,
    seriesMode: false,
    factors: { on: false, percent: DEFAULT_FACTORS },
    theme: 'system',
  },
  games: [
    {
      id: 'pokemon',
      name: 'Pokémon',
      short: 'PKM',
      languages: [
        { code: 'de', name: 'Deutsch', short: 'DE' },
        { code: 'ja', name: 'Japanisch', short: 'JP' },
      ],
      facets: [],
      categories: {},
      attribution: [],
      notice: '',
    },
  ],
  version: '1.0.0',
};

const RANGES = { '30': '30 Tage', '90': '90 Tage', '365': '1 Jahr', all: 'Alles' } as const;
type Range = keyof typeof RANGES;
const history = Array.from({ length: 400 }, (_, i) => ({
  day: addDays('2025-11-25', i),
  value: Math.round(620_000 + i * 1500 + Math.sin(i / 11) * 31_000 + Math.sin(i / 3) * 9000 + (i > 300 ? 45_000 : 0)),
}));

const Hero = () => {
  const [range, setRange] = useState<Range>('90');
  const points = range === 'all' ? history : history.slice(-Number(range) - 1);
  const last = points.at(-1)!.value;
  const change = last - points[0]!.value;
  return (
    <TabbedPaper
      tabs={Object.entries(RANGES).map(([id, label]) => ({ id: id as Range, label }))}
      active={range}
      onSelect={setRange}
      label="Zeitraum"
    >
      <div style={{ padding: '14px 16px 8px', borderBottom: '2px solid var(--margin)' }}>
        <div style={{ font: '700 var(--size-hero)/1 var(--font-label)' }}>{formatMoney(last)}</div>
        <Change cents={change} percent={change / points[0]!.value} />
      </div>
      <div style={{ padding: '4px 16px 10px' }}>
        <HistoryChart points={points} label="Wert der Sammlung" />
      </div>
    </TabbedPaper>
  );
};

const Forms = () => {
  const [name, setName] = useState('Glurak ex');
  const [money, setMoney] = useState<number | null>(1250);
  const [day, setDay] = useState<string | null>(null);
  const [condition, setCondition] = useState<'NM' | 'EX'>('NM');
  const [view, setView] = useState<'list' | 'grid'>('list');
  const [on, setOn] = useState(true);
  const [count, setCount] = useState(3);
  const [note, setNote] = useState('');
  const [query, setQuery] = useState('');
  return (
    <>
      <SearchField value={query} onChange={setQuery} placeholder="Name, Set oder Nummer" />
      <Chips label="Filter">
        <Chip menu>Spiel</Chip>
        <Chip active onRemove={() => {}} removeLabel="Filter Sprache entfernen">
          Deutsch, Japanisch
        </Chip>
        <Chip menu>Zustand</Chip>
        <Chip menu>Seltenheit</Chip>
        <Chip active>Ohne Preis</Chip>
      </Chips>
      <Segmented
        label="Ansicht"
        value={view}
        onChange={setView}
        options={[
          { value: 'list', label: 'Liste' },
          { value: 'grid', label: 'Bilder' },
        ]}
      />
      <Fields>
        <Field label="Name">
          <TextField value={name} onChange={setName} />
        </Field>
        <Field label="Stückzahl">
          <Stepper value={count} onChange={setCount} />
        </Field>
        <Field label="Zustand">
          <Select
            value={condition}
            onChange={setCondition}
            options={[
              { value: 'NM', label: 'Near Mint' },
              { value: 'EX', label: 'Excellent' },
            ]}
          />
        </Field>
        <Field label="Bezahlt" note="Für ein Stück.">
          <MoneyField value={money} onChange={setMoney} />
        </Field>
        <Field label="Gekauft am">
          <DateField value={day} onChange={setDay} />
        </Field>
        <Field label="Foto behalten">
          <Switch checked={on} onChange={setOn} />
        </Field>
        <Field label="Notiz" stacked>
          <TextArea value={note} onChange={setNote} placeholder="Zum Beispiel Ordner, Tauschpartner, Macken" />
        </Field>
      </Fields>
    </>
  );
};

const CardRow = ({
  name,
  detail,
  lang,
  count,
  cents,
}: {
  name: string;
  detail: string;
  lang: string;
  count: number;
  cents: number | null;
}) => (
  <Row
    leading={<CardPicture game="pokemon" image={null} name={name} width={44} />}
    title={name}
    detail={
      <>
        <LangBadge game="pokemon" lang={lang} /> {detail}
      </>
    }
    value={
      <>
        <Amount cents={cents} />
        <br />
        {count} Stück
      </>
    }
    onClick={() => toast(`${name} geöffnet`)}
  />
);

const Gallery = () => {
  const edit = useSheet<{ name: string }>('edit');
  const remove = useSheet('remove');
  return (
    <Screen
      title="Bausteine"
      back={{ to: '/gallery.html', label: 'Zurück' }}
      actions={<IconButton label="Hinzufügen" icon={<PlusIcon size={22} weight="bold" />} />}
    >
      <Hero />
      <Paper title="Maskerade im Zwielicht" aside={<Amount cents={12_450} />}>
        <List>
          <CardRow name="Ogerpon-Türkisgrünmaske ex" detail="025/167, Doppelselten" lang="de" count={2} cents={1890} />
          <CardRow name="リザードンex" detail="201/165, Special Art Rare" lang="ja" count={1} cents={24_900} />
          <CardRow name="Mewtu" detail="010/102, Holo" lang="de" count={1} cents={null} />
        </List>
      </Paper>
      <Forms />
      <Paper title="Wert nach Spiel">
        <BarList
          bars={[
            { id: 'a', label: 'Pokémon', value: 982_000, text: '9.820,00 €', detail: '1.204 Karten' },
            { id: 'b', label: 'Cyberpunk', value: 266_055, text: '2.660,55 €', detail: '96 Karten' },
          ]}
          onSelect={() => toast('Geöffnet')}
        />
      </Paper>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <Button
          kind="primary"
          icon={<CameraIcon size={20} weight="fill" />}
          onClick={() => edit.open({ name: 'Glurak ex' })}
        >
          Bearbeiten
        </Button>
        <Button onClick={() => toast('3 × Glurak ex hinzugefügt', { action: { label: 'Rückgängig', run: () => {} } })}>
          Hinweis
        </Button>
        <Button kind="plain" onClick={() => toast('Kartei ist gerade nicht erreichbar.', { kind: 'error' })}>
          Fehler
        </Button>
        <Button kind="danger" onClick={() => remove.open(undefined)}>
          Löschen
        </Button>
        <Button busy>Speichern</Button>
      </div>
      <div style={{ display: 'flex', gap: 14, alignItems: 'end' }}>
        <CardPicture game="pokemon" image={null} name="Ogerpon-Türkisgrünmaske ex" width={150} />
        <div>
          <PriceNote price={{ value: 1200, origin: 'cardmarket', day: '2026-12-29', flags: ['thin'] }} />
          <br />
          <Change cents={-340} percent={-0.12} /> <Change cents={0} />
        </div>
      </div>
      <Paper>
        <SwipeRow
          actions={[
            { label: 'Ändern', icon: <PencilSimpleIcon size={20} />, run: () => toast('Ändern') },
            { label: 'Löschen', icon: <TrashIcon size={20} />, kind: 'danger', run: () => toast('Gelöscht') },
          ]}
        >
          <Row title="Nach links schieben" detail="Zeigt Ändern und Löschen" />
        </SwipeRow>
      </Paper>
      <EmptyState
        icon={<CardsIcon size={44} />}
        title="Noch keine Karten"
        text="Fotografiere deine erste Karte. Nach deiner Bestätigung steht sie hier."
        action={<Button kind="primary">Karte scannen</Button>}
      />
      <Sheet sheet={edit} title="Karte bearbeiten">
        {({ name }) => (
          <div style={{ display: 'grid', gap: 16 }}>
            <p>{name}</p>
            <Forms />
            <SheetFooter>
              <Button kind="primary" wide onClick={edit.close}>
                Speichern
              </Button>
            </SheetFooter>
          </div>
        )}
      </Sheet>
      <ConfirmSheet
        sheet={remove}
        title="Konto von Anna löschen?"
        text="Die Sammlung von Anna wird mit gelöscht. Das lässt sich nicht rückgängig machen."
        confirm="Löschen"
        danger
        onConfirm={() => toast('Konto gelöscht')}
      />
    </Screen>
  );
};

createRoot(document.getElementById('root')!).render(
  <BootstrapContext value={bootstrap}>
    <Gallery />
    <Toaster />
  </BootstrapContext>,
);
