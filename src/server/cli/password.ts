import { existsSync } from 'node:fs';
import { hashPassword, readablePassword } from '../auth/passwords.ts';
import { allUsers, replacePassword, userByName } from '../auth/users.ts';
import { loadConfig, paths } from '../config.ts';
import { openAppDb } from '../db/open.ts';
import { PLACE } from '../place.ts';

// For a forgotten password: docker exec <container> node src/server/cli/password.ts <Name>

const fail = (message: string) => {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
};

const main = async (name: string) => {
  const p = paths(loadConfig().dataDir);
  if (!existsSync(p.appDb)) return fail(`Hier liegt keine Datenbank: ${p.appDb}`);
  const db = openAppDb(p);
  try {
    const user = userByName(db, name);
    if (!user) {
      const names = allUsers(db).map((one) => `  ${one.name}`);
      if (names.length === 0) return fail('Es gibt noch kein Konto. Öffne Kartei im Browser und lege eines an.');
      const problem = name ? `Ein Konto „${name}“ gibt es nicht.` : 'Bitte gib den Namen des Kontos an.';
      return fail([problem, 'Vorhandene Konten:', ...names].join('\n'));
    }
    const password = readablePassword();
    replacePassword(db, user.id, await hashPassword(password));
    process.stdout.write(
      `Neues Passwort für ${user.name}: ${password}\n` +
        'Alle Geräte dieses Kontos sind abgemeldet. Ändere das Passwort nach dem Anmelden unter Mehr, Konto.\n' +
        `Meldet die App noch zu viele Fehlversuche, warte bis zu 15 Minuten oder ${PLACE.again}.\n`,
    );
  } finally {
    db.close();
  }
};

await main(process.argv.slice(2).join(' ').trim());
