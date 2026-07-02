import React, { useState, useEffect, useCallback } from 'react';
import { AlertTriangle, Database, Archive, Server } from 'lucide-react';
import { Card } from './ui.jsx';
import { api } from '../lib/api.js';
import { fmtDate, fmtRelative } from '../lib/format.js';

export default function TabOverview() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(null);

  const load = useCallback(async () => {
    try {
      setData(await api.get('/overview'));
      setErr(null);
    } catch (e) { setErr(e.message); }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);

  if (loading) return <div className="text-slate-400 p-8">Memuat overview…</div>;
  if (err) return <Card className="p-6 text-rose-400">Error: {err}</Card>;
  if (!data) return null;

  const rpoStatus =
    data.rpo_minutes === null ? 'unknown' :
    data.rpo_minutes < 60 ? 'excellent' :
    data.rpo_minutes < 360 ? 'good' :
    data.rpo_minutes < 1440 ? 'warning' : 'critical';

  const rpoColors = {
    excellent: 'bg-emerald-500/15 text-emerald-400',
    good: 'bg-sky-500/15 text-sky-400',
    warning: 'bg-amber-500/15 text-amber-400',
    critical: 'bg-rose-500/15 text-rose-400',
    unknown: 'bg-slate-700 text-slate-400',
  };

  return (
    <div className="space-y-6">
      {/* Warnings */}
      {data.warnings?.length > 0 && (
        <div className="space-y-2">
          {data.warnings.map((w, i) => (
            <div key={i}
              className={`flex items-center gap-3 p-4 rounded-lg border ${
                w.level === 'critical'
                  ? 'bg-rose-500/10 border-rose-500/40 text-rose-300'
                  : 'bg-amber-500/10 border-amber-500/40 text-amber-300'
              }`}>
              <AlertTriangle size={20} />
              <div className="font-medium">{w.msg}</div>
            </div>
          ))}
        </div>
      )}

      {/* RPO hero */}
      <Card className="p-6 bg-gradient-to-br from-slate-900 to-slate-950">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <div className="text-xs font-medium uppercase tracking-wider text-slate-400 mb-2">
              Recovery Point Objective (RPO)
            </div>
            <div className="text-5xl font-bold text-slate-100 tracking-tight">
              {data.rpo_minutes !== null
                ? `${Math.floor(data.rpo_minutes / 60)}h ${data.rpo_minutes % 60}m`
                : '—'}
            </div>
            <div className="text-sm text-slate-500 mt-1">
              Sejak archive log backup terakhir
            </div>
          </div>
          <div className={`px-4 py-2 rounded-lg font-bold ${rpoColors[rpoStatus]}`}>
            {rpoStatus.toUpperCase()}
          </div>
        </div>
      </Card>

      {/* Last backup cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <BackupCard icon={Database} label="Full Backup" iconColor="text-sky-400"
                    value={data.last_full_backup} />
        <BackupCard icon={Archive} label="Archive Log" iconColor="text-emerald-400"
                    value={data.last_archlog_backup} />
        <BackupCard icon={Server} label="App Filesystem" iconColor="text-amber-400"
                    value={data.last_app_backup} />
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Success (7 hari)" value={data.success_7d} valueColor="text-emerald-400" />
        <StatCard label="Failed (7 hari)" value={data.failed_7d} valueColor="text-rose-400" />
        <StatCard label="Running Now" value={data.running_now} valueColor="text-sky-400" />
        <StatCard label="Total Job (30 hari)" value={data.jobs_30d} valueColor="text-slate-100" />
      </div>
    </div>
  );
}

function BackupCard({ icon: Icon, label, iconColor, value }) {
  return (
    <Card className="p-5">
      <div className="flex items-center gap-3 mb-3">
        <Icon size={20} className={iconColor} />
        <div className="text-sm font-medium text-slate-300">{label}</div>
      </div>
      <div className="text-xl font-semibold text-slate-100">{fmtRelative(value)}</div>
      <div className="text-xs text-slate-500 mt-1">{fmtDate(value)}</div>
    </Card>
  );
}

function StatCard({ label, value, valueColor }) {
  return (
    <Card className="p-5">
      <div className="text-xs uppercase text-slate-400 tracking-wider">{label}</div>
      <div className={`text-3xl font-bold mt-2 ${valueColor}`}>{value ?? 0}</div>
    </Card>
  );
}
