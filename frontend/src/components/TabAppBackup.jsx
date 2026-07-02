import React, { useState } from 'react';
import { Play, CheckCircle2, AlertTriangle, ArrowRight } from 'lucide-react';
import { Card, Button, Field, Select, Alert, Checkbox } from './ui.jsx';
import { api } from '../lib/api.js';

export default function TabAppBackup({ servers }) {
  const appServers = servers.filter(s => s.role === 'app' && s.enabled);
  const dbServers = servers.filter(s => s.role === 'db' && s.enabled);
  const [serverId, setServerId] = useState(appServers[0]?.id || '');
  const [fsTarget, setFsTarget] = useState('fs2');
  const [includeInstTop, setIncludeInstTop] = useState(false);   // default false karena fs_ne tidak ada
  const [useRemote, setUseRemote] = useState(true);              // default ON, karena disk app penuh
  const [remoteTargetId, setRemoteTargetId] = useState(dbServers[0]?.id || '');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const submit = async () => {
    if (!serverId) { alert('Pilih app server dulu'); return; }
    if (useRemote && !remoteTargetId) { alert('Pilih target DB server'); return; }
    setBusy(true);
    setResult(null);
    try {
      const res = await api.post('/backup/app', {
        server_id: parseInt(serverId),
        fs_target: fsTarget,
        include_inst_top: includeInstTop,
        remote_target_server_id: useRemote ? parseInt(remoteTargetId) : null,
      });
      setResult(res);
    } catch (e) {
      alert('Error: ' + e.message);
    }
    setBusy(false);
  };

  const selectedApp = appServers.find(s => s.id === parseInt(serverId));
  const selectedRemote = dbServers.find(s => s.id === parseInt(remoteTargetId));

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <Field label="Application Server (Source)">
          <Select value={serverId} onChange={e => setServerId(e.target.value)}>
            {appServers.length === 0 && (
              <option value="">Belum ada App server — setup di tab Setup</option>
            )}
            {appServers.map(s => (
              <option key={s.id} value={s.id}>
                {s.name} — {s.host} (active FS: {s.current_fs || 'fs2'})
              </option>
            ))}
          </Select>
        </Field>
      </Card>

      <Card className="p-6">
        <div className="text-sm font-semibold text-slate-200 mb-4">Filesystem Target</div>
        <div className="grid grid-cols-3 gap-3">
          {[
            { id: 'fs2', label: 'FS2 (Active)',
              desc: 'Run filesystem saat ini', recommended: true },
            { id: 'fs1', label: 'FS1 (Patch)',
              desc: 'Patch filesystem' },
            { id: 'both', label: 'FS1 + FS2',
              desc: 'Backup keduanya (besar)' },
          ].map(opt => {
            const selected = fsTarget === opt.id;
            return (
              <button key={opt.id} onClick={() => setFsTarget(opt.id)}
                className={`text-left p-4 rounded-lg border-2 transition-all relative ${
                  selected
                    ? 'bg-amber-500/10 border-amber-500/50'
                    : 'bg-slate-900/30 border-slate-800 hover:border-slate-700'
                }`}>
                {opt.recommended && (
                  <span className="absolute top-2 right-2 text-[10px] uppercase
                                   bg-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded">
                    Recommended
                  </span>
                )}
                <div className="font-semibold text-slate-100">{opt.label}</div>
                <div className="text-xs text-slate-400 mt-1">{opt.desc}</div>
              </button>
            );
          })}
        </div>
      </Card>

      {/* ========== NEW: Storage destination ========== */}
      <Card className="p-6">
        <div className="text-sm font-semibold text-slate-200 mb-3">
          Storage Destination
        </div>
        <div className="space-y-3">
          <label className="flex items-start gap-3 cursor-pointer p-3 rounded-lg border-2 border-slate-800 hover:border-slate-700">
            <input type="radio" checked={!useRemote}
                   onChange={() => setUseRemote(false)}
                   className="mt-1 accent-amber-500" />
            <div className="flex-1">
              <div className="font-medium text-slate-100">Local (di server App)</div>
              <div className="text-xs text-slate-500 mt-1 font-mono">
                /backup/staging/application/{fsTarget}/PROD_...
              </div>
              <div className="text-xs text-amber-400 mt-1">
                ⚠️ Server App Anda /u01 sudah 96% full, ini opsi <strong>tidak direkomendasi</strong>
              </div>
            </div>
          </label>
          <label className="flex items-start gap-3 cursor-pointer p-3 rounded-lg border-2 border-amber-500/30 bg-amber-500/5">
            <input type="radio" checked={useRemote}
                   onChange={() => setUseRemote(true)}
                   className="mt-1 accent-amber-500" />
            <div className="flex-1">
              <div className="font-medium text-slate-100">
                Remote stream ke server DB <span className="text-emerald-400 text-xs">(recommended)</span>
              </div>
              <div className="text-xs text-slate-400 mt-1">
                Tar di server App di-stream via SSH pipe langsung ke /backup server DB.
                Tidak butuh staging di server App, tidak butuh NFS.
              </div>
              {useRemote && (
                <div className="mt-3 pl-1">
                  <Field label="Target DB Server">
                    <Select value={remoteTargetId}
                            onChange={e => setRemoteTargetId(e.target.value)}>
                      {dbServers.length === 0 && (
                        <option value="">Belum ada DB server — setup di tab Setup</option>
                      )}
                      {dbServers.map(s => (
                        <option key={s.id} value={s.id}>
                          {s.name} — {s.host}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
              )}
            </div>
          </label>
        </div>
      </Card>

      <Card className="p-6">
        <Checkbox checked={includeInstTop}
          onChange={e => setIncludeInstTop(e.target.checked)}
          label="Include fs_ne (non-editioned shared filesystem) — JANGAN aktifkan kalau setup Anda tidak punya fs_ne" />
      </Card>

      {/* Pipeline visualisasi */}
      {useRemote && selectedApp && selectedRemote && (
        <Card className="p-5 bg-slate-900/30">
          <div className="text-xs uppercase text-slate-400 mb-3">Data flow</div>
          <div className="flex items-center justify-between gap-2 text-sm">
            <div className="text-center flex-1">
              <div className="font-semibold text-slate-100">{selectedApp.name}</div>
              <div className="text-xs text-slate-500 font-mono mt-1">{selectedApp.host}</div>
              <div className="text-xs text-slate-400 mt-1">
                tar {selectedApp.apps_base || '/u01/PROD'}/{fsTarget}
              </div>
            </div>
            <ArrowRight size={20} className="text-amber-400" />
            <div className="text-center flex-1">
              <div className="text-xs text-amber-400 font-medium">SSH pipe</div>
              <div className="text-xs text-slate-500 mt-1">| gzip | ssh "cat &gt;"</div>
            </div>
            <ArrowRight size={20} className="text-amber-400" />
            <div className="text-center flex-1">
              <div className="font-semibold text-slate-100">{selectedRemote.name}</div>
              <div className="text-xs text-slate-500 font-mono mt-1">{selectedRemote.host}</div>
              <div className="text-xs text-slate-400 mt-1 font-mono">/backup/staging/...</div>
            </div>
          </div>
        </Card>
      )}

      <Alert variant="warning">
        <div className="flex items-start gap-2">
          <AlertTriangle size={16} className="mt-0.5 flex-shrink-0" />
          <div className="text-sm space-y-2">
            <div><strong>Pre-flight requirement untuk Remote Stream:</strong></div>
            <div>
              SSH dari <code className="bg-slate-800 px-1 rounded text-xs">applprod@ckd-app</code> ke
              <code className="bg-slate-800 px-1 rounded text-xs ml-1">{selectedRemote?.host || 'ckd-db'}</code> harus
              passwordless (pakai SSH key). Test manual dulu:
              <pre className="bg-slate-950 p-2 mt-2 rounded text-xs font-mono text-slate-300">
ssh applprod@{selectedApp?.host || 'ckd-app'}
ssh oraprod@{selectedRemote?.host || 'ckd-db'} "echo OK"
              </pre>
              Kalau perlu, generate key di server App: <code className="bg-slate-800 px-1 rounded text-xs">ssh-keygen -t rsa</code> lalu <code className="bg-slate-800 px-1 rounded text-xs">ssh-copy-id oraprod@{selectedRemote?.host || 'ckd-db'}</code>
            </div>
          </div>
        </div>
      </Alert>

      <div className="flex justify-end">
        <Button variant="primary" icon={Play} onClick={submit}
                disabled={busy || !serverId || (useRemote && !remoteTargetId)}>
          {busy ? 'Submitting…' : 'Trigger App Backup'}
        </Button>
      </div>

      {result && (
        <Alert variant="success">
          <div className="flex items-start gap-2">
            <CheckCircle2 size={16} className="mt-0.5" />
            <div className="text-sm">
              <div>Job <strong>#{result.job_id}</strong> berhasil disubmit (mode: <strong>{result.mode}</strong>)</div>
              <div className="text-xs mt-1 font-mono">Target: {result.target}</div>
              {result.remote_host && (
                <div className="text-xs mt-1">Stream ke: {result.remote_host}</div>
              )}
              <div className="text-xs text-slate-400 mt-2">
                Cek progress di tab <strong>History</strong>.
              </div>
            </div>
          </div>
        </Alert>
      )}
    </div>
  );
}
