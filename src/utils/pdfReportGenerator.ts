import { jsPDF } from 'jspdf';
import type { SessionHistoryEntry } from '../components/HistoryView';
import type { QueueROIConfig } from '../core/queueRoi';
import type { OperationalInputs } from '../research/operationalConfig';
import type { AnalysisOutput } from '../services/imageProcessor';

export interface PdfReportPayload {
  appTitle: string;
  exportedAtIso: string;
  ops: OperationalInputs;
  roiConfig?: QueueROIConfig;
  latestAnalysis: AnalysisOutput | null;
  history: SessionHistoryEntry[];
}

export function buildPdfReportDocument(payload: PdfReportPayload): jsPDF {
  const { appTitle, exportedAtIso, ops, roiConfig, latestAnalysis, history } = payload;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 16) {
      doc.addPage();
      y = 16;
    }
  };

  const drawSectionTitle = (title: string) => {
    ensureSpace(14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(title, margin, y);
    y += 2.2;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.35);
    doc.line(margin, y, margin + contentWidth, y);
    y += 5.5;
  };

  const drawKeyValueRows = (rows: Array<[string, string]>) => {
    doc.setFontSize(9.5);
    for (const [label, val] of rows) {
      const wrapped = doc.splitTextToSize(val, contentWidth - 58);
      const rowH = Math.max(5.5, wrapped.length * 4.5 + 1.5);
      ensureSpace(rowH);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(71, 85, 105);
      doc.text(label, margin, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(15, 23, 42);
      doc.text(wrapped, margin + 56, y);
      y += rowH;
    }
    y += 2;
  };

  // Document Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 28, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(255, 255, 255);
  doc.text('Smart-PQTADA 2.0 — Session & Queue Findings Report', margin, 12.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  doc.text(`${appTitle}  |  Generated: ${exportedAtIso}`, margin, 20.5);
  y = 36;

  // 1. Operational Context & ROI Configuration
  drawSectionTitle('1. Facility Operational Configuration');
  const configRows: Array<[string, string]> = [
    ['Facility Preset:', ops.queueType],
    [
      'Active / Min-Max Counters:',
      `${ops.activeCounters} active (min ${ops.minCounters} / max ${ops.maxCounters})`,
    ],
    [
      'Staffing & Operating Hours:',
      `${ops.availableStaff} available staff  |  ${ops.operatingHoursLabel} (${
        ops.isWithinOperatingHours ? 'Within Hours' : 'Outside Hours'
      })`,
    ],
    [
      'Service & Arrival Rates:',
      `mu = ${ops.serviceRatePerCounterPerMin}/min/counter  |  Baseline lambda = ${
        ops.historicalArrivalRatePerMin ?? 'Not specified'
      }/min`,
    ],
    [
      'SLA & Cost Weights:',
      `SLA <= ${ops.slaWaitThresholdMin} min  |  Staff cost = ${ops.hourlyStaffCost} units/hr  |  J(x) weights (${ops.weights.alphaWait}, ${ops.weights.betaCost}, ${ops.weights.gammaRisk})`,
    ],
  ];
  if (roiConfig) {
    configRows.push([
      'Queue ROI Configuration:',
      roiConfig.enabled
        ? `Enabled (${roiConfig.laneCount} lane${roiConfig.laneCount > 1 ? 's' : ''}) | Wait ROI (${roiConfig.waitingArea.x.toFixed(2)}, ${roiConfig.waitingArea.y.toFixed(2)}, w=${roiConfig.waitingArea.w.toFixed(2)}, h=${roiConfig.waitingArea.h.toFixed(2)}) | Service ROI (${roiConfig.serviceArea.x.toFixed(2)}, ${roiConfig.serviceArea.y.toFixed(2)}, w=${roiConfig.serviceArea.w.toFixed(2)}, h=${roiConfig.serviceArea.h.toFixed(2)})`
        : 'Disabled (full-frame counting mode)',
    ]);
  }
  drawKeyValueRows(configRows);

  // 2. Latest Analysis Findings
  drawSectionTitle('2. Latest Vision & Decision Findings');
  if (latestAnalysis && !latestAnalysis.error && latestAnalysis.queueState && latestAnalysis.uncertainty) {
    const qs = latestAnalysis.queueState;
    const unc = latestAnalysis.uncertainty;
    const mmc = latestAnalysis.queueingMMc;
    const mm1 = latestAnalysis.queueingMM1;
    const dec = latestAnalysis.decision;

    drawKeyValueRows([
      ['Observation Mode:', latestAnalysis.isVideo ? 'Video Sequence (ByteTrack + ROI)' : 'Static Image'],
      [
        'Role Separation Counts:',
        `Waiting: ${qs.queueCount}  |  Served: ${qs.beingServedCount}  |  Walk-Through: ${qs.walkingThroughCount}  |  Total Visible: ${qs.totalVisibleCount}`,
      ],
      [
        'Calibrated Queue & Bound:',
        `${unc.calibratedCount.toFixed(1)} waiting customers  (90% NEX-CP Interval: [${unc.intervalLow}, ${unc.intervalHigh}], Width: ${unc.intervalWidth})`,
      ],
      [
        'Observation Reliability:',
        `${Math.round(unc.reliabilityScore * 100)}%  (${unc.visibilityCondition})  |  Overlap ${(unc.breakdown.overlapOcclusion * 100).toFixed(1)}%, Low-Conf ${(unc.breakdown.lowConfidenceRatio * 100).toFixed(1)}%`,
      ],
      [
        'Scene Diagnostics:',
        `${qs.sceneDiagnostics.lightingCondition}, ${qs.sceneDiagnostics.blurCondition}  |  Queue Length: ${qs.queueLengthMeters.toFixed(1)} m, Density: ${qs.queueDensityPerSqM.toFixed(2)} /m²`,
      ],
      [
        'Wait Time Comparison:',
        `M/M/c (c=${mmc?.counters ?? ops.activeCounters}): ${mmc ? mmc.stateConditionedWqMin.toFixed(1) : '—'} min (rho=${mmc ? mmc.utilizationRho.toFixed(2) : '—'})  vs.  M/M/1: ${mm1 ? mm1.stateConditionedWqMin.toFixed(1) : '—'} min`,
      ],
      [
        'Runtime Speed:',
        `${latestAnalysis.avgInferenceMs.toFixed(1)} ms/frame (${latestAnalysis.inferenceFps.toFixed(1)} FPS)`,
      ],
    ]);

    if (dec) {
      ensureSpace(24);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      const decLines = doc.splitTextToSize(
        `${dec.policyTier} (${dec.confidenceLabel} Confidence): ${dec.actionTitle}\n${dec.explanation}`,
        contentWidth - 8
      );
      const boxH = decLines.length * 4.6 + 6;
      ensureSpace(boxH + 4);
      doc.rect(margin, y, contentWidth, boxH, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(decLines, margin + 4, y + 5.5);
      y += boxH + 5;
    }

    if (latestAnalysis.congestionForecast) {
      const fc = latestAnalysis.congestionForecast;
      if (!fc.isTemporalContextAvailable && fc.temporalWarning) {
        drawKeyValueRows([['Multi-Horizon Forecast:', fc.temporalWarning]]);
      } else if (fc.horizons.length > 0) {
        drawSectionTitle('2b. Multi-Horizon Congestion Forecast (5 / 15 / 30 min)');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setFillColor(241, 245, 249);
        doc.rect(margin, y - 3.5, contentWidth, 6, 'F');
        doc.text('Horizon', margin + 2, y);
        doc.text('Queue Mid [Int]', margin + 36, y);
        doc.text('Wait Mid [Int]', margin + 84, y);
        doc.text('Arrival/Cap (/min)', margin + 130, y);
        doc.text('Level', margin + 166, y);
        y += 5;
        doc.setFont('helvetica', 'normal');
        for (const h of fc.horizons) {
          ensureSpace(6);
          doc.text(`+${h.horizonMinutes} min`, margin + 2, y);
          doc.text(
            `${h.predictedQueueMid.toFixed(1)} [${h.predictedQueueLow}-${h.predictedQueueHigh}]`,
            margin + 36,
            y
          );
          doc.text(
            `${h.predictedWaitMidMin.toFixed(1)}m [${h.predictedWaitLowMin}-${h.predictedWaitHighMin}]`,
            margin + 84,
            y
          );
          doc.text(
            `${h.expectedArrivalRatePerMin}/${h.expectedServiceRatePerMin}`,
            margin + 130,
            y
          );
          doc.text(h.congestionLevel, margin + 166, y);
          y += 5;
        }
        y += 3;
      }
    }

    // Embed annotated visual frame if valid PNG data URL (browser runtime)
    if (
      latestAnalysis.annotatedImage &&
      latestAnalysis.annotatedImage.startsWith('data:image/')
    ) {
      try {
        const props = doc.getImageProperties(latestAnalysis.annotatedImage);
        const maxW = contentWidth;
        const maxH = 74;
        const scale = Math.min(maxW / props.width, maxH / props.height);
        const drawW = props.width * scale;
        const drawH = props.height * scale;
        ensureSpace(drawH + 10);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(71, 85, 105);
        doc.text('Annotated Detection & Queue ROI Snapshot:', margin, y);
        y += 3;
        doc.addImage(latestAnalysis.annotatedImage, 'PNG', margin, y, drawW, drawH);
        y += drawH + 6;
      } catch {
        // Skip image embedding if image metadata cannot be decoded in headless test runtime
      }
    }
  } else {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'No completed image or video analysis is loaded in the active monitor yet.',
      margin,
      y
    );
    y += 8;
  }

  // 3. Session History Summary & Audit Log
  drawSectionTitle(`3. Session Observation History (${history.length} records)`);
  if (history.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'No observation history entries recorded during this session yet.',
      margin,
      y
    );
    y += 7;
  } else {
    const avgCal =
      history.reduce((s, e) => s + e.calibratedCount, 0) / history.length;
    const avgWait =
      history.reduce((s, e) => s + e.waitTimeMin, 0) / history.length;
    const avgRel =
      history.reduce((s, e) => s + e.reliabilityScore, 0) / history.length;
    const approvedCount = history.filter((e) => e.approved).length;

    drawKeyValueRows([
      [
        'Session Aggregates:',
        `Avg Calibrated Queue: ${avgCal.toFixed(1)}  |  Avg Wait: ${avgWait.toFixed(
          1
        )} min  |  Avg Reliability: ${Math.round(
          avgRel * 100
        )}%  |  Admin Approvals: ${approvedCount}/${history.length}`,
      ],
    ]);

    const drawTableHeader = () => {
      ensureSpace(10);
      doc.setFillColor(241, 245, 249);
      doc.rect(margin, y - 3.8, contentWidth, 6.2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(51, 65, 85);
      doc.text('Time', margin + 1.5, y);
      doc.text('Source / Mode', margin + 20, y);
      doc.text('Vis/Wait', margin + 62, y);
      doc.text('Cal [Int]', margin + 80, y);
      doc.text('Wait', margin + 104, y);
      doc.text('Rel.', margin + 120, y);
      doc.text('Policy & Action', margin + 135, y);
      y += 5.2;
    };

    drawTableHeader();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);

    for (const entry of history) {
      const actionStr = `${entry.policyTier}: ${entry.decisionTitle} (${
        entry.approved ? `Applied ${entry.recommendedCounters}` : 'Pending'
      })`;
      const wrappedAction = doc.splitTextToSize(actionStr, contentWidth - 136);
      const rowH = Math.max(5.2, wrappedAction.length * 3.8 + 1.8);
      if (y + rowH > pageHeight - 16) {
        doc.addPage();
        y = 16;
        drawTableHeader();
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.8);
      }
      doc.setTextColor(15, 23, 42);
      doc.text(entry.timestampIso.slice(11, 19), margin + 1.5, y);
      const srcLabel = `${entry.sourceName.slice(0, 18)} (${entry.mode[0]})`;
      doc.text(srcLabel, margin + 20, y);
      doc.text(`${entry.rawVisible}/${entry.waitingCount}`, margin + 62, y);
      doc.text(
        `${entry.calibratedCount.toFixed(1)} [${entry.intervalLow}-${entry.intervalHigh}]`,
        margin + 80,
        y
      );
      doc.text(`${entry.waitTimeMin.toFixed(1)}m`, margin + 104, y);
      doc.text(`${Math.round(entry.reliabilityScore * 100)}%`, margin + 120, y);
      doc.text(wrappedAction, margin + 135, y);
      y += rowH;
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(margin, y - 1.2, margin + contentWidth, y - 1.2);
    }
  }

  // Page Footer Numbers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Smart-PQTADA 2.0  ·  Uncertainty-Aware Queue Analytics`,
      margin,
      pageHeight - 8
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin - 18, pageHeight - 8);
  }

  return doc;
}

export function downloadStructuredPdfReport(
  payload: PdfReportPayload,
  filename = 'smart_pqtada_2_session_report.pdf'
): void {
  const doc = buildPdfReportDocument(payload);
  doc.save(filename);
}
