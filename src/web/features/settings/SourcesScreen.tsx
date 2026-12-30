import type { GameMeta } from '#shared/game.ts';
import { useBootstrap } from '../../app/queries.ts';
import { List, Row } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { Screen } from '../../ui/Screen.tsx';
import css from './settings.module.css';

type Sources = GameMeta['attribution'];

const RECOGNITION: Sources = [
  {
    label: 'Bildvergleich: Modell von CardCorpus, Built with DINOv3 (DINOv3 License)',
    url: 'https://github.com/facebookresearch/dinov3/blob/main/LICENSE.md',
  },
  { label: 'Bildmerkmale der Karten: CardCorpus (CC BY 4.0)', url: 'https://cardcorpus.com' },
  {
    label: 'Texterkennung: PP\u2011OCRv6 von PaddlePaddle (Apache License 2.0)',
    url: 'https://github.com/PaddlePaddle/PaddleOCR',
  },
];

const OTHERS: Sources = [
  {
    label: 'Wechselkurs für Dollarpreise: Europäische Zentralbank',
    url: 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html',
  },
  {
    label: 'Überschriften: Sofia Sans Condensed (SIL Open Font License 1.1)',
    url: 'https://github.com/lettersoup/Sofia-Sans',
  },
  { label: 'Schrift im PDF: Noto\u00a0Sans (SIL Open Font License 1.1)', url: 'https://notofonts.github.io' },
  { label: 'Symbole: Phosphor Icons (MIT License)', url: 'https://phosphoricons.com' },
];

/** What the server fetches whatever the games are. Each game names its own addresses. */
const COMMON_REQUESTS: GameMeta['requests'] = [
  { host: 'github.com', about: 'Die Dateien der Kartenerkennung. GitHub liefert alles von githubusercontent.com.' },
  { host: 'www.ecb.europa.eu', about: 'Der Wechselkurs des Tages.' },
];

const SourceList = ({ sources }: { sources: Sources }) => (
  <List>
    {sources.map(({ label, url }) => (
      <Row
        key={label}
        title={<span className={css.source}>{label}</span>}
        detail={new URL(url).host.replace(/^www\./, '')}
        href={url}
      />
    ))}
  </List>
);

/** Whose work the app is built on, and what leaves the server. */
export default function SourcesScreen() {
  const { games } = useBootstrap();
  const requests = Map.groupBy([...games.flatMap((game) => game.requests), ...COMMON_REQUESTS], ({ host }) => host);
  return (
    <Screen title="Quellen und Hinweise" back={{ to: '/mehr', label: 'Mehr' }} width="reading">
      {games.map(({ id, name, attribution, notice }) => (
        <Paper key={id} title={name}>
          <SourceList sources={attribution} />
          {notice && <p className={css.note}>{notice}</p>}
        </Paper>
      ))}
      <Paper title="Kartenerkennung">
        <SourceList sources={RECOGNITION} />
        <p className={css.note}>
          Für Kartei wurde das Modell umgewandelt. Die Bildmerkmale sind verkleinert und um neue Karten und Cyberpunk
          ergänzt.
        </p>
      </Paper>
      <Paper title="Außerdem">
        <SourceList sources={OTHERS} />
      </Paper>
      <Paper title="Was nach außen geht">
        <p className={css.intro}>
          Deine Sammlung, deine Fotos und deine Auswertungen verlassen deinen Server nicht. Er ruft nur Dateien ab. Die
          folgenden Adressen sehen dabei deinen Internetanschluss, den Namen „Kartei“ mit der Version und welche Datei
          abgerufen wird.
        </p>
        <List>
          {[...requests].map(([host, uses]) => (
            <Row key={host} title={host} detail={[...new Set(uses.map(({ about }) => about))].join(' ')} />
          ))}
        </List>
        <p className={css.note}>
          Bilder ruft dein Server von neuen Karten für die Kartenerkennung ab und von allen, die sich jemand ansieht.
          Welche Karten das sind, sieht die Adresse, von der die Bilder kommen.
        </p>
        <p className={css.note}>
          Öffnest du auf einer Karte den Link zu Cardmarket oder TCGplayer, besuchst du diese Seite selbst.
        </p>
      </Paper>
    </Screen>
  );
}
