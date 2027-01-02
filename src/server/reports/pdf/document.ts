import PDFDocument from 'pdfkit';
import { reportFields } from '#shared/report/fields.ts';
import { kindOf } from '#shared/report/kind.ts';
import { type ReportResult, runReport } from '#shared/report/run.ts';
import { writeCards } from './cards.ts';
import { writeChart } from './chart.ts';
import { planColumns } from './columns.ts';
import { fontOf } from './fonts.ts';
import { writeMargins } from './margins.ts';
import { writeNotes } from './notes.ts';
import { writeOverview } from './overview.ts';
import { openPaper, type Paper, STYLES } from './paper.ts';
import { writeFigures, writeTitle } from './summary.ts';
import type { PdfTask } from './task.ts';
import { createTypesetter } from './typesetter.ts';

const collect = (doc: PDFKit.PDFDocument): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

/** Figures and value history, side by side where the page is wide enough. */
const writeSummary = (paper: Paper, report: ReportResult, { history }: PdfTask, landscape: boolean): void => {
  const { left, right, y: top } = paper;
  // One day makes no line, and cards that never had a price have nothing to show.
  const hasChart = history.length > 1 && history.some(({ value }) => value > 0);
  if (!hasChart) {
    writeFigures(paper, report, paper);
    return;
  }
  const middle = (left + right) / 2;
  writeFigures(paper, report, landscape ? { left, right: middle - 24 } : paper);
  const bottom = paper.y;
  paper.y = landscape ? top : bottom + 14;
  writeChart(paper, history, landscape ? { left: middle, right } : paper);
  paper.y = Math.max(paper.y, bottom);
};

/** A report as a document for printing and handing on. */
export const writePdf = async (task: PdfTask): Promise<Buffer> => {
  const report = runReport(task.rows, task.config, reportFields(task.games), task.day);
  const doc = new PDFDocument({
    autoFirstPage: false,
    bufferPages: true,
    pdfVersion: '1.7',
    lang: 'de-DE',
    displayTitle: true,
    font: fontOf('text') as unknown as string,
    info: { Title: task.title, Creator: 'Kartei', Producer: 'Kartei' },
  });
  const file = collect(doc);
  const type = createTypesetter(doc);
  const plan = planColumns(report.columns, report.rows, type);
  const paper = openPaper(doc, type, plan.landscape);

  paper.turn();
  writeTitle(paper, task);
  if (report.rows.length === 0) {
    const nothing = kindOf(task.config) === 'product' ? 'kein Produkt' : 'keine Karte';
    paper.flow(`Zu dieser Auswertung gehört ${nothing}.`, STYLES.text);
  } else {
    writeSummary(paper, report, task, plan.landscape);
    const addPages = report.groups.length > 0 ? writeOverview(paper, report) : null;
    const places = writeCards(paper, report, plan);
    addPages?.(places);
    doc.switchToPage(paper.page - 1);
    writeNotes(paper, report, task);
  }
  writeMargins(paper, report.rows, task);
  doc.end();
  return file;
};
