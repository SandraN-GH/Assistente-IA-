import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import {
  FormalMinutesData,
  Meeting,
  SuggestedActionItem,
} from '../types/app';
import {
  REVIEW_STATUS_LABELS,
  TASK_STATUS_LABELS,
  formatShortDatePtBR,
  formatStopwatch,
} from './formatters';

function sanitizeFileSlug(value: string): string {
  return (
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 60) || 'ata-reuniao'
  );
}

export function computeEndTimeHHMM(
  startTimeHHMM: string | undefined,
  durationSeconds: number
): string | null {
  if (!startTimeHHMM || !/^\d{2}:\d{2}$/.test(startTimeHHMM)) return null;
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return null;

  const [hh, mm] = startTimeHHMM.split(':').map(Number);
  const totalMinutes = hh * 60 + mm + Math.max(1, Math.round(durationSeconds / 60));
  const endH = Math.floor(totalMinutes / 60) % 24;
  const endM = totalMinutes % 60;
  return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
}

export function compileFormalMinutesToMarkdown(
  formal: FormalMinutesData,
  actionItems: SuggestedActionItem[]
): string {
  const lines: string[] = [];

  lines.push(`# Ata de Reunião — ${formal.titulo}`);
  lines.push('');
  lines.push('## 1. Identificação');
  lines.push(`- **Título:** ${formal.titulo}`);
  lines.push(
    `- **Data:** ${formal.data ? formatShortDatePtBR(formal.data) : 'a definir'}`
  );
  lines.push(
    `- **Horário inicial:** ${formal.horarioInicial || 'a definir'} | **Horário final:** ${
      formal.horarioFinal || 'a definir'
    }`
  );
  lines.push(`- **Local / Modalidade:** ${formal.localOuModalidade || 'a definir'}`);
  lines.push('');

  lines.push('## 2. Participantes Informados ou Confirmados');
  if (formal.participantes.length > 0) {
    formal.participantes.forEach((p) => lines.push(`- ${p}`));
  } else {
    lines.push('- Participantes a definir (nenhum informado manualmente).');
  }
  lines.push('');

  lines.push('## 3. Objetivo e Pauta');
  lines.push(formal.objetivoEPauta || 'Objetivo/pauta não informados.');
  lines.push('');

  lines.push('## 4. Resumo das Discussões por Assunto');
  if (formal.discussoesPorAssunto.length > 0) {
    formal.discussoesPorAssunto.forEach((d) => {
      const classLabel =
        d.classificacao === 'decisao'
          ? 'Decisão'
          : d.classificacao === 'proposta'
          ? 'Proposta'
          : 'Discussão';
      const refs =
        d.segmentoIdsReferencia.length > 0
          ? ` _(Segmentos: ${d.segmentoIdsReferencia.join(', ')})_`
          : '';
      lines.push(`- **[${classLabel}] ${d.assunto}:** ${d.resumo}${refs}`);
    });
  } else {
    lines.push('- Nenhum tópico detalhado registrado.');
  }
  lines.push('');

  lines.push('## 5. Decisões Efetivamente Tomadas');
  if (formal.decisoesTomadas.length > 0) {
    formal.decisoesTomadas.forEach((dec, idx) => {
      const refs =
        dec.segmentoIdsReferencia.length > 0
          ? ` _(Evidência: ${dec.segmentoIdsReferencia.join(', ')})_`
          : ' _(Sem segmento específico referenciado)_';
      lines.push(`${idx + 1}. ${dec.decisao}${refs}`);
    });
  } else {
    lines.push('- Nenhuma decisão conclusiva registrada na transcrição.');
  }
  lines.push('');

  lines.push('## 6. Encaminhamentos e Plano de Ação');
  if (actionItems.length > 0) {
    lines.push('| Tarefa | Responsável | Prazo | Status | Segmentos |');
    lines.push('| --- | --- | --- | --- | --- |');
    actionItems.forEach((item) => {
      const owner = item.owner || 'a definir';
      const due = item.dueDate ? formatShortDatePtBR(item.dueDate) : 'a definir';
      const st = TASK_STATUS_LABELS[item.status ?? 'pendente'];
      const segs =
        item.sourceSegmentIds && item.sourceSegmentIds.length > 0
          ? item.sourceSegmentIds.join(', ')
          : '—';
      lines.push(
        `| ${item.title.replace(/\|/g, '/')} | ${owner.replace(/\|/g, '/')} | ${due} | ${st} | ${segs} |`
      );
    });
  } else {
    lines.push('- Nenhum encaminhamento formalizado até o momento.');
  }
  lines.push('');

  lines.push('## 7. Pendências e Assuntos para a Próxima Reunião');
  if (formal.pendenciasProximaReuniao.length > 0) {
    formal.pendenciasProximaReuniao.forEach((p) => lines.push(`- ${p}`));
  } else {
    lines.push('- Nenhuma pendência registrada.');
  }

  if (formal.lacunasSinalizadas.length > 0) {
    lines.push('');
    lines.push('### Lacunas ou Trechos Incompletos Sinalizados');
    formal.lacunasSinalizadas.forEach((gap) => lines.push(`- ${gap}`));
  }
  lines.push('');

  lines.push('## 8. Encerramento e Aprovação');
  lines.push(formal.encerramento || 'Reunião encerrada conforme registro.');
  lines.push('');
  lines.push(`- **Status da revisão:** ${formal.camposAprovacao.statusRevisao}`);
  lines.push(
    `- **Aprovado por:** ${formal.camposAprovacao.aprovadoPor || 'a definir (aguardando revisão humana)'}`
  );
  lines.push(
    `- **Data da aprovação:** ${
      formal.camposAprovacao.dataAprovacao
        ? formatShortDatePtBR(formal.camposAprovacao.dataAprovacao)
        : 'a definir'
    }`
  );

  return lines.join('\n');
}

