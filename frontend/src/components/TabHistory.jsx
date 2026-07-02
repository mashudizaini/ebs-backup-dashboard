import React, { useState, useEffect } from 'react';
import { XCircle } from 'lucide-react';
import { Card, Button, StatusBadge, Select } from './ui.jsx';
import { api } from '../lib/api.js';
import { fmtDate, fmtRelative, fmtBytes, fmtDuration } from '../lib/format.js';

export default function TabHistory() {
  const [jobs, setJobs] = useState([]);
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [filter, setFilter] = useState({ status: '', type: '' });

  // Load list (refresh every 10s untuk lihat job baru)
  useEffect(() => {
    const fetchList = async () => {
      try {
        const qs = new URLSearchParams();
        if (filter.status) qs.set('status', filter.status);
        if (filter.type) qs.set('job_type', filter.type);
        setJobs(await api.get('/jobs' + (qs.toString() ? '?' + qs.toString() : '')));
      } catch (e) { console.error(e); }
    };
    fetchList();
    const t = setInterval(fetchList, 10000);
    return () => clearInterval(t);
  }, [filter]);

  // Load detail (refresh every 3s kalau status running)
  useEffect(() => {
    if (!selected) { setDetail(null); return; }
    const fetchDetail = async () => {
      try { setDetail(await api.get(`/jobs/${selected}`)); }
      catch (e) { console.error(e); }
    };
    fetchDetail();
    const t = setInterval(fetchDetail, 3000);
    return () => clearInterval(t);
  }, [selected]);

  const cancelJob = async () => {
    if (!detail) return;
    if (!confirm(`Batalkan job #${detail.id}? Backup yang sedang jalan akan dihentikan.`)) return;
    try {
      await api.post(`/jobs/${detail.id}/cancel`);
      alert('Cancel signal terkirim');
    } catch (e) { alert('Error: ' + e.message); }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
      {/* Left: list */}
      <div className="lg:col-span-2 space-y-4">
        <Card className="p-4">
          <div className="flex gap-2">
            <Select value={filter.status}
                    onChange={e => setFilter({...filter, status: e.target.value})}
                    className="flex-1 text-xs py-1.5">
              <option value="">Semua status</option>
              <option value="running">Running</option>
              <option value="success">Success</option>
              <option value="failed">Failed</option>
              <option value="pending">Pending</option>
              <option value="cancelled">Cancelled</option>
            </Select>
            <Select value={filter.type}
                    onChange={e => setFilter({...filter, type: e.target.value})}
                    className="flex-1 text-xs py-1.5">
              <option value="">Semua tipe</option>
              <option value="online_full">Online Full</option>
              <option value="online_incremental">Incremental</option>
              <option value="archivelog">Archive Log</option>
              <option value="offline_cold">Cold</option>
              <option value="app_fs">App FS</option>
            </Select>
          </div>
        </Card>

        <div className="space-y-2 max-h-[700px] overflow-y-auto pr-1">
          {jobs.map(j => (
            <button key={j.id} onClick={() => setSelected(j.id)}
              className={`w-full text-left p-3 rounded-lg border transition-all ${
                selected === j.id
                  ? 'bg-amber-500/10 border-amber-500/50'
                  : 'bg-slate-900/40 border-slate-800 hover:border-slate-700'
              }`}>
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm font-mono text-slate-400">#{j.id}</span>
                <StatusBadge status={j.status} />
              </div>
              <div className="text-sm font-medium text-slate-200">{j.job_type}</div>
              <div className="text-xs text-slate-500 mt-1">{fmtRelative(j.started_at)}</div>
              {j.total_size_bytes > 0 && (
                <div className="text-xs text-slate-400 mt-1">
                  {fmtBytes(j.total_size_bytes)}
                  {j.duration_sec && ` · ${fmtDuration(j.duration_sec)}`}
                </div>
              )}
            </button>
          ))}
          {jobs.length === 0 && (
            <Card className="p-6 text-center text-slate-500 text-sm">
              Belum ada job
            </Card>
          )}
        </div>
      </div>

      {/* Right: detail */}
      <div className="lg:col-span-3">
        {!detail ? (
          <Card className="p-8 text-center text-slate-500">
            Pilih job di kiri untuk lihat detail dan live log
          </Card>
        ) : (
          <Card className="p-6">
            <div className="flex items-center justify-between mb-4 pb-4 border-b border-slate-800">
              <div>
                <div className="text-xs uppercase text-slate-400">Job #{detail.id}</div>
                <div className="text-xl font-semibold text-slate-100 mt-1">
                  {detail.job_type}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={detail.status} />
                {detail.status === 'running' && (
                  <Button size="sm" variant="danger" icon={XCircle} onClick={cancelJob}>
                    Cancel
                  </Button>
                )}
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-3 text-sm mb-5">
              <div>
                <dt className="text-slate-500 text-xs uppercase tracking-wider">Started</dt>
                <dd className="text-slate-200">{fmtDate(detail.started_at)}</dd>
              </div>
              <div>
                <dt className="text-slate-500 text-xs uppercase tracking-wider">Finished</dt>
                <dd className="text-slate-200">{fmtDate(detail.finished_at)}</dd>
              </div>
              <div>
                <dt className="text-slate-500 text-xs uppercase tracking-wider">PID</dt>
                <dd className="font-mono text-slate-200">
                  {detail.pid || '—'} {detail.pid_alive && <span className="text-emerald-400">🟢 alive</span>}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 text-xs uppercase tracking-wider">Duration</dt>
                <dd className="text-slate-200">{fmtDuration(detail.duration_sec)}</dd>
              </div>
              <div>
                <dt className="text-slate-500 text-xs uppercase tracking-wider">Size</dt>
                <dd className="text-slate-200">{fmtBytes(detail.total_size_bytes)}</dd>
              </div>
              <div>
                <dt className="text-slate-500 text-xs uppercase tracking-wider">Files</dt>
                <dd className="text-slate-200">{detail.file_count || '—'}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500 text-xs uppercase tracking-wider">Output</dt>
                <dd className="font-mono text-xs text-slate-300 break-all">
                  {detail.output_path}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500 text-xs uppercase tracking-wider">Log Path</dt>
                <dd className="font-mono text-xs text-slate-300 break-all">
                  {detail.log_path}
                </dd>
              </div>
            </dl>

            {detail.error_message && (
              <div className="mb-4 p-3 bg-rose-500/10 border border-rose-500/30 rounded text-rose-300 text-sm">
                <strong>Error:</strong> {detail.error_message}
              </div>
            )}

            <div className="mb-2 flex items-center justify-between">
              <div className="text-xs uppercase text-slate-400 tracking-wider">Live Log (tail)</div>
              {detail.pid_alive && (
                <span className="text-xs text-emerald-400 animate-pulse">● streaming</span>
              )}
            </div>
            <pre className="bg-slate-950 border border-slate-800 rounded-lg p-3 text-xs
                            text-slate-300 font-mono overflow-x-auto max-h-[400px] overflow-y-auto">
              {detail.live_log || '(log belum tersedia atau job sudah selesai)'}
            </pre>
          </Card>
        )}
      </div>
    </div>
  );
}
