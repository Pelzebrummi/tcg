import { isDay } from '#shared/days.ts';
import { readText } from '../jobs/read-text.ts';
import type { Work } from '../jobs/work.ts';
import { log } from '../log.ts';
import { SourceError } from '../net.ts';

export const ECB_URL = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';

/** Fetches the reference rate of the European Central Bank. There is none on weekends, so the latest one counts. */
export const dollarsPerEuro = async ({ db, net, signal }: Work): Promise<number> => {
  try {
    const { text } = await readText(net, ECB_URL, signal);
    const day = /\btime=['"]([\d-]+)['"]/.exec(text ?? '')?.[1];
    const usd = Number(/\bcurrency=['"]USD['"]\s+rate=['"]([\d.]+)['"]/.exec(text ?? '')?.[1]);
    if (!isDay(day) || !(usd > 0)) throw new SourceError('Die Europäische Zentralbank liefert keinen Dollarkurs.');
    db.prepare('INSERT OR REPLACE INTO rate (day, usd) VALUES (?, ?)').run(day, usd);
  } catch (error) {
    if (!(error instanceof SourceError)) throw error;
    log.warn('Der Wechselkurs ließ sich nicht laden, der letzte bekannte gilt weiter', error);
  }
  const usd = db.prepare('SELECT usd FROM rate ORDER BY day DESC LIMIT 1').pluck().get() as number | undefined;
  if (usd === undefined) throw new SourceError('Es ist noch kein Wechselkurs für Dollarpreise bekannt.');
  return usd;
};
