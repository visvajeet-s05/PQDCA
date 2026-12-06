import { ANALYTICS_COLORS } from '../config/constants';

export class AnalyticsGenerator {
  createImageAnalytics(
    count: number,
    compliance: number,
    waitTime: number
  ): string {
    const width = 1200;
    const height = 400;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);

    // Subplot 1: Key Metrics (Horizontal Bar)
    this.drawHorizontalBarChart(
      ctx,
      { x: 30, y: 20, w: 360, h: 350 },
      'Key Metrics',
      ['People\nCount', 'Wait Time\n(min)', 'Compliance\n(%)'],
      [count, waitTime, compliance],
      [
        ANALYTICS_COLORS.PRIMARY,
        ANALYTICS_COLORS.WARNING,
        ANALYTICS_COLORS.SUCCESS,
      ]
    );

    // Subplot 2: Decision Indicator
    const decisionPos = waitTime < 10 ? 0 : waitTime <= 20 ? 1 : 2;
    this.drawIndicatorChart(
      ctx,
      { x: 420, y: 20, w: 360, h: 350 },
      'Decision Indicator',
      ['Go Now\n(<10min)', 'Moderate\n(10-20min)', 'Come Later\n(>20min)'],
      decisionPos,
      [
        ANALYTICS_COLORS.SUCCESS,
        ANALYTICS_COLORS.WARNING,
        ANALYTICS_COLORS.DANGER,
      ]
    );

    // Subplot 3: Social Distancing Pie
    this.drawPieChart(
      ctx,
      { x: 810, y: 20, w: 360, h: 350 },
      'Social Distancing',
      compliance
    );

