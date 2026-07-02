import React from 'react';
import { Cloud, Database, Server, ArrowRight } from 'lucide-react';
import { Card, Alert } from './ui.jsx';

export default function TabReplication({ servers }) {
  const synology = servers.filter(s => s.role === 'synology');
  const minio = servers.filter(s => s.role === 'minio');

  return (
    <div className="space-y-6">
      <Alert variant="info">
        <div className="text-sm">
          <strong>3-2-1 Backup Strategy:</strong> Staging (DB server) →
          Synology (LAN, beda media) → MinIO (offsite/object storage).
          Modul replikasi otomatis akan disempurnakan di iterasi berikutnya
          (rsync + mc/MinIO client). Saat ini Anda bisa setup target di Setup tab.
        </div>
      </Alert>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <FlowCard
          icon={Database}
          title="Tier 1: Staging"
          desc="/backup/staging di DB server. Latency rendah, retention pendek (2-14 hari)."
          color="sky"
        />
        <FlowCard
          icon={Server}
          title="Tier 2: Synology"
          desc="LAN, BTRFS snapshot, retention medium (30-90 hari)."
          color="emerald"
          targets={synology}
        />
        <FlowCard
          icon={Cloud}
          title="Tier 3: MinIO"
          desc="Object storage, offsite/cloud-like, retention panjang (90 hari - 2 tahun)."
          color="fuchsia"
          targets={minio}
        />
      </div>

      <Card className="p-6">
        <div className="text-sm font-semibold text-slate-200 mb-3">Replication Flow (planned)</div>
        <div className="flex items-center justify-around text-center text-xs text-slate-400 flex-wrap gap-4">
          <div>
            <div className="w-12 h-12 rounded-lg bg-sky-500/15 flex items-center justify-center mx-auto mb-2">
              <Database size={20} className="text-sky-400" />
            </div>
            <div>Backup Done</div>
            <div className="text-slate-600">/backup/staging</div>
          </div>
          <ArrowRight size={16} className="text-slate-600" />
          <div>
            <div className="w-12 h-12 rounded-lg bg-emerald-500/15 flex items-center justify-center mx-auto mb-2">
              <Server size={20} className="text-emerald-400" />
            </div>
            <div>rsync to Synology</div>
            <div className="text-slate-600">parallel, bandwidth-limited</div>
          </div>
          <ArrowRight size={16} className="text-slate-600" />
          <div>
            <div className="w-12 h-12 rounded-lg bg-fuchsia-500/15 flex items-center justify-center mx-auto mb-2">
              <Cloud size={20} className="text-fuchsia-400" />
            </div>
            <div>mc mirror to MinIO</div>
            <div className="text-slate-600">async, checksum verified</div>
          </div>
        </div>
      </Card>
    </div>
  );
}

function FlowCard({ icon: Icon, title, desc, color, targets = [] }) {
  const colors = {
    sky: 'bg-sky-500/15 text-sky-400',
    emerald: 'bg-emerald-500/15 text-emerald-400',
    fuchsia: 'bg-fuchsia-500/15 text-fuchsia-400',
  }[color];
  return (
    <Card className="p-5">
      <div className={`w-10 h-10 rounded-lg flex items-center justify-center mb-3 ${colors}`}>
        <Icon size={20} />
      </div>
      <div className="font-semibold text-slate-100">{title}</div>
      <div className="text-xs text-slate-400 mt-1">{desc}</div>
      {targets.length > 0 && (
        <div className="mt-3 pt-3 border-t border-slate-800 space-y-1">
          {targets.map(t => (
            <div key={t.id} className="text-xs">
              <span className="text-slate-300">{t.name}</span>
              <span className="text-slate-600 font-mono ml-2">{t.host}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