export function downloadMarkdownMinutes(meeting: Meeting, markdownText: string): void {
  const blob = new Blob([markdownText], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFileSlug(meeting.title)}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function makeSimpleCell(text: string, bold = false): TableCell {
  return new TableCell({
    borders: {
      top: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
      bottom: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
      left: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
      right: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
    },
    children: [
      new Paragraph({
        children: [new TextRun({ text, bold, size: 20 })],
      }),
    ],
  });
}

export async function downloadDocxMinutes(
  meeting: Meeting,
  markdownFallback: string
): Promise<void> {
  const formal = meeting.formalMinutes;
  const actionItems = meeting.suggestedActionItems ?? [];

  const children: Array<Paragraph | Table> = [];

  children.push(
    new Paragraph({
      text: `ATA DE REUNIÃO — ${formal?.titulo || meeting.title}`,
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.LEFT,
      spacing: { after: 200 },
    })
  );

  if (formal) {
    children.push(
      new Paragraph({
        text: '1. Identificação',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 160, after: 80 },
      })
    );

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              makeSimpleCell('Data', true),
              makeSimpleCell(
                formal.data ? formatShortDatePtBR(formal.data) : 'a definir'
              ),
              makeSimpleCell('Duração', true),
              makeSimpleCell(formatStopwatch(meeting.durationSeconds)),
            ],
          }),
          new TableRow({
            children: [
              makeSimpleCell('Horário inicial', true),
              makeSimpleCell(formal.horarioInicial || 'a definir'),
              makeSimpleCell('Horário final', true),
              makeSimpleCell(formal.horarioFinal || 'a definir'),
            ],
          }),
          new TableRow({
            children: [
              makeSimpleCell('Local / Modalidade', true),
              makeSimpleCell(formal.localOuModalidade || 'a definir'),
              makeSimpleCell('Status da Ata', true),
              makeSimpleCell(REVIEW_STATUS_LABELS[meeting.reviewStatus]),
            ],
          }),
        ],
      })
    );

    children.push(
      new Paragraph({
        text: '2. Participantes Informados ou Confirmados',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 200, after: 80 },
      })
    );
    if (formal.participantes.length > 0) {
      formal.participantes.forEach((p) => {
        children.push(
          new Paragraph({
            text: `• ${p}`,
            spacing: { after: 40 },
          })
        );
      });
    } else {
      children.push(
        new Paragraph({ text: '• Participantes a definir (nenhum informado).' })
      );
    }

    children.push(
      new Paragraph({
        text: '3. Objetivo e Pauta',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 200, after: 80 },
      }),
      new Paragraph({
        text: formal.objetivoEPauta || meeting.agenda || 'Não informado.',
        spacing: { after: 100 },
      })
    );

    children.push(
      new Paragraph({
        text: '4. Resumo das Discussões por Assunto',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 200, after: 80 },
      })
    );
    if (formal.discussoesPorAssunto.length > 0) {
      formal.discussoesPorAssunto.forEach((d) => {
        const classLabel =
          d.classificacao === 'decisao'
            ? 'Decisão'
            : d.classificacao === 'proposta'
            ? 'Proposta'
            : 'Discussão';
        const refs =
          d.segmentoIdsReferencia.length > 0
            ? ` [Segmentos: ${d.segmentoIdsReferencia.join(', ')}]`
            : '';
        children.push(
          new Paragraph({
            children: [
              new TextRun({ text: `[${classLabel}] ${d.assunto}: `, bold: true }),
              new TextRun({ text: `${d.resumo}${refs}` }),
            ],
            spacing: { after: 80 },
          })
        );
      });
    } else {
      children.push(new Paragraph({ text: 'Nenhum tópico detalhado.' }));
    }

    children.push(
      new Paragraph({
        text: '5. Decisões Efetivamente Tomadas',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 200, after: 80 },
      })
    );
    if (formal.decisoesTomadas.length > 0) {
      formal.decisoesTomadas.forEach((dec, idx) => {
        const refs =
          dec.segmentoIdsReferencia.length > 0
            ? ` [Evidência: ${dec.segmentoIdsReferencia.join(', ')}]`
            : '';
        children.push(
          new Paragraph({
            text: `${idx + 1}. ${dec.decisao}${refs}`,
            spacing: { after: 60 },
          })
        );
      });
    } else {
      children.push(
        new Paragraph({ text: 'Nenhuma decisão conclusiva registrada na transcrição.' })
      );
    }

    children.push(
      new Paragraph({
        text: '6. Encaminhamentos e Plano de Ação',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 200, after: 80 },
      })
    );
    if (actionItems.length > 0) {
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                makeSimpleCell('Tarefa', true),
                makeSimpleCell('Responsável', true),
                makeSimpleCell('Prazo', true),
                makeSimpleCell('Status', true),
                makeSimpleCell('Segmentos', true),
              ],
            }),
            ...actionItems.map(
              (item) =>
                new TableRow({
                  children: [
                    makeSimpleCell(item.title),
                    makeSimpleCell(item.owner || 'a definir'),
                    makeSimpleCell(
                      item.dueDate ? formatShortDatePtBR(item.dueDate) : 'a definir'
                    ),
                    makeSimpleCell(TASK_STATUS_LABELS[item.status ?? 'pendente']),
                    makeSimpleCell(
                      item.sourceSegmentIds?.length
                        ? item.sourceSegmentIds.join(', ')
                        : '—'
                    ),
                  ],
                })
            ),
          ],
        })
      );
    } else {
      children.push(new Paragraph({ text: 'Nenhum encaminhamento formalizado.' }));
    }

    children.push(
      new Paragraph({
        text: '7. Pendências e Assuntos para a Próxima Reunião',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 200, after: 80 },
      })
    );
    if (formal.pendenciasProximaReuniao.length > 0) {
      formal.pendenciasProximaReuniao.forEach((p) => {
        children.push(new Paragraph({ text: `• ${p}`, spacing: { after: 40 } }));
      });
    } else {
      children.push(new Paragraph({ text: '• Nenhuma pendência registrada.' }));
    }

    if (formal.lacunasSinalizadas.length > 0) {
      children.push(
        new Paragraph({
          text: 'Lacunas Sinalizadas na Transcrição',
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 120, after: 60 },
        })
      );
      formal.lacunasSinalizadas.forEach((gap) => {
        children.push(new Paragraph({ text: `• ${gap}`, spacing: { after: 40 } }));
      });
    }

    children.push(
      new Paragraph({
        text: '8. Encerramento e Aprovação',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 200, after: 80 },
      }),
      new Paragraph({
        text: formal.encerramento || 'Reunião encerrada conforme registro.',
        spacing: { after: 100 },
      }),
      new Paragraph({
        text: `Status: ${REVIEW_STATUS_LABELS[meeting.reviewStatus]} | Aprovado por: ${
          meeting.approvedBy || formal.camposAprovacao.aprovadoPor || 'a definir'
        } | Data: ${
          meeting.approvedAt || formal.camposAprovacao.dataAprovacao
            ? formatShortDatePtBR(
                (meeting.approvedAt || formal.camposAprovacao.dataAprovacao) as string
              )
            : 'a definir'
        }`,
      })
    );
  } else {
    markdownFallback.split('\n').forEach((line) => {
      children.push(new Paragraph({ text: line, spacing: { after: 60 } }));
    });
  }

  const doc = new Document({
    sections: [{ children }],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFileSlug(meeting.title)}.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
