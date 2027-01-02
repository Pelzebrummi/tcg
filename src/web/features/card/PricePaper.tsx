import { ArrowSquareOutIcon } from '@phosphor-icons/react/ArrowSquareOut';
import type { PrintDetail, PublishedPrice, VariantInfo } from '#shared/card.ts';
import { type Cents, formatMoney } from '#shared/money.ts';
import type { ProductType } from '#shared/products.ts';
import { Paper } from '../../ui/Paper.tsx';
import { PriceNote } from '../../ui/Price.tsx';
import { type Fact, Facts } from './Facts.tsx';
import css from './PricePaper.module.css';
import { ValueHead } from './ValueHead.tsx';

const figuresOf = ({ source, trend, avg7, avg30, avg, low }: PublishedPrice): Fact[] => {
  const amount = (cents: Cents | null) => cents !== null && formatMoney(cents);
  if (source === 'tcgplayer') return [{ label: 'Marktpreis bei TCGplayer', value: amount(trend) }];
  return [
    { label: 'Trend', value: amount(trend) },
    { label: 'Schnitt 7 Tage', value: amount(avg7) },
    { label: 'Schnitt 30 Tage', value: amount(avg30) },
    { label: 'Durchschnitt', value: amount(avg) },
    { label: 'Günstigstes Angebot', value: amount(low) },
  ];
};

/** What the figures mean and what they do not tell. */
const Explanation = ({
  product,
  origin,
  published,
}: {
  product: ProductType | null;
  origin: VariantInfo['price']['origin'];
  published: readonly PublishedPrice[];
}) => {
  if (origin === 'tcgplayer') {
    return (
      <>
        {product && <p>Die Preise gelten für versiegelte Ware.</p>}
        <p>TCGplayer ist ein Marktplatz in den USA. Der Marktpreis von dort ist in Euro umgerechnet.</p>
      </>
    );
  }
  const isMedian = published.some((from) => from.source === 'cardmarket' && from.trend && from.avg7 && from.avg30);
  return (
    <>
      {isMedian && <p>Der Marktwert ist der mittlere von Trend, 7-Tage- und 30-Tage-Schnitt.</p>}
      <p>
        {product
          ? 'Die Preise gelten für versiegelte Ware. Die westlichen Sprachen unterscheidet Cardmarket dabei nicht.'
          : 'Cardmarket unterscheidet bei diesen Preisen weder den Zustand noch die westlichen Sprachen.'}
      </p>
      {published.some(({ source }) => source === 'tcgplayer') && (
        <p>Der Marktpreis bei TCGplayer ist in Euro umgerechnet.</p>
      )}
    </>
  );
};

export interface PricePaperProps {
  product: ProductType | null;
  variant: VariantInfo;
  /** Follows a moment after the variant when the page was opened from a list. */
  detail: Pick<PrintDetail, 'published' | 'links'> | undefined;
}

/** What the chosen variant is worth, and all published figures behind that value. */
export const PricePaper = ({ product, variant: { key, price }, detail }: PricePaperProps) => {
  const published = (detail?.published ?? []).filter(({ variantKey }) => variantKey === key);
  const figures = published.flatMap(figuresOf);
  const hasFigures = figures.some(({ value }) => value);
  return (
    <Paper>
      <h2 className="visually-hidden">Preis</h2>
      <ValueHead cents={price.value} flags={price.flags}>
        {price.value !== null && <PriceNote price={{ ...price, flags: [] }} />}
        {price.value === null && price.flags.length === 0 && (
          <span>
            {`Für ${product ? 'dieses Produkt' : 'diese Karte'} gibt es zurzeit keinen Preis. Beim Hinzufügen kannst du einen eigenen eintragen.`}
          </span>
        )}
      </ValueHead>
      {hasFigures && <Facts facts={figures} />}
      {detail && (hasFigures || detail.links.length > 0) && (
        <div className={css.foot}>
          {hasFigures && <Explanation product={product} origin={price.origin} published={published} />}
          {detail.links.map(({ label, url }) => (
            <a key={url} href={url} target="_blank" rel="noreferrer">
              Bei {label} ansehen
              <ArrowSquareOutIcon size={17} weight="bold" aria-hidden />
            </a>
          ))}
        </div>
      )}
    </Paper>
  );
};
