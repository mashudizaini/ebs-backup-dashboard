import React, { useState } from 'react';
import { Play, AlertTriangle, CheckCircle2, Zap, Archive, Power } from 'lucide-react';
import { Card, Button, Field, Input, Select, Checkbox, Alert } from './ui.jsx';
import { api } from '../lib/api.js';

export default function TabDatabaseBackup({ servers }) {
  const dbServers = servers.filter(s => s.role === 'db' && s.enabled);
  const [serverId, setServerId] = useState(dbServers[0]?.id || '');
  const [mode, setMode] = useState('online');
  const [params, setParams] = useState({
    parallelism: 4,
    compression: true,
    include_archivelog: true,
    archivelog_delete_input: false,
  });
  const [coldConfirm, setColdConfirm] = useState(false);
  const [coldTyped, setColdTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const submit = async () => {
    if (!serverId) { alert('Pilih server dulu'); return; }
    setBusy(true);
    setResult(null);
    try {
      let res;
      if (mode === 'online') {
        res = await api.post('/backup/online', {
          server_id: parseInt(serverId),
          job_type: 'online_full',
          parallelism: params.parallelism,
          compression: params.compression,
          include_archivelog: params.include_archivelog,
          archivelog_delete_input: params.archivelog_delete_input,
        });
      } else if (mode === 'archivelog') {
        res = await api.post('/backup/archivelog', {
          server_id: parseInt(serverId),
          delete_input: params.archivelog_delete_input,
        });
      } else if (mode === 'offline') {
        if (!coldConfirm || coldTyped !== 'SHUTDOWN') {
          alert('Konfirmasi shutdown belum lengkap');
          setBusy(false);
          return;
        }
        res = await api.post('/backup/offline', {
          server_id: parseInt(serverId),
          data_paths: ['/data01', '/data02', '/data03', '/data04'],
          stop_apps_first: true,
          confirm_token: 'SHUTDOWN_CONFIRMED',
        });
      }
      setResult(res);
    } catch (e) {
      alert('Error: ' + e.message);
    }
    setBusy(false);
  };

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <Field label="Target Database Server">
          <Select value={serverId} onChange={e => setServerId(e.target.value)}>
            {dbServers.length === 0 && (
              <option value="">Belum ada DB server — setup di tab Setup</option>
            )}
            {dbServers.map(s => (
              <option key={s.id} value={s.id}>
                {s.name} — {s.host} (SID: {s.oracle_sid || '?'})
              </option>
            ))}
          </Select>
        </Field>
      </Card>

      {/* Mode selector */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {[
          { id: 'online', label: 'Online (Hot)',
            desc: 'DB tetap up. RMAN compressed backupset. Recommended.',
            icon: Zap, color: 'sky' },
          { id: 'archivelog', label: 'Archive Log',
            desc: 'Untuk Point-In-Time Recovery. Jalankan sering.',
            icon: Archive, color: 'emerald' },
          { id: 'offline', label: 'Offline (Cold)',
            desc: 'DB di-shutdown. Hanya di maintenance window.',
            icon: Power, color: 'rose' },
        ].map(m => {
          const Icon = m.icon;
          const selected = mode === m.id;
          const borderClass = selected ? {
            sky: 'bg-sky-500/10 border-sky-500/50',
            emerald: 'bg-emerald-500/10 border-emerald-500/50',
            rose: 'bg-rose-500/10 border-rose-500/50',
          }[m.color] : 'bg-slate-900/30 border-slate-800 hover:border-slate-700';
          const iconColor = selected ? {
            sky: 'text-sky-400',
            emerald: 'text-emerald-400',
            rose: 'text-rose-400',
          }[m.color] : 'text-slate-400';
          return (
            <button key={m.id} onClick={() => setMode(m.id)}
              className={`text-left p-4 rounded-xl border-2 transition-all ${borderClass}`}>
              <Icon size={20} className={iconColor} />
              <div className="font-semibold text-slate-100 mt-2">{m.label}</div>
              <div className="text-xs text-slate-400 mt-1">{m.desc}</div>
            </button>
          );
        })}
      </div>

      {/* Parameters */}
      <Card className="p-6">
        <div className="text-sm font-semibold text-slate-200 mb-4">Parameter</div>

        {mode === 'online' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <Field label="Parallel Channels">
                <Input type="number"
                  value={params.parallelism}
                  onChange={e => setParams({...params, parallelism: parseInt(e.target.value) || 1})} />
              </Field>
              <div className="pt-6">
                <Checkbox checked={params.compression}
                  onChange={e => setParams({...params, compression: e.target.checked})}
                  label="Compressed Backupset (recommended)" />
              </div>
            </div>
            <Checkbox checked={params.include_archivelog}
              onChange={e => setParams({...params, include_archivelog: e.target.checked})}
              label="Include archivelog dalam backup ini" />
          </div>
        )}

        {mode === 'archivelog' && (
          <div className="space-y-4">
            <Checkbox checked={params.archivelog_delete_input}
              onChange={e => setParams({...params, archivelog_delete_input: e.target.checked})}
              label="Delete archive log dari disk setelah backup sukses (recommended)" />
            <Alert variant="info">
              <div className="text-xs">
                Archive log akan ditulis ke <code className="font-mono">/backup/staging/database/archivelog/YYYYMMDD/</code>.
                Jalankan ini per-jam atau setiap 4 jam untuk RPO yang baik.
              </div>
            </Alert>
          </div>
        )}

        {mode === 'offline' && (
          <div className="space-y-4">
            <Alert variant="danger">
              <div className="flex items-start gap-2">
                <AlertTriangle size={18} className="mt-0.5 flex-shrink-0" />
                <div className="text-sm">
                  <div className="font-bold mb-2">PERINGATAN: Cold backup akan SHUTDOWN database.</div>
                  <ul className="list-disc list-inside space-y-1 opacity-90">
                    <li>EBS application tier akan distop dulu (~5 menit)</li>
                    <li>Database SHUTDOWN IMMEDIATE → tar /data01-04 → STARTUP</li>
                    <li>Estimasi downtime: 30-90 menit tergantung ukuran DB</li>
                    <li>WAJIB dalam maintenance window dengan user sudah di-notify</li>
                  </ul>
                </div>
              </div>
            </Alert>
            <div className="space-y-3">
              <Checkbox checked={coldConfirm}
                onChange={e => setColdConfirm(e.target.checked)}
                label="Saya konfirmasi sudah dalam maintenance window dan user sudah di-notify" />
              <Field label="Ketik 'SHUTDOWN' untuk konfirmasi akhir">
                <Input value={coldTyped} onChange={e => setColdTyped(e.target.value)}
                       placeholder="SHUTDOWN" />
              </Field>
            </div>
          </div>
        )}

        <div className="mt-6 pt-6 border-t border-slate-800 flex justify-end">
          <Button
            variant={mode === 'offline' ? 'danger' : 'primary'}
            icon={Play}
            onClick={submit}
            disabled={busy || !serverId ||
                      (mode === 'offline' && (!coldConfirm || coldTyped !== 'SHUTDOWN'))}>
            {busy ? 'Submitting…' : `Trigger ${mode.toUpperCase()} Backup`}
          </Button>
        </div>
      </Card>

      {result && (
        <Alert variant="success">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} />
            <div className="text-sm">
              Job <span className="font-bold">#{result.job_id}</span> berhasil disubmit.
              Output: <span className="font-mono text-xs">{result.target}</span>.
              Cek progress di tab History.
            </div>
          </div>
        </Alert>
      )}
    </div>
  );
}
