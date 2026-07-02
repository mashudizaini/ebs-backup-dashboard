import React, { useState, useEffect } from 'react';
import { Plus, Trash2, Power, Calendar } from 'lucide-react';
import { Card, Button, Field, Input, Select, Checkbox, Alert } from './ui.jsx';
import { api } from '../lib/api.js';
import { fmtDate } from '../lib/format.js';

const CRON_PRESETS = [
  { label: 'Setiap jam (00 menit)', expr: '0 * * * *' },
  { label: 'Setiap 4 jam', expr: '0 */4 * * *' },
  { label: 'Harian jam 02:00', expr: '0 2 * * *' },
  { label: 'Harian jam 03:00', expr: '0 3 * * *' },
  { label: 'Mingguan Minggu 22:00', expr: '0 22 * * 0' },
  { label: 'Mingguan Sabtu 23:00', expr: '0 23 * * 6' },
  { label: 'Bulanan tanggal 1 jam 01:00', expr: '0 1 1 * *' },
];

export default function TabSchedule({ servers }) {
  const [list, setList] = useState([]);
  const [editing, setEditing] = useState(null);

  const load = async () => {
    try { setList(await api.get('/schedules')); } catch (e) { console.error(e); }
  };

  useEffect(() => { load(); }, []);

  const newSchedule = () => setEditing({
    name: '', job_type: 'archivelog', cron_expression: '0 2 * * *',
    target_server_id: servers.find(s => s.role === 'db')?.id || '',
    parameters: {}, enabled: true,
  });

  const toggle = async (id) => {
    try { await api.post(`/schedules/${id}/toggle`); load(); }
    catch (e) { alert(e.message); }
  };

  const remove = async (id) => {
    if (!confirm('Hapus schedule ini?')) return;
    try { await api.del(`/schedules/${id}`); load(); }
    catch (e) { alert(e.message); }
  };

  return (
    <div className="space-y-6">
      <Alert variant="info">
        <div className="text-sm">
          Schedule disimpan di backend. Catatan: untuk auto-trigger periodik perlu
          worker APScheduler yang diaktifkan (akan disempurnakan di iterasi berikutnya).
          Saat ini schedule tersimpan dan bisa dipakai sebagai template manual.
        </div>
      </Alert>

      <div className="flex items-center justify-between">
        <div className="text-sm font-semibold text-slate-200">Active Schedules</div>
        <Button size="sm" icon={Plus} onClick={newSchedule}>Tambah Schedule</Button>
      </div>

      <div className="space-y-3">
        {list.length === 0 && (
          <Card className="p-8 text-center text-slate-500">
            <Calendar size={32} className="mx-auto mb-3 text-slate-600" />
            Belum ada schedule
          </Card>
        )}
        {list.map(s => (
          <Card key={s.id} className="p-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-4 min-w-0 flex-1">
                <div className={`w-2 h-2 rounded-full ${
                  s.enabled ? 'bg-emerald-400' : 'bg-slate-600'
                }`} />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-slate-100">{s.name}</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    <span className="text-slate-300">{s.job_type}</span>
                    <span className="mx-2">·</span>
                    <span className="font-mono">{s.cron_expression}</span>
                    {s.next_run_at && (
                      <>
                        <span className="mx-2">·</span>
                        Next: <span className="text-slate-300">{fmtDate(s.next_run_at)}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" icon={Power}
                        onClick={() => toggle(s.id)}>
                  {s.enabled ? 'Disable' : 'Enable'}
                </Button>
                <Button size="sm" variant="ghost" icon={Trash2}
                        onClick={() => remove(s.id)}>
                  Hapus
                </Button>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {editing && (
        <ScheduleEditor record={editing} servers={servers}
                        onClose={() => setEditing(null)}
                        onSaved={() => { load(); setEditing(null); }} />
      )}
    </div>
  );
}

function ScheduleEditor({ record, servers, onClose, onSaved }) {
  const [form, setForm] = useState(record);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      await api.post('/schedules', form);
      onSaved();
    } catch (e) { alert(e.message); }
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur flex items-center justify-center z-50 p-4">
      <Card className="w-full max-w-2xl p-6 max-h-[90vh] overflow-y-auto">
        <div className="text-lg font-semibold text-slate-100 mb-4">
          {record.id ? 'Edit Schedule' : 'New Schedule'}
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Nama">
            <Input value={form.name}
                   onChange={e => setForm({...form, name: e.target.value})}
                   placeholder="daily_archivelog_02am" />
          </Field>
          <Field label="Job Type">
            <Select value={form.job_type}
                    onChange={e => setForm({...form, job_type: e.target.value})}>
              <option value="online_full">Online Full</option>
              <option value="online_incremental">Online Incremental</option>
              <option value="archivelog">Archive Log</option>
              <option value="app_fs">App FS</option>
            </Select>
          </Field>
          <Field label="Target Server">
            <Select value={form.target_server_id}
                    onChange={e => setForm({...form, target_server_id: parseInt(e.target.value)})}>
              <option value="">- pilih -</option>
              {servers.filter(s => s.role === 'db' || s.role === 'app').map(s => (
                <option key={s.id} value={s.id}>{s.name} ({s.role})</option>
              ))}
            </Select>
          </Field>
          <Field label="Cron Preset (optional)">
            <Select value=""
                    onChange={e => e.target.value && setForm({...form, cron_expression: e.target.value})}>
              <option value="">- pakai preset -</option>
              {CRON_PRESETS.map((p, i) => (
                <option key={i} value={p.expr}>{p.label}</option>
              ))}
            </Select>
          </Field>
          <Field label="Cron Expression">
            <Input value={form.cron_expression}
                   onChange={e => setForm({...form, cron_expression: e.target.value})}
                   placeholder="0 2 * * *"
                   className="font-mono" />
          </Field>
          <div className="pt-6">
            <Checkbox checked={form.enabled}
                      onChange={e => setForm({...form, enabled: e.target.checked})}
                      label="Enabled" />
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Batal</Button>
          <Button onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Simpan'}
          </Button>
        </div>
      </Card>
    </div>
  );
}