    return canvas.toDataURL('image/png');
  }

  createVideoAnalytics(
    frameIndices: number[],
    frameCounts: number[],
    complianceScores: number[],
    avgCount: number,
    maxCount: number,
    flowRate: number
  ): string {
    const width = 1500;
    const height = 920;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#111827';
    ctx.font = 'bold 20px Plus Jakarta Sans, DM Sans, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('COMPREHENSIVE VIDEO ANALYTICS DASHBOARD', width / 2, 36);
    ctx.textAlign = 'left';

    const colW = 460;
    const rowH = 400;
    const padX = 30;
    const topY = 60;

    // 1. People Count Over Time
    this.drawLineChart(
      ctx,
      { x: padX, y: topY, w: colW, h: rowH },
      'People Count Over Time',
      'Frame Index',
      'People Count',
      frameIndices,
      frameCounts,
      ANALYTICS_COLORS.PRIMARY,
      [
        {
          value: avgCount,
          color: ANALYTICS_COLORS.WARNING,
          dash: [6, 4],
          label: `Average: ${avgCount.toFixed(1)}`,
        },
        {
          value: maxCount,
          color: ANALYTICS_COLORS.DANGER,
          dash: [2, 4],
          label: `Maximum: ${maxCount}`,
        },
      ]
    );

    // 2. Queue Statistics
    const minCount =
      frameCounts.length > 0 ? Math.min(...frameCounts) : 0;
    this.drawVerticalBarChart(
      ctx,
      { x: padX * 2 + colW, y: topY, w: colW, h: rowH },
      'Queue Statistics',
      'People Count',
      ['Average', 'Maximum', 'Minimum'],
      [avgCount, maxCount, minCount],
      [
        ANALYTICS_COLORS.SUCCESS,
        ANALYTICS_COLORS.DANGER,
        ANALYTICS_COLORS.PRIMARY,
      ]
    );

    // 3. Social Distancing Compliance
    this.drawLineChart(
      ctx,
      { x: padX * 3 + colW * 2, y: topY, w: colW, h: rowH },
      'Social Distancing Compliance',
      'Frame Index',
      'Compliance (%)',
      frameIndices,
      complianceScores,
      ANALYTICS_COLORS.SUCCESS,
      [
        {
          value: 70,
          color: '#EF4444',
          dash: [6, 4],
          label: 'Minimum (70%)',
        },
      ],
      [0, 105]
    );

    const row2Y = topY + rowH + 30;

    // 4. Count Distribution Histogram
    this.drawHistogram(
      ctx,
      { x: padX, y: row2Y, w: colW, h: rowH },
      'Count Distribution',
      frameCounts,
      avgCount
    );

    // 5. Queue Flow Rate
    const flowPos = flowRate < -0.5 ? 0 : Math.abs(flowRate) <= 0.5 ? 1 : 2;
    this.drawIndicatorChart(
      ctx,
      { x: padX * 2 + colW, y: row2Y, w: colW, h: rowH },
      'Queue Flow Rate',
      ['Fast\nDecrease', 'Stable', 'Slow\nIncrease'],
      flowPos,
      [
        ANALYTICS_COLORS.SUCCESS,
        ANALYTICS_COLORS.WARNING,
        ANALYTICS_COLORS.DANGER,
      ],
      flowRate.toFixed(2)
    );

    // 6. Summary Insights Box
    const avgCompliance =
      complianceScores.length > 0
        ? complianceScores.reduce((a, b) => a + b, 0) / complianceScores.length
        : 100;
    const trend =
      flowRate < -0.3
        ? 'Decreasing'
        : Math.abs(flowRate) < 0.3
          ? 'Stable'
          : 'Increasing';
    this.drawSummaryBox(ctx, { x: padX * 3 + colW * 2, y: row2Y, w: colW, h: rowH }, [
      'SUMMARY INSIGHTS',
      '',
      `Total Frames: ${frameCounts.length}`,
      `Avg People: ${avgCount.toFixed(1)}`,
      `Peak Count: ${maxCount}`,
      '',
      `Avg Compliance: ${avgCompliance.toFixed(1)}%`,
      '',
      `Flow Rate: ${flowRate.toFixed(2)}/frame`,
      `Trend: ${trend}`,
    ]);

    return canvas.toDataURL('image/png');
  }

  private drawHorizontalBarChart(
    ctx: CanvasRenderingContext2D,
    rect: { x: number; y: number; w: number; h: number },
    title: string,
    labels: string[],
    values: number[],
    colors: string[]
  ) {
    const padL = 90;
    const padR = 55;
    const padT = 44;
    const padB = 40;
    const pw = rect.w - padL - padR;
    const ph = rect.h - padT - padB;
    const ox = rect.x + padL;
    const oy = rect.y + padT;

    ctx.fillStyle = '#111827';
    ctx.font = 'bold 14px Plus Jakarta Sans, DM Sans, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, rect.x + rect.w / 2, rect.y + 22);

    const maxVal = Math.max(10, ...values) * 1.15;

    // Grid
    ctx.strokeStyle = '#E5E7EB';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const gx = ox + (pw * i) / 4;
      ctx.beginPath();
      ctx.moveTo(gx, oy);
      ctx.lineTo(gx, oy + ph);
      ctx.stroke();
      ctx.fillStyle = '#6B7280';
      ctx.font = '11px Plus Jakarta Sans, DM Sans, sans-serif';
      ctx.fillText(((maxVal * i) / 4).toFixed(0), gx, oy + ph + 16);
    }

    const rowH = ph / labels.length;
    const barH = rowH * 0.55;

    labels.forEach((label, idx) => {
      const cy = oy + rowH * idx + rowH / 2;
      const bw = (Math.max(0, values[idx]) / maxVal) * pw;

      ctx.fillStyle = colors[idx];
      ctx.fillRect(ox, cy - barH / 2, bw, barH);

      ctx.fillStyle = '#374151';
      ctx.font = '12px Plus Jakarta Sans, DM Sans, sans-serif';
      ctx.textAlign = 'right';
      const lines = label.split('\n');
      lines.forEach((line, lIdx) => {
        ctx.fillText(line, ox - 8, cy - (lines.length - 1) * 6 + lIdx * 14 + 4);
      });

      ctx.fillStyle = '#111827';
      ctx.font = 'bold 12px Plus Jakarta Sans, DM Sans, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(` ${values[idx].toFixed(1)}`, ox + bw + 4, cy + 4);
    });

    ctx.strokeStyle = '#9CA3AF';
    ctx.strokeRect(ox, oy, pw, ph);
    ctx.textAlign = 'left';
  }

  private drawIndicatorChart(
    ctx: CanvasRenderingContext2D,
    rect: { x: number; y: number; w: number; h: number },
    title: string,
    labels: string[],
    activeIdx: number,
    colors: string[],
    centerText?: string
  ) {
    const padL = 40;
    const padR = 20;
    const padT = 44;
    const padB = 50;
    const pw = rect.w - padL - padR;
    const ph = rect.h - padT - padB;
    const ox = rect.x + padL;
    const oy = rect.y + padT;

    ctx.fillStyle = '#111827';
    ctx.font = 'bold 14px Plus Jakarta Sans, DM Sans, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, rect.x + rect.w / 2, rect.y + 22);

    const colW = pw / labels.length;
    const barW = colW * 0.65;
    const barH = ph * 0.82;

    labels.forEach((label, idx) => {
      const bx = ox + colW * idx + (colW - barW) / 2;
      const by = oy + ph - barH;

      ctx.fillStyle = idx === activeIdx ? colors[idx] : 'rgba(209, 213, 219, 0.4)';
      ctx.fillRect(bx, by, barW, barH);

      if (idx === activeIdx && centerText) {
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 16px Plus Jakarta Sans, DM Sans, sans-serif';
        ctx.fillText(centerText, bx + barW / 2, by + barH / 2 + 5);
      }

      ctx.fillStyle = '#374151';
      ctx.font = '11px Plus Jakarta Sans, DM Sans, sans-serif';
      const lines = label.split('\n');
      lines.forEach((line, lIdx) => {
        ctx.fillText(line, bx + barW / 2, oy + ph + 16 + lIdx * 13);
      });
    });

    ctx.strokeStyle = '#9CA3AF';
    ctx.strokeRect(ox, oy, pw, ph);
    ctx.textAlign = 'left';
  }

  private drawPieChart(
    ctx: CanvasRenderingContext2D,
    rect: { x: number; y: number; w: number; h: number },
    title: string,
    compliance: number
  ) {
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 14px Plus Jakarta Sans, DM Sans, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, rect.x + rect.w / 2, rect.y + 22);

    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2 + 10;
    const radius = Math.min(rect.w, rect.h) * 0.32;
    const compRatio = Math.max(0, Math.min(100, compliance)) / 100;
    const startAngle = -Math.PI / 2;
    const compEnd = startAngle + Math.PI * 2 * compRatio;

    if (compRatio > 0) {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, startAngle, compEnd);
      ctx.closePath();
      ctx.fillStyle = ANALYTICS_COLORS.SUCCESS;
      ctx.fill();
    }

    if (compRatio < 1) {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, compEnd, startAngle + Math.PI * 2);
      ctx.closePath();
      ctx.fillStyle = '#FFCDD2';
      ctx.fill();
    }

    ctx.fillStyle = '#111827';
    ctx.font = 'bold 13px Plus Jakarta Sans, DM Sans, sans-serif';
    ctx.fillText(`Compliant: ${compliance.toFixed(1)}%`, cx, cy + radius + 24);
    ctx.fillStyle = '#6B7280';
    ctx.font = '12px Plus Jakarta Sans, DM Sans, sans-serif';
    ctx.fillText(`Gap: ${(100 - compliance).toFixed(1)}%`, cx, cy + radius + 42);
    ctx.textAlign = 'left';
  }

  private drawLineChart(
    ctx: CanvasRenderingContext2D,
    rect: { x: number; y: number; w: number; h: number },
    title: string,
    xLabel: string,
    yLabel: string,
    xs: number[],
    ys: number[],
    lineColor: string,
    refLines: Array<{ value: number; color: string; dash: number[]; label: string }>,
    fixedYRange?: [number, number]
  ) {
    const padL = 55;
    const padR = 20;
    const padT = 40;
    const padB = 45;
    const pw = rect.w - padL - padR;
    const ph = rect.h - padT - padB;
    const ox = rect.x + padL;
    const oy = rect.y + padT;

    ctx.fillStyle = '#111827';
    ctx.font = 'bold 14px Plus Jakarta Sans, DM Sans, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, rect.x + rect.w / 2, rect.y + 22);

    const minY = fixedYRange ? fixedYRange[0] : 0;
    const maxDataY = Math.max(1, ...ys, ...refLines.map((r) => r.value));
    const maxY = fixedYRange ? fixedYRange[1] : maxDataY * 1.15;

    const minX = xs.length > 0 ? Math.min(...xs) : 0;
    const maxX = xs.length > 0 ? Math.max(...xs) : 1;
    const xSpan = Math.max(1, maxX - minX);

    // Grid
    ctx.strokeStyle = '#E5E7EB';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const gy = oy + ph - (ph * i) / 4;
      ctx.beginPath();
      ctx.moveTo(ox, gy);
      ctx.lineTo(ox + pw, gy);
      ctx.stroke();

      ctx.fillStyle = '#6B7280';
      ctx.font = '11px Plus Jakarta Sans, DM Sans, sans-serif';
      ctx.textAlign = 'right';
      const val = minY + ((maxY - minY) * i) / 4;
      ctx.fillText(val.toFixed(0), ox - 6, gy + 4);
    }

    // Reference lines
    for (const ref of refLines) {
      const ry = oy + ph - ((ref.value - minY) / (maxY - minY)) * ph;
      ctx.save();
      ctx.strokeStyle = ref.color;
      ctx.lineWidth = 2;
      ctx.setLineDash(ref.dash);
      ctx.beginPath();
      ctx.moveTo(ox, ry);
      ctx.lineTo(ox + pw, ry);
      ctx.stroke();
      ctx.restore();
    }

    // Series line
    if (xs.length > 0) {
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      xs.forEach((x, idx) => {
        const px = xs.length === 1 ? ox + pw / 2 : ox + ((x - minX) / xSpan) * pw;
        const py = oy + ph - ((ys[idx] - minY) / (maxY - minY)) * ph;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      ctx.fillStyle = lineColor;
      xs.forEach((x, idx) => {
        const px = xs.length === 1 ? ox + pw / 2 : ox + ((x - minX) / xSpan) * pw;
        const py = oy + ph - ((ys[idx] - minY) / (maxY - minY)) * ph;
        ctx.beginPath();
        ctx.arc(px, py, 3.5, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    ctx.strokeStyle = '#9CA3AF';
    ctx.strokeRect(ox, oy, pw, ph);

    ctx.fillStyle = '#374151';
    ctx.font = '11px Plus Jakarta Sans, DM Sans, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(xLabel, ox + pw / 2, oy + ph + 30);

    ctx.save();
    ctx.translate(rect.x + 15, oy + ph / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(yLabel, 0, 0);
    ctx.restore();
    ctx.textAlign = 'left';
  }

  private drawVerticalBarChart(
    ctx: CanvasRenderingContext2D,
    rect: { x: number; y: number; w: number; h: number },
    title: string,
    yLabel: string,
    labels: string[],
    values: number[],
    colors: string[]
  ) {
    const padL = 55;
    const padR = 20;
    const padT = 40;
    const padB = 45;
    const pw = rect.w - padL - padR;
    const ph = rect.h - padT - padB;
    const ox = rect.x + padL;
    const oy = rect.y + padT;

    ctx.fillStyle = '#111827';
    ctx.font = 'bold 14px Plus Jakarta Sans, DM Sans, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, rect.x + rect.w / 2, rect.y + 22);

    const maxVal = Math.max(5, ...values) * 1.2;
    const colW = pw / labels.length;
    const barW = colW * 0.55;

    labels.forEach((label, idx) => {
      const bh = (values[idx] / maxVal) * ph;
      const bx = ox + colW * idx + (colW - barW) / 2;
      const by = oy + ph - bh;

      ctx.fillStyle = colors[idx];
      ctx.fillRect(bx, by, barW, bh);

      ctx.fillStyle = '#111827';
      ctx.font = 'bold 12px Plus Jakarta Sans, DM Sans, sans-serif';
      ctx.fillText(values[idx].toFixed(1), bx + barW / 2, by - 6);

      ctx.fillStyle = '#374151';
      ctx.font = '12px Plus Jakarta Sans, DM Sans, sans-serif';
      ctx.fillText(label, bx + barW / 2, oy + ph + 18);
    });

    ctx.strokeStyle = '#9CA3AF';
    ctx.strokeRect(ox, oy, pw, ph);

    ctx.save();
    ctx.translate(rect.x + 15, oy + ph / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#374151';
    ctx.font = '11px Plus Jakarta Sans, DM Sans, sans-serif';
    ctx.fillText(yLabel, 0, 0);
    ctx.restore();
    ctx.textAlign = 'left';
  }

  private drawHistogram(
    ctx: CanvasRenderingContext2D,
    rect: { x: number; y: number; w: number; h: number },
    title: string,
    values: number[],
    mean: number
  ) {
    const padL = 55;
    const padR = 20;
    const padT = 40;
    const padB = 45;
    const pw = rect.w - padL - padR;
    const ph = rect.h - padT - padB;
    const ox = rect.x + padL;
    const oy = rect.y + padT;

    ctx.fillStyle = '#111827';
    ctx.font = 'bold 14px Plus Jakarta Sans, DM Sans, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, rect.x + rect.w / 2, rect.y + 22);

    const minV = values.length > 0 ? Math.min(...values) : 0;
    const maxV = values.length > 0 ? Math.max(...values) : 1;
    const binCount = Math.min(10, Math.max(1, maxV - minV + 1));
    const bins = new Array<number>(binCount).fill(0);
    const span = Math.max(1, maxV - minV);

    for (const v of values) {
      const b = Math.min(
        binCount - 1,
        Math.floor(((v - minV) / span) * (binCount - 0.001))
      );
      bins[b]++;
    }

    const maxFreq = Math.max(1, ...bins) * 1.15;
    const binW = pw / binCount;

    bins.forEach((freq, idx) => {
      const bh = (freq / maxFreq) * ph;
      const bx = ox + idx * binW;
      const by = oy + ph - bh;

      ctx.fillStyle = 'rgba(156, 39, 176, 0.7)';
      ctx.fillRect(bx, by, binW, bh);
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, binW, bh);
    });

    const meanX = ox + ((mean - minV) / span) * pw;
    ctx.save();
    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(meanX, oy);
    ctx.lineTo(meanX, oy + ph);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = '#9CA3AF';
    ctx.strokeRect(ox, oy, pw, ph);
    ctx.fillStyle = '#374151';
    ctx.font = '11px Plus Jakarta Sans, DM Sans, sans-serif';
    ctx.fillText('People Count', ox + pw / 2, oy + ph + 30);
    ctx.textAlign = 'left';
  }

  private drawSummaryBox(
    ctx: CanvasRenderingContext2D,
    rect: { x: number; y: number; w: number; h: number },
    lines: string[]
  ) {
    const boxX = rect.x + 30;
    const boxY = rect.y + 45;
    const boxW = rect.w - 60;
    const boxH = rect.h - 90;

    ctx.fillStyle = 'rgba(245, 222, 179, 0.5)';
    ctx.strokeStyle = '#9CA3AF';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#111827';
    ctx.font = '14px ui-monospace, SFMono-Regular, Menlo, monospace';
    lines.forEach((line, idx) => {
      if (idx === 0) {
        ctx.font = 'bold 15px ui-monospace, SFMono-Regular, Menlo, monospace';
      } else {
        ctx.font = '14px ui-monospace, SFMono-Regular, Menlo, monospace';
      }
      ctx.fillText(line, boxX + 24, boxY + 38 + idx * 24);
    });
  }
}
