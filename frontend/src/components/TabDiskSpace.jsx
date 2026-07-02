import React, { useState, useEffect } from 'react';
import { Database, Server, RefreshCw } from 'lucide-react';
import { Card, Button } from './ui.jsx';
import { api } from '../lib/api.js';

export default function TabDiskSpace() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      setData(await api.get('/disk-space'));
    } catch (e) {
      setData({ results: [], error: e.message });
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, []);

  if (loading && !data) return <div className="text-slate-400 p-8">Memuat disk info…</div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="text-sm text-slate-400">
          {data?.fetched_at && `Last fetched: ${new Date(data.fetched_at).toLocaleString('id-ID')}`}
        </div>
        <Button size="sm" variant="secondary" icon={RefreshCw} onClick={load} disabled={loading}>
          {loading ? 'Loading…' : 'Refresh'}
        </Button>
      </div>

      {(!data?.results || data.results.length === 0) && (
        <Card className="p-8 text-center text-slate-400">
          Belum ada server terdaftar atau enabled. Tambahkan di tab Setup.
        </Card>
      )}

      {data?.results?.map((srv, i) => (
        <Card key={i} className="p-6">
          <div className="flex items-center justify-between mb-4 pb-4 border-b border-slate-800">
            <div className="flex items-center gap-3">
              <div className={`p-2 rounded-lg ${
                srv.role === 'db' ? 'bg-sky-500/15' : 'bg-amber-500/15'
              }`}>
                {srv.role === 'db'
                  ? <Database size={18} className="text-sky-400" />
                  : <Server size={18} className="text-amber-400" />}
              </div>
              <div>
                <div className="font-semibold text-slate-100">{srv.server}</div>
                <div className="text-xs text-slate-500 font-mono">{srv.host}</div>
              </div>
            </div>
            {srv.error && (
              <div className="text-xs text-rose-400 font-medium max-w-md truncate">
                {srv.error}
              </div>
            )}
          </div>

          {srv.mounts && (
            <div className="space-y-3">
              {srv.mounts
                .filter(m =>
                  !m.mount_point.startsWith('/dev') &&
                  !m.mount_point.startsWith('/sys') &&
                  !m.mount_point.startsWith('/run') &&
                  !m.mount_point.startsWith('/proc') &&
                  m.mount_point !== '/boot'
                )
                .sort((a, b) => b.use_percent - a.use_percent)
                .map((m, j) => {
                  const pct = m.use_percent;
                  const color = pct > 90 ? 'bg-rose-500' :
                                pct > 75 ? 'bg-amber-500' : 'bg-emerald-500';
                  const textColor = pct > 90 ? 'text-rose-400' :
                                    pct > 75 ? 'text-amber-400' : 'text-emerald-400';
                  return (
                    <div key={j}>
                      <div className="flex items-center justify-between text-sm mb-1.5">
                        <div className="font-mono text-slate-300">{m.mount_point}</div>
                        <div className="text-slate-400">
                          <span className="text-slate-100 font-medium">{m.used_gb} GB</span>
                          <span className="text-slate-500"> / {m.size_gb} GB</span>
                          <span className={`ml-2 font-semibold ${textColor}`}>{pct}%</span>
                        </div>
                      </div>
                      <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                        <div className={`h-full ${color} transition-all duration-500`}
                             style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}
