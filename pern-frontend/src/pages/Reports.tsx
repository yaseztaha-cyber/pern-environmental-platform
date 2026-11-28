import { useState, useEffect } from 'react';
import { useData } from '../lib/data-provider';
import { useI18n } from '../lib/i18n';
import jsPDF from 'jspdf';
import { FileSpreadsheet, FileText, Download, Loader2, Check, BarChart3, Wind } from 'lucide-react';
import { apiClient } from '../lib/api-client';
import { useToast } from '../components/Toast';
import { PageHeader, Btn, Card, SectionTitle } from '../components/ui';

export default function ReportsPage() {
  const { data } = useData();
  const { t } = useI18n();
  const { toast } = useToast();
  const [generating, setGenerating] = useState<string | null>(null);
  const [exported, setExported] = useState<string | null>(null);
  const [complianceStats, setComplianceStats] = useState<{ countries: number; frameworks: number; overallPct: number | null } | null>(null);
  const [complianceTrends, setComplianceTrends] = useState<Array<{ country: string; compliance: number; framework: string }>>([]);
  const [windData, setWindData] = useState<Array<{ speed: number; direction: number; time: string }>>([]);
  const [windSource, setWindSource] = useState<'open-meteo' | 'simulated' | 'unavailable' | null>(null);

  useEffect(() => {
    apiClient.get('/v3/compliance/stats').then((r: any) => {
      if (r) setComplianceStats({ countries: r.unique_countries ?? 0, frameworks: r.frameworks ?? 0, overallPct: r.overall_pct ?? null });
    }).catch(() => {});
    apiClient.get('/v3/compliance/trends').then((r: any) => {
      // Per-country rows come from the summary's `by_country` aggregation.
      if (r && Array.isArray(r.by_country)) setComplianceTrends(r.by_country);
    }).catch(() => {});
    apiClient.get('/v3/wind/forecast').then((r: any) => {
      // Only a verified upstream forecast may be presented as a forecast.
      // The engine's random fallback is marked `source:'simulated'` and must
      // never be rendered as real wind data (F-05/F-12 honesty).
      if (r && r.source === 'open-meteo' && Array.isArray(r.hourly)) {
        setWindData(r.hourly
          .filter((w: any) => Number.isFinite(Number(w.wind_speed)))
          .map((w: any) => ({ speed: Number(w.wind_speed), direction: Number(w.wind_direction) || 0, time: w.time || '' })));
        setWindSource('open-meteo');
      } else if (r && r.source === 'simulated') {
        setWindSource('simulated');
      } else {
        setWindSource('unavailable');
      }
    }).catch(() => setWindSource('unavailable'));
  }, []);

  const generatePDF = async (type: string) => {
    setGenerating(type);
    try {
      const doc = new jsPDF();
      const date = new Date().toLocaleDateString();

      doc.setFontSize(22);
      doc.text(t('reports.pdfTitle', 'PERN Environmental Report'), 20, 25);
      doc.setFontSize(12);
      doc.text(t('reports.generated', 'Generated: {date}  •  {location}', { date, location: data.location }), 20, 33);
      doc.text(t('reports.pdfReportType', 'Report Type: {type}', { type: type.toUpperCase() }), 20, 40);

      doc.setFontSize(16);
      doc.text(t('reports.pdfEhi', 'Environmental Health Index'), 20, 55);
      doc.setFontSize(32);
      doc.text(String(data.ehi), 20, 68);

      doc.setFontSize(14);
      doc.text(t('reports.pdfVirtualSensors', 'Virtual Sensors Summary'), 20, 85);
      
      let y = 95;
      data.virtualSensors.slice(0, 8).forEach((vs, i) => {
        doc.setFontSize(11);
        doc.text(`${vs.name}: ${vs.value} ${vs.unit} (${vs.category})`, 25, y + (i * 7));
      });

      y += 8 * 7;
      doc.setFontSize(14);
      doc.text(t('reports.pdfKeyReadings', 'Key Physical Readings'), 20, y + 10);
      y += 20;
      Object.entries(data.physical).slice(0, 6).forEach(([key, val], i) => {
        doc.setFontSize(11);
        doc.text(`${key.toUpperCase()}: ${val}`, 25, y + (i * 7));
      });

      // Type-specific sections
      if ((type === 'compliance' || type === 'comprehensive') && complianceStats) {
        y += 50;
        doc.setFontSize(14);
        doc.text(t('reports.pdfComplianceSummary', 'Compliance Summary'), 20, y);
        y += 8;
        doc.setFontSize(11);
        doc.text(t('reports.pdfCountriesMonitored', 'Countries monitored: {count}', { count: complianceStats.countries }), 25, y);
        y += 7;
        doc.text(t('reports.pdfFrameworksTracked', 'Frameworks tracked: {count}', { count: complianceStats.frameworks }), 25, y);
        y += 7;
        doc.text(t('reports.pdfAvgCompliance', 'Average Compliance: {pct}%', { pct: complianceStats.overallPct != null ? complianceStats.overallPct : '—' }), 25, y);
        y += 10;
        if (complianceTrends.length > 0) {
          doc.setFontSize(12);
          doc.text(t('reports.pdfComplianceByCountry', 'Compliance by Country:'), 20, y);
          y += 7;
          complianceTrends.forEach((ct, i) => {
            doc.setFontSize(10);
            doc.text(`${ct.country}: ${ct.compliance}% (${ct.framework})`, 25, y + (i * 6));
          });
        }
      }

      if (type === 'wind' || type === 'comprehensive') {
        if (windData.length > 0) {
          y += complianceTrends.length * 6 + 15;
          doc.setFontSize(14);
          doc.text(t('reports.pdfWindForecast', 'Wind Forecast'), 20, y);
          y += 8;
          windData.slice(0, 6).forEach((w, i) => {
            doc.setFontSize(10);
            const windTime = w.time || t('reports.period', 'Period {n}', { n: i + 1 });
            const speed = Number(w.speed);
            const direction = Number(w.direction);
            doc.text(t('reports.windEntry', '{time}: {speed} m/s, {direction}° direction', {
              time: windTime,
              speed: Number.isFinite(speed) ? speed.toFixed(1) : '—',
              direction: Number.isFinite(direction) ? direction : '—',
            }), 25, y + (i * 6));
          });
        } else if (type === 'wind') {
          y += 15;
          doc.setFontSize(14);
          doc.text(t('reports.pdfWindForecast', 'Wind Forecast'), 20, y);
          y += 8;
          doc.setFontSize(11);
          doc.text(t('reports.pdfWindUnavailable', 'Forecast unavailable — no verified forecast data was available.'), 25, y);
        }
      }

      doc.setFontSize(10);
      doc.text('STEM Gharbiya • PERN Platform v2.7 • 2026', 20, 280);

      doc.save(`PERN-${type}-Report-${date.replace(/\//g, '-')}.pdf`);
    } catch (err) {
      console.error('PDF generation failed:', err);
      toast(t('reports.pdfFailed', 'PDF generation failed — no file was downloaded.'), 'error');
    } finally {
      setGenerating(null);
    }
  };

  const downloadCSV = async (type: 'readings' | 'alerts') => {
    try {
      if (type === 'readings') {
        await apiClient.downloadCSV(apiClient.exportReadingsCSV(500), 'readings.csv');
      } else {
        await apiClient.downloadCSV(apiClient.exportAlertsCSV(200), 'alerts.csv');
      }
      setExported(type);
      setTimeout(() => setExported(null), 2000);
    } catch (err) {
      console.error('CSV export failed:', err);
      toast(err instanceof Error ? err.message : t('reports.csvFailed', 'CSV export failed — no file was downloaded.'), 'error');
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto">
      <PageHeader
        title={t('reports.title', 'Report Generation')}
        subtitle={t('reports.subtitle', '{count} Virtual Sensors • 6 Report Types • CSV + PDF Export', { count: data.virtualSensors.length })}
        right={
          <div className="flex items-center gap-2">
            <Btn variant="ghost" size="sm" onClick={() => downloadCSV('readings')}>
              {exported === 'readings' ? <Check size={14} /> : <FileSpreadsheet size={14} />}
              <span className="hidden sm:inline">{t('reports.sensorsCsv', 'Sensors CSV')}</span>
            </Btn>
            <Btn variant="ghost" size="sm" onClick={() => downloadCSV('alerts')}>
              {exported === 'alerts' ? <Check size={14} /> : <FileText size={14} />}
              <span className="hidden sm:inline">{t('reports.alertsCsv', 'Alerts CSV')}</span>
            </Btn>
          </div>
        }
      />

      {/* PDF Reports Grid */}
      <SectionTitle className="mb-4">{t('reports.sectionPdfReports', 'PDF Reports')}</SectionTitle>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4 mb-8">
        {[
          { type: 'daily', label: t('reports.card.daily', 'Daily Summary'), desc: t('reports.card.dailyDesc', 'EHI + Key Metrics'), bg: 'bg-[var(--emerald-dim)]', fg: 'text-[var(--emerald)]', icon: <FileText size={18} /> },
          { type: 'water', label: t('reports.card.water', 'Water Quality'), desc: t('reports.card.waterDesc', 'WQI + Virtual Sensors'), bg: 'bg-[var(--cyan-dim)]', fg: 'text-[var(--cyan)]', icon: <FileText size={18} /> },
          { type: 'air', label: t('reports.card.air', 'Air Quality'), desc: t('reports.card.airDesc', 'AQI + Pollutant Analysis'), bg: 'bg-[var(--emerald-dim)]', fg: 'text-[var(--emerald)]', icon: <FileText size={18} /> },
          { type: 'compliance', label: t('reports.card.compliance', 'Compliance'), desc: complianceStats ? t('reports.compliance.countries', '{countries} countries, {frameworks} frameworks', { countries: complianceStats.countries, frameworks: complianceStats.frameworks }) : t('reports.compliance.standards', 'WHO / EPA / Egypt'), bg: 'bg-[rgba(167,139,250,0.12)]', fg: 'text-[var(--violet)]', icon: <BarChart3 size={18} /> },
          { type: 'wind', label: t('reports.card.wind', 'Wind Forecast'), desc: windData.length > 0 ? t('reports.wind.periods', '{count} forecast periods', { count: windData.length }) : windSource && windSource !== 'open-meteo' ? t('reports.wind.unavailable', 'Forecast unavailable') : t('reports.wind.fallback', 'Speed / Direction'), bg: 'bg-[var(--amber-dim)]', fg: 'text-[var(--amber)]', icon: <Wind size={18} /> },
          { type: 'risk', label: t('reports.card.risk', 'Risk Assessment'), desc: t('reports.card.riskDesc', 'Environmental Risk Score'), bg: 'bg-[var(--rose-dim)]', fg: 'text-[var(--rose)]', icon: <FileText size={18} /> },
          { type: 'vulnerable', label: t('reports.card.vulnerable', 'Vulnerable Groups'), desc: t('reports.card.vulnerableDesc', 'Sensitivity Analysis'), bg: 'bg-[var(--amber-dim)]', fg: 'text-[var(--amber)]', icon: <FileText size={18} /> },
          { type: 'comprehensive', label: t('reports.card.comprehensive', 'Comprehensive'), desc: t('reports.card.comprehensiveDesc', 'All metrics combined'), bg: 'bg-[rgba(34,211,238,0.08)]', fg: 'text-[var(--cyan)]', icon: <FileText size={18} /> },
        ].map((report) => (
          <Card key={report.type} className="flex flex-col p-4 md:p-5">
            <div className="flex items-center gap-3 mb-3">
              <div className={`w-10 h-10 rounded-[var(--radius-sm)] ${report.bg} flex items-center justify-center`}>
                <span className={report.fg}>{report.icon}</span>
              </div>
              <div>
                <div className="font-semibold text-[var(--text-primary)]">{report.label}</div>
                <div className="text-xs text-[var(--text-tertiary)]">{report.desc}</div>
              </div>
            </div>
            <Btn
              variant="primary"
              onClick={() => generatePDF(report.type)}
              disabled={generating !== null}
              className="mt-auto w-full"
            >
              {generating === report.type ? (
                <><Loader2 size={14} className="animate-spin" /> {t('reports.generating', 'Generating...')}</>
              ) : (
                <><Download size={14} /> {t('reports.downloadPdf', 'Download PDF')}</>
              )}
            </Btn>
          </Card>
        ))}
      </div>

      {/* CSV Quick Export Section */}
      <SectionTitle className="mb-4">{t('reports.csvExport', 'CSV Data Export')}</SectionTitle>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
        <Card className="p-4 md:p-5">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-[var(--radius-sm)] bg-[var(--emerald-dim)] flex items-center justify-center">
              <FileSpreadsheet size={18} className="text-[var(--emerald)]" />
            </div>
            <div>
              <div className="font-semibold text-[var(--text-primary)]">{t('reports.sensorReadings', 'Sensor Readings')}</div>
              <div className="text-xs text-[var(--text-tertiary)]">{t('reports.sensorReadingsDesc', 'All sensor data with timestamps (max 5000 rows)')}</div>
            </div>
          </div>
          <Btn variant="primary" onClick={() => downloadCSV('readings')} className="w-full">
            {exported === 'readings' ? <><Check size={14} /> {t('reports.downloaded', 'Downloaded!')}</> : <><Download size={14} /> {t('reports.downloadCsv', 'Download CSV')}</>}
          </Btn>
        </Card>
        <Card className="p-4 md:p-5">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-[var(--radius-sm)] bg-[var(--rose-dim)] flex items-center justify-center">
              <FileText size={18} className="text-[var(--rose)]" />
            </div>
            <div>
              <div className="font-semibold text-[var(--text-primary)]">{t('reports.alertHistory', 'Alert History')}</div>
              <div className="text-xs text-[var(--text-tertiary)]">{t('reports.alertHistoryDesc', 'All triggered alerts with severity (max 2000 rows)')}</div>
            </div>
          </div>
          <Btn variant="primary" onClick={() => downloadCSV('alerts')} className="w-full">
            {exported === 'alerts' ? <><Check size={14} /> {t('reports.downloaded', 'Downloaded!')}</> : <><Download size={14} /> {t('reports.downloadCsv', 'Download CSV')}</>}
          </Btn>
        </Card>
      </div>
    </div>
  );
}
